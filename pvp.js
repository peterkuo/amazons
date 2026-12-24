'use strict';

// Zero-dependency WebRTC P2P room transport using PeerJS signaling WebSocket.
// Works on HTTPS, localhost, AND single-file offline.html when online.
const BoardPvP = (() => {
  const SIGNAL_URL = 'wss://0.peerjs.com/peerjs';
  const MAX_SPECTATORS = 8;
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function randomToken(len = 8) {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function generateRoomCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  function sanitizeRoomCode(raw) {
    return String(raw || '').replace(/[^0-9]/g, '').slice(0, 6);
  }

  function defaultRules() {
    return { undo: 'consent', assist: 'off', assistCap: 3 };
  }

  function normalizeRules(r) {
    const base = defaultRules();
    if (!r || typeof r !== 'object') return base;
    let assist = 'off';
    if (r.assist === 'both' || r.assist === 'white' || r.assist === 'black') {
      assist = r.assist;
    }
    return {
      undo: r.undo === 'none' ? 'none' : 'consent',
      assist,
      assistCap: Number.isInteger(Number(r.assistCap)) ? Math.max(1, Math.min(6, Number(r.assistCap))) : 3
    };
  }

  function canUseAssist(rules, side) {
    if (!rules || rules.assist === 'off') return false;
    if (rules.assist === 'both') return true;
    if (rules.assist === 'white') return side === 1;
    if (rules.assist === 'black') return side === 2;
    return false;
  }

  function assistCapToEvalOptions(cap) {
    const lv = Math.max(1, Math.min(6, Number(cap) || 3));
    if (lv <= 2) return { profile: 'fast' };
    if (lv <= 4) return { profile: 'deep' };
    return { profile: 'ultra' };
  }

  // Pure protocol validator & fault-injection testable message processor
  function createMessageGuard(matchId = 'm1') {
    let expectedSeq = 1;
    const seenIds = new Set();
    let activeMatchId = matchId;

    function reset(newMatchId) {
      activeMatchId = newMatchId || ('m_' + randomToken(6));
      expectedSeq = 1;
      seenIds.clear();
    }

    function validate(msg) {
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') {
        return { ok: false, reason: 'malformed' };
      }
      // Control messages allowed anytime
      if (['ping', 'pong', 'hello', 'sync', 'spectate_sync', 'resign', 'rules_req', 'rules_res', 'undo_req', 'undo_res', 'newgame_req', 'newgame_res'].includes(msg.t)) {
        if (msg.matchId && activeMatchId && msg.t !== 'hello' && msg.t !== 'sync' && msg.t !== 'spectate_sync' && msg.t !== 'newgame_req' && msg.t !== 'newgame_res') {
          if (msg.matchId !== activeMatchId) return { ok: false, reason: 'stale_match' };
        }
        return { ok: true };
      }
      if (msg.t === 'move') {
        if (msg.matchId && activeMatchId && msg.matchId !== activeMatchId) {
          return { ok: false, reason: 'stale_match' };
        }
        if (typeof msg.seq !== 'number' || !Number.isInteger(msg.seq) || msg.seq < 1) {
          return { ok: false, reason: 'invalid_seq' };
        }
        if (msg.msgId && seenIds.has(msg.msgId)) {
          return { ok: false, reason: 'duplicate' };
        }
        if (msg.seq < expectedSeq) {
          return { ok: false, reason: 'duplicate' };
        }
        if (msg.seq > expectedSeq) {
          return { ok: false, reason: 'out_of_order' };
        }
        if (!msg.move || (msg.move.type !== 'swap' && (!Number.isInteger(msg.move.from) || !Number.isInteger(msg.move.to) || !Number.isInteger(msg.move.arrow)))) {
          return { ok: false, reason: 'invalid_payload' };
        }
        expectedSeq++;
        if (msg.msgId) seenIds.add(msg.msgId);
        return { ok: true };
      }
      return { ok: false, reason: 'unknown_type' };
    }

    return { validate, reset, getExpectedSeq: () => expectedSeq, setExpectedSeq: n => { expectedSeq = n; } };
  }

  function openSession(role, gameFamily, roomCode, callbacks = {}) {
    const code = sanitizeRoomCode(roomCode);
    const onStatus = typeof callbacks.onStatus === 'function' ? callbacks.onStatus : () => {};
    const onMessage = typeof callbacks.onMessage === 'function' ? callbacks.onMessage : () => {};
    const onSpectator = typeof callbacks.onSpectator === 'function' ? callbacks.onSpectator : () => {};

    if (!code || code.length < 4) {
      onStatus('error', 'invalidCode');
      return { role, roomCode: code, send: () => false, broadcastSpectators: () => {}, sendToSpectator: () => false, spectatorCount: () => 0, close: () => {}, isConnected: () => false };
    }
    if (typeof WebSocket === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      onStatus('error', 'unsupported');
      return { role, roomCode: code, send: () => false, broadcastSpectators: () => {}, sendToSpectator: () => false, spectatorCount: () => 0, close: () => {}, isConnected: () => false };
    }

    const hostId = `taione-${gameFamily}-${code}-h`;
    const myId = role === 'host' ? hostId : `taione-${gameFamily}-${code}-${role === 'spectator' ? 's' : 'g'}-${randomToken(5)}`;
    const token = randomToken(10);
    const guestConnId = 'dc_' + randomToken(6);
    let activeConnId = guestConnId;

    let ws = null;
    let pc = null;
    let dc = null;
    let remotePeerId = role === 'host' ? null : hostId;
    let closed = false;
    let connected = false;
    let heartbeatTimer = null;
    let connectTimer = null;
    let pendingIce = [];
    let remoteDescSet = false;
    const spectators = new Map();

    function countConnectedSpectators() {
      let n = 0;
      for (const s of spectators.values()) if (s.connected) n++;
      return n;
    }

    function cleanupSpectator(peerId, notify = true) {
      const s = spectators.get(peerId);
      if (!s) return;
      spectators.delete(peerId);
      try { if (s.dc) { s.dc.onopen = s.dc.onclose = s.dc.onmessage = s.dc.onerror = null; s.dc.close(); } } catch {}
      try { if (s.pc) { s.pc.onicecandidate = s.pc.ondatachannel = s.pc.onconnectionstatechange = null; s.pc.close(); } } catch {}
      if (notify && !closed) onSpectator(null, countConnectedSpectators());
    }

    function wsSend(obj) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify(obj)); } catch {}
      }
    }

    function setupDataChannel(channel, isSpectatorChannel, specPeerId) {
      channel.onopen = () => {
        if (closed) return;
        if (isSpectatorChannel) {
          const s = spectators.get(specPeerId);
          if (s) {
            s.connected = true;
            onSpectator(specPeerId, countConnectedSpectators());
          }
        } else {
          connected = true;
          clearTimeout(connectTimer);
          onStatus('connected', '');
        }
      };
      channel.onclose = () => {
        if (closed) return;
        if (isSpectatorChannel) {
          cleanupSpectator(specPeerId, true);
        } else {
          connected = false;
          onStatus('disconnected', 'peerClosed');
        }
      };
      channel.onmessage = ev => {
        if (closed) return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg && msg.t === 'ping') {
            if (channel.readyState === 'open') channel.send(JSON.stringify({ t: 'pong' }));
            return;
          }
          if (msg && msg.t === 'pong') return;
          if (!isSpectatorChannel) onMessage(msg);
        } catch {}
      };
    }

    function createPeerConnection(targetPeerId, connId, isSpectatorChannel) {
      const conn = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      conn.onicecandidate = ev => {
        if (ev.candidate && !closed) {
          wsSend({ type: 'CANDIDATE', dst: targetPeerId, payload: { candidate: ev.candidate, type: 'data', connectionId: connId } });
        }
      };
      conn.onconnectionstatechange = () => {
        if (closed) return;
        const st = conn.connectionState;
        if (st === 'failed' || st === 'disconnected' || st === 'closed') {
          if (isSpectatorChannel) cleanupSpectator(targetPeerId, true);
          else if (connected) {
            connected = false;
            onStatus('disconnected', st);
          }
        }
      };
      return conn;
    }

    async function handleOffer(src, payload) {
      const isSpec = src.includes('-s-');
      if (isSpec) {
        if (spectators.size >= MAX_SPECTATORS) return;
        const connId = payload.connectionId || ('sc_' + randomToken(6));
        const spc = createPeerConnection(src, connId, true);
        const rec = { pc: spc, dc: null, remoteDescSet: false, pendingIce: [], connected: false };
        spectators.set(src, rec);
        spc.ondatachannel = ev => {
          rec.dc = ev.channel;
          setupDataChannel(ev.channel, true, src);
        };
        await spc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        rec.remoteDescSet = true;
        for (const c of rec.pendingIce) await spc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        rec.pendingIce = [];
        const answer = await spc.createAnswer();
        await spc.setLocalDescription(answer);
        wsSend({ type: 'ANSWER', dst: src, payload: { sdp: answer, type: 'data', connectionId: connId } });
        return;
      }

      remotePeerId = src;
      activeConnId = payload.connectionId || guestConnId;
      if (pc) { try { pc.close(); } catch {} }
      pc = createPeerConnection(src, activeConnId, false);
      remoteDescSet = false;
      pendingIce = [];
      pc.ondatachannel = ev => {
        dc = ev.channel;
        setupDataChannel(dc, false, null);
      };
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      remoteDescSet = true;
      for (const c of pendingIce) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      pendingIce = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      wsSend({ type: 'ANSWER', dst: src, payload: { sdp: answer, type: 'data', connectionId: activeConnId } });
    }

    async function initiateCall() {
      pc = createPeerConnection(hostId, guestConnId, false);
      dc = pc.createDataChannel(guestConnId, { ordered: true });
      setupDataChannel(dc, false, null);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wsSend({ type: 'OFFER', dst: hostId, payload: { sdp: offer, type: 'data', connectionId: guestConnId, serialization: 'json' } });
    }

    onStatus('connecting', '');
    const wsUrl = `${SIGNAL_URL}?key=peerjs&id=${encodeURIComponent(myId)}&token=${encodeURIComponent(token)}`;
    ws = new WebSocket(wsUrl);

    connectTimer = setTimeout(() => {
      if (!connected && !closed && role !== 'host') {
        onStatus('error', 'timeout');
      }
    }, 18000);

    ws.onopen = () => {
      heartbeatTimer = setInterval(() => {
        wsSend({ type: 'HEARTBEAT' });
        if (dc && dc.readyState === 'open') {
          try { dc.send(JSON.stringify({ t: 'ping' })); } catch {}
        }
      }, 15000);
    };

    ws.onmessage = async ev => {
      if (closed) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'OPEN') {
        if (role === 'host') {
          onStatus('waiting', '');
        } else {
          await initiateCall().catch(() => onStatus('error', 'signalFail'));
        }
      } else if (msg.type === 'OFFER' && role === 'host') {
        await handleOffer(msg.src, msg.payload).catch(() => {});
      } else if (msg.type === 'ANSWER' && pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp)).catch(() => {});
        remoteDescSet = true;
        for (const c of pendingIce) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        pendingIce = [];
      } else if (msg.type === 'CANDIDATE') {
        const cand = msg.payload && msg.payload.candidate;
        if (!cand) return;
        const s = spectators.get(msg.src);
        if (s) {
          if (s.remoteDescSet) await s.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          else s.pendingIce.push(cand);
        } else if (pc) {
          if (remoteDescSet) await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          else pendingIce.push(cand);
        }
      } else if (msg.type === 'ID-TAKEN') {
        onStatus('error', 'roomTaken');
      } else if (msg.type === 'ERROR') {
        onStatus('error', 'signalError');
      }
    };

    ws.onerror = () => {
      if (!closed && !connected) onStatus('error', 'networkError');
    };

    ws.onclose = () => {
      clearInterval(heartbeatTimer);
      if (!closed && !connected) onStatus('disconnected', 'signalClosed');
    };

    return {
      role,
      roomCode: code,
      send(obj) {
        if (!dc || dc.readyState !== 'open') return false;
        try { dc.send(JSON.stringify(obj)); return true; } catch { return false; }
      },
      broadcastSpectators(obj) {
        const str = JSON.stringify(obj);
        for (const s of spectators.values()) {
          if (s.dc && s.dc.readyState === 'open') {
            try { s.dc.send(str); } catch {}
          }
        }
      },
      sendToSpectator(peerId, obj) {
        const s = spectators.get(peerId);
        if (!s || !s.dc || s.dc.readyState !== 'open') return false;
        try { s.dc.send(JSON.stringify(obj)); return true; } catch { return false; }
      },
      spectatorCount: countConnectedSpectators,
      isConnected: () => connected,
      close() {
        closed = true;
        connected = false;
        clearInterval(heartbeatTimer);
        clearTimeout(connectTimer);
        for (const id of [...spectators.keys()]) cleanupSpectator(id, false);
        try { if (dc) dc.close(); } catch {}
        try { if (pc) pc.close(); } catch {}
        try { if (ws) ws.close(); } catch {}
      }
    };
  }

  return {
    MAX_SPECTATORS,
    generateRoomCode,
    sanitizeRoomCode,
    defaultRules,
    normalizeRules,
    canUseAssist,
    assistCapToEvalOptions,
    createMessageGuard,
    openSession
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = BoardPvP;
}
