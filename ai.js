'use strict';

const AmazonsAI = (() => {
  const cfg = typeof AmazonsConfig !== 'undefined' ? AmazonsConfig : require('./config.js');
  const E = typeof AmazonsEngine !== 'undefined' ? AmazonsEngine : require('./engine.js');
  const { EMPTY, WHITE, BLACK, ARROW, LEVELS, OPP_MODEL } = cfg;
  const { DIRS, opponent, hasAnyLegalMove, canPieSwap } = E;

  const INF = 99;
  const MATE = 100000;

  // Deterministic Zobrist table (up to 10x10 = 100 cells, 4 states)
  const Z_HI = new Uint32Array(100 * 4);
  const Z_LO = new Uint32Array(100 * 4);
  let Z_TURN_HI = 0, Z_TURN_LO = 0;
  let Z_PIE_HI = 0, Z_PIE_LO = 0;
  (() => {
    let s = 0x9e3779b9;
    function next32() {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }
    for (let i = 0; i < 400; i++) {
      Z_HI[i] = next32();
      Z_LO[i] = next32();
    }
    Z_TURN_HI = next32(); Z_TURN_LO = next32();
    Z_PIE_HI = next32(); Z_PIE_LO = next32();
  })();

  function computeHash(board, turn, pieAvail) {
    let hi = 0, lo = 0;
    for (let i = 0; i < board.length; i++) {
      const v = board[i];
      if (v !== EMPTY) {
        const k = (i << 2) | v;
        hi = (hi ^ Z_HI[k]) >>> 0;
        lo = (lo ^ Z_LO[k]) >>> 0;
      }
    }
    if (turn === BLACK) { hi = (hi ^ Z_TURN_HI) >>> 0; lo = (lo ^ Z_TURN_LO) >>> 0; }
    if (pieAvail) { hi = (hi ^ Z_PIE_HI) >>> 0; lo = (lo ^ Z_PIE_LO) >>> 0; }
    return { hi, lo };
  }

  // Transposition Table (fixed size 32768)
  const TT_SIZE = 32768;
  const TT_MASK = TT_SIZE - 1;
  const ttHi = new Uint32Array(TT_SIZE);
  const ttLo = new Uint32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE); // 0=empty, 1=exact, 2=lower, 3=upper
  const ttScore = new Int32Array(TT_SIZE);
  const ttMove = new Int32Array(TT_SIZE); // packed: (from << 14) | (to << 7) | arrow, or -1 for swap

  function clearTT() {
    ttFlag.fill(0);
  }

  function packMove(m) {
    if (!m) return 0;
    if (m.type === 'swap') return -1;
    return (m.from << 14) | (m.to << 7) | m.arrow;
  }

  function unpackMove(p) {
    if (p === -1) return { type: 'swap' };
    return { type: 'move', from: (p >>> 14) & 127, to: (p >>> 7) & 127, arrow: p & 127 };
  }

  // Reusable BFS scratch buffers (max 100 cells)
  const qDistW = new Uint8Array(100);
  const qDistB = new Uint8Array(100);
  const kDistW = new Uint8Array(100);
  const kDistB = new Uint8Array(100);
  const bfsQueue = new Uint8Array(100);
  const oppAdjMark = new Uint8Array(100);

  const POW2_INV = [1, 0.5, 0.25, 0.125, 0.0625, 0.03125, 0.015625, 0.0078125, 0.00390625];

  function bfsQueen(board, size, side, dist) {
    const len = size * size;
    dist.fill(INF, 0, len);
    let head = 0, tail = 0;
    for (let i = 0; i < len; i++) {
      if (board[i] === side) {
        dist[i] = 0;
        bfsQueue[tail++] = i;
      }
    }
    while (head < tail) {
      const cur = bfsQueue[head++];
      const nd = dist[cur] + 1;
      const r0 = (cur / size) | 0;
      const c0 = cur % size;
      for (let d = 0; d < 8; d++) {
        const dr = DIRS[d][0], dc = DIRS[d][1];
        let r = r0 + dr, c = c0 + dc;
        while (r >= 0 && r < size && c >= 0 && c < size) {
          const ni = r * size + c;
          if (board[ni] !== EMPTY) break;
          if (dist[ni] === INF) {
            dist[ni] = nd;
            bfsQueue[tail++] = ni;
          } else if (dist[ni] < nd) {
            // Another queen already reached this cell in fewer moves; ray can still continue through it
          }
          r += dr;
          c += dc;
        }
      }
    }
  }

  function bfsKing(board, size, side, dist) {
    const len = size * size;
    dist.fill(INF, 0, len);
    let head = 0, tail = 0;
    for (let i = 0; i < len; i++) {
      if (board[i] === side) {
        dist[i] = 0;
        bfsQueue[tail++] = i;
      }
    }
    while (head < tail) {
      const cur = bfsQueue[head++];
      const nd = dist[cur] + 1;
      const r0 = (cur / size) | 0;
      const c0 = cur % size;
      for (let d = 0; d < 8; d++) {
        const r = r0 + DIRS[d][0], c = c0 + DIRS[d][1];
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const ni = r * size + c;
          if (board[ni] === EMPTY && dist[ni] === INF) {
            dist[ni] = nd;
            bfsQueue[tail++] = ni;
          }
        }
      }
    }
  }

  // Analyze per-cell territory ownership for board visualization
  function analyzeTerritory(board, size) {
    const len = size * size;
    bfsQueen(board, size, WHITE, qDistW);
    bfsQueen(board, size, BLACK, qDistB);
    const owner = new Int8Array(len); // 1 = White, -1 = Black, 0 = contested/unreachable/occupied
    const exclusive = new Uint8Array(len); // 1 = only one side can reach this empty square
    let whiteTerr = 0, blackTerr = 0, whiteReach = 0, blackReach = 0, shared = 0;
    for (let i = 0; i < len; i++) {
      if (board[i] !== EMPTY) continue;
      const dw = qDistW[i];
      const db = qDistB[i];
      const rw = dw < INF;
      const rb = db < INF;
      if (rw) whiteReach++;
      if (rb) blackReach++;
      if (rw && rb) shared++;
      if (dw < db) {
        owner[i] = 1;
        whiteTerr++;
        if (!rb) exclusive[i] = 1;
      } else if (db < dw) {
        owner[i] = -1;
        blackTerr++;
        if (!rw) exclusive[i] = 1;
      }
    }
    return {
      owner,
      exclusive,
      whiteTerr,
      blackTerr,
      whiteMoves: whiteReach,
      blackMoves: blackReach,
      separated: shared === 0
    };
  }

  // Analyze whether White and Black reachable territories are completely separated
  function analyzeSeparated(board, size, turn) {
    const len = size * size;
    bfsQueen(board, size, WHITE, qDistW);
    bfsQueen(board, size, BLACK, qDistB);
    let wReach = 0, bReach = 0;
    for (let i = 0; i < len; i++) {
      if (board[i] !== EMPTY) continue;
      const rw = qDistW[i] < INF;
      const rb = qDistB[i] < INF;
      if (rw && rb) return { separated: false, whiteMoves: 0, blackMoves: 0, diff: 0 };
      if (rw) wReach++;
      else if (rb) bReach++;
    }
    // Completely separated! Count exact upper-bound moves (territory cells).
    // When equal, player to move runs out first and loses.
    const myMoves = turn === WHITE ? wReach : bReach;
    const oppMoves = turn === WHITE ? bReach : wReach;
    return {
      separated: true,
      whiteMoves: wReach,
      blackMoves: bReach,
      diff: myMoves - oppMoves // >0 means turn wins, <=0 means turn loses
    };
  }

  // Evaluate board from perspective of `turn` (positive = good for `turn`)
  function evaluate(board, size, turn, mode = 'full') {
    const len = size * size;
    bfsQueen(board, size, WHITE, qDistW);
    bfsQueen(board, size, BLACK, qDistB);

    let t1 = 0, c1 = 0;
    let wReach = 0, bReach = 0, shared = 0, emptyCount = 0;
    const kappa = turn === WHITE ? 0.22 : -0.22;

    for (let i = 0; i < len; i++) {
      if (board[i] !== EMPTY) continue;
      emptyCount++;
      const dw = qDistW[i];
      const db = qDistB[i];
      const rw = dw < INF;
      const rb = db < INF;
      if (rw) wReach++;
      if (rb) bReach++;
      if (rw && rb) shared++;

      if (dw < db) t1 += 1;
      else if (db < dw) t1 -= 1;
      else if (rw) t1 += kappa;

      if (mode !== 'simple') {
        const pw = dw < 9 ? POW2_INV[dw] : 0;
        const pb = db < 9 ? POW2_INV[db] : 0;
        c1 += 2 * (pw - pb);
      }
    }

    // Check completely separated endgame
    if (shared === 0) {
      const myMoves = turn === WHITE ? wReach : bReach;
      const oppMoves = turn === WHITE ? bReach : wReach;
      const diff = myMoves - oppMoves;
      if (diff > 0) return 5000 + diff * 120;
      return -5000 + (diff - 1) * 120;
    }

    let scoreW = t1 * 14;

    if (mode === 'simple') {
      // L1 simple eval: basic queen territory + minimal mobility
      return Math.round((turn === WHITE ? scoreW : -scoreW) * 10);
    }

    bfsKing(board, size, WHITE, kDistW);
    bfsKing(board, size, BLACK, kDistB);

    let t2 = 0, c2 = 0;
    for (let i = 0; i < len; i++) {
      if (board[i] !== EMPTY) continue;
      const kw = kDistW[i];
      const kb = kDistB[i];
      if (kw < kb) t2 += 1;
      else if (kb < kw) t2 -= 1;
      else if (kw < INF) t2 += kappa * 0.5;

      if (mode === 'full') {
        const diff = Math.min(6, kb) - Math.min(6, kw);
        c2 += diff / 6;
      }
    }

    // Mobility & trapped-queen assessment
    let mobW = 0, mobB = 0;
    for (let i = 0; i < len; i++) {
      const v = board[i];
      if (v !== WHITE && v !== BLACK) continue;
      const r0 = (i / size) | 0, c0 = i % size;
      let adj = 0, rays = 0;
      for (let d = 0; d < 8; d++) {
        const dr = DIRS[d][0], dc = DIRS[d][1];
        let r = r0 + dr, c = c0 + dc;
        if (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === EMPTY) {
          adj++;
          while (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === EMPTY) {
            rays++;
            r += dr;
            c += dc;
          }
        }
      }
      const qVal = adj === 0 ? -24 : (adj === 1 ? -8 : (adj === 2 ? -2 : 0)) + Math.min(rays, 16) * 0.35;
      if (v === WHITE) mobW += qVal;
      else mobB += qVal;
    }

    // Phase weight: w approaches 1 in late game (small shared area)
    const phase = Math.max(0, Math.min(1, 1 - shared / Math.max(1, emptyCount)));
    const wT1 = 10 + phase * 14;
    const wT2 = 5 * (1 - phase * 0.55);
    const wC1 = 5.5 * (1 - phase * 0.45);
    const wC2 = mode === 'full' ? 3.5 * (1 - phase * 0.6) : 0;
    const wMob = mode === 'full' ? 1.8 * (1 - phase * 0.5) : 0.8;

    scoreW = t1 * wT1 + t2 * wT2 + c1 * wC1 + c2 * wC2 + (mobW - mobB) * wMob;
    return Math.round((turn === WHITE ? scoreW : -scoreW) * 10);
  }

  // Fast 1-move win check: can `side` trap all opponent queens in 1 move?
  function findImmediateWin(board, size, side) {
    const opp = opponent(side);
    const len = size * size;
    // Collect distinct empty squares adjacent to opponent queens
    oppAdjMark.fill(0, 0, len);
    const oppEscapes = [];
    for (let i = 0; i < len; i++) {
      if (board[i] !== opp) continue;
      const r0 = (i / size) | 0, c0 = i % size;
      for (let d = 0; d < 8; d++) {
        const r = r0 + DIRS[d][0], c = c0 + DIRS[d][1];
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const ni = r * size + c;
          if (board[ni] === EMPTY && !oppAdjMark[ni]) {
            oppAdjMark[ni] = 1;
            oppEscapes.push(ni);
          }
        }
      }
    }
    // A single move can occupy at most 2 empty squares (to + arrow).
    // If opponent has > 2 distinct empty adjacent squares, a 1-move trap is impossible!
    if (oppEscapes.length === 0 || oppEscapes.length > 2) return null;

    if (oppEscapes.length === 1) {
      const target = oppEscapes[0];
      // Case A: move a queen to target, shoot anywhere legal
      // Case B: move a queen anywhere legal, shoot arrow to target
      for (let from = 0; from < len; from++) {
        if (board[from] !== side) continue;
        // Check Case A: can queen reach target?
        if (E.isClearRay(board, size, from, target, -1)) {
          // Can always shoot back to `from`!
          return { type: 'move', from, to: target, arrow: from };
        }
        // Check Case B: move queen to some `to` that has clear ray to `target`
        const dests = E.getQueenMoves(board, size, from);
        for (let di = 0; di < dests.length; di++) {
          const to = dests[di];
          if (E.isClearRay(board, size, to, target, from)) {
            return { type: 'move', from, to, arrow: target };
          }
        }
      }
      return null;
    }

    // oppEscapes.length === 2: must occupy one with `to` and the other with `arrow`!
    const [e0, e1] = oppEscapes;
    for (let from = 0; from < len; from++) {
      if (board[from] !== side) continue;
      if (E.isClearRay(board, size, from, e0, -1) && E.isClearRay(board, size, e0, e1, from)) {
        return { type: 'move', from, to: e0, arrow: e1 };
      }
      if (E.isClearRay(board, size, from, e1, -1) && E.isClearRay(board, size, e1, e0, from)) {
        return { type: 'move', from, to: e1, arrow: e0 };
      }
    }
    return null;
  }

  // Generate pruned, ordered candidate moves for `side`
  function generateCandidates(board, size, side, beamQ, beamA, ttPacked = 0, allowPie = false) {
    const opp = opponent(side);
    const len = size * size;
    const moves = [];

    // Compute opponent queen adjacency map for tactical arrow prioritization
    oppAdjMark.fill(0, 0, len);
    for (let i = 0; i < len; i++) {
      if (board[i] !== opp) continue;
      const r0 = (i / size) | 0, c0 = i % size;
      for (let d = 0; d < 8; d++) {
        const r = r0 + DIRS[d][0], c = c0 + DIRS[d][1];
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const ni = r * size + c;
          if (board[ni] === EMPTY) oppAdjMark[ni] += 1;
        }
      }
    }

    // Stage 1: collect and score queen moves (from -> to)
    const qMoves = [];
    const mid = (size - 1) / 2;
    for (let from = 0; from < len; from++) {
      if (board[from] !== side) continue;
      const rFrom = (from / size) | 0, cFrom = from % size;
      // Count current mobility of this queen (escaping low-mobility is valuable)
      let fromAdj = 0;
      for (let d = 0; d < 8; d++) {
        const r = rFrom + DIRS[d][0], c = cFrom + DIRS[d][1];
        if (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === EMPTY) fromAdj++;
      }
      const escapeBonus = fromAdj <= 2 ? (3 - fromAdj) * 14 : 0;

      const dests = E.getQueenMoves(board, size, from);
      for (let di = 0; di < dests.length; di++) {
        const to = dests[di];
        const rTo = (to / size) | 0, cTo = to % size;
        // Count empty neighbors at destination
        let toAdj = 0;
        for (let d = 0; d < 8; d++) {
          const r = rTo + DIRS[d][0], c = cTo + DIRS[d][1];
          if (r >= 0 && r < size && c >= 0 && c < size) {
            const ni = r * size + c;
            if (board[ni] === EMPTY || ni === from) toAdj++;
          }
        }
        const centerBonus = (size - (Math.abs(rTo - mid) + Math.abs(cTo - mid))) * 1.4;
        const blockBonus = oppAdjMark[to] * 18;
        const qScore = escapeBonus + toAdj * 4.5 + centerBonus + blockBonus;
        qMoves.push({ from, to, score: qScore });
      }
    }

    qMoves.sort((a, b) => b.score - a.score);

    // Ensure TT move's (from, to) is included if valid
    let ttM = null;
    if (ttPacked > 0) {
      ttM = unpackMove(ttPacked);
      if (board[ttM.from] === side && E.isClearRay(board, size, ttM.from, ttM.to, -1) && E.isClearRay(board, size, ttM.to, ttM.arrow, ttM.from)) {
        moves.push({ type: 'move', from: ttM.from, to: ttM.to, arrow: ttM.arrow, orderScore: 99999 });
      } else {
        ttM = null;
      }
    }

    if (allowPie) {
      moves.push({ type: 'swap', orderScore: 500 });
    }

    const qLimit = Math.min(qMoves.length, beamQ);
    for (let qi = 0; qi < qLimit; qi++) {
      const { from, to, score: qScore } = qMoves[qi];
      const arrows = E.getArrowTargets(board, size, from, to);
      const aScored = [];
      for (let ai = 0; ai < arrows.length; ai++) {
        const ar = arrows[ai];
        const rA = (ar / size) | 0, cA = ar % size;
        let aScore = oppAdjMark[ar] * 26;
        // Slight preference for central / wall-extending arrows
        aScore += (size - (Math.abs(rA - mid) + Math.abs(cA - mid))) * 1.1;
        // Penalty for shooting right next to our own queen if it leaves few exits
        const dr = Math.abs(rA - ((to / size) | 0));
        const dc = Math.abs(cA - (to % size));
        if (dr <= 1 && dc <= 1) aScore -= 3.5;
        // Bonus if arrow is adjacent to existing arrows/edge (wall building)
        let wallAdj = 0;
        for (let d = 0; d < 8; d++) {
          const r = rA + DIRS[d][0], c = cA + DIRS[d][1];
          if (r < 0 || r >= size || c < 0 || c >= size || board[r * size + c] === ARROW) wallAdj++;
        }
        aScore += Math.min(wallAdj, 4) * 2.2;
        aScored.push({ ar, aScore });
      }
      aScored.sort((a, b) => b.aScore - a.aScore);
      const aLimit = Math.min(aScored.length, beamA);
      for (let ai = 0; ai < aLimit; ai++) {
        const arrow = aScored[ai].ar;
        if (ttM && ttM.from === from && ttM.to === to && ttM.arrow === arrow) continue;
        moves.push({ type: 'move', from, to, arrow, orderScore: qScore + aScored[ai].aScore });
      }
    }

    return moves;
  }

  // Deterministic PRNG for controlled noise in L1-L3
  function makeRng(seed) {
    let s = (seed >>> 0) || 123456789;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function searchBest(state, options = {}) {
    const levelId = Math.max(1, Math.min(6, Number(options.level) || 4));
    const prof = LEVELS[levelId];
    const maxDepth = Number.isInteger(options.depth) ? options.depth : prof.depth;
    const maxNodes = Number.isInteger(options.maxNodes) ? options.maxNodes : prof.maxNodes;
    const beamQ = Number.isInteger(options.beamQ) ? options.beamQ : prof.beamQ;
    const beamA = Number.isInteger(options.beamA) ? options.beamA : prof.beamA;
    const evalMode = options.evalMode || prof.evalMode;
    const det = options.det !== undefined ? options.det : prof.det;
    const noise = options.noise !== undefined ? options.noise : prof.noise;
    const temp = options.temp !== undefined ? options.temp : prof.temp;
    const timeLimitMs = Number.isFinite(options.timeMs) ? options.timeMs : prof.timeMs;
    const rng = options.rng || (det ? null : makeRng(options.seed || (Date.now() ^ (state.ply * 2654435761))));

    const size = state.size;
    const board = new Uint8Array(state.board);
    const turn = state.turn;
    const pieAvail = canPieSwap(state);

    if (state.winner !== 0 || (!pieAvail && !hasAnyLegalMove(board, size, turn))) {
      return { move: null, score: -MATE, nodes: 0, depth: 0, topMoves: [] };
    }

    // Immediate 1-move win check (guaranteed 0% missed mate for L3-L6, and also L2)
    if (levelId >= 2 || det) {
      const winMove = findImmediateWin(board, size, turn);
      if (winMove) {
        return {
          move: winMove,
          score: MATE - 1,
          nodes: 1,
          depth: 1,
          topMoves: [{ move: winMove, score: MATE - 1 }]
        };
      }
    }

    const startTime = Date.now();
    // For deterministic levels (L4-L6), use generous safety time cap so node budget controls termination deterministically
    const hardTimeLimit = det ? Math.max(timeLimitMs * 2.5, 1800) : timeLimitMs;

    let nodes = 0;
    let aborted = false;

    function pvs(depth, alpha, beta, side, hashHi, hashLo, allowPie, ply) {
      nodes++;
      if (nodes >= maxNodes || ((nodes & 255) === 0 && (Date.now() - startTime) >= hardTimeLimit)) {
        aborted = true;
        return evaluate(board, size, side, evalMode);
      }

      if (!allowPie && !hasAnyLegalMove(board, size, side)) {
        return -MATE + ply;
      }

      if (depth <= 0) {
        return evaluate(board, size, side, evalMode);
      }

      const ttIdx = hashLo & TT_MASK;
      let ttBest = 0;
      if (ttFlag[ttIdx] !== 0 && ttHi[ttIdx] === hashHi && ttLo[ttIdx] === hashLo) {
        ttBest = ttMove[ttIdx];
        if (ttDepth[ttIdx] >= depth) {
          const ts = ttScore[ttIdx];
          if (ttFlag[ttIdx] === 1) return ts;
          if (ttFlag[ttIdx] === 2 && ts >= beta) return ts;
          if (ttFlag[ttIdx] === 3 && ts <= alpha) return ts;
        }
      }

      // Immediate 1-move win inside search
      if (depth === 1) {
        const w = findImmediateWin(board, size, side);
        if (w) return MATE - ply - 1;
      }

      // Narrow beam slightly at deeper plies
      const bQ = ply === 0 ? beamQ : Math.max(5, (beamQ * 0.65) | 0);
      const bA = ply === 0 ? beamA : Math.max(3, (beamA * 0.6) | 0);
      const cands = generateCandidates(board, size, side, bQ, bA, ttBest, allowPie);
      if (cands.length === 0) return -MATE + ply;

      const origAlpha = alpha;
      let bestScore = -MATE - 10;
      let bestMove = cands[0];
      const opp = opponent(side);

      for (let i = 0; i < cands.length; i++) {
        const m = cands[i];
        let nHi = (hashHi ^ Z_TURN_HI) >>> 0;
        let nLo = (hashLo ^ Z_TURN_LO) >>> 0;
        if (allowPie) { nHi = (nHi ^ Z_PIE_HI) >>> 0; nLo = (nLo ^ Z_PIE_LO) >>> 0; }

        if (m.type === 'swap') {
          for (let j = 0; j < board.length; j++) {
            if (board[j] === WHITE) board[j] = BLACK;
            else if (board[j] === BLACK) board[j] = WHITE;
          }
          const h = computeHash(board, opp, false);
          nHi = h.hi; nLo = h.lo;
        } else {
          const kFrom = (m.from << 2) | side;
          const kTo = (m.to << 2) | side;
          const kArr = (m.arrow << 2) | ARROW;
          nHi = (nHi ^ Z_HI[kFrom] ^ Z_HI[kTo] ^ Z_HI[kArr]) >>> 0;
          nLo = (nLo ^ Z_LO[kFrom] ^ Z_LO[kTo] ^ Z_LO[kArr]) >>> 0;
          board[m.from] = EMPTY;
          board[m.to] = side;
          board[m.arrow] = ARROW;
        }

        let sc;
        if (i === 0) {
          sc = -pvs(depth - 1, -beta, -alpha, opp, nHi, nLo, false, ply + 1);
        } else {
          sc = -pvs(depth - 1, -alpha - 1, -alpha, opp, nHi, nLo, false, ply + 1);
          if (!aborted && sc > alpha && sc < beta) {
            sc = -pvs(depth - 1, -beta, -alpha, opp, nHi, nLo, false, ply + 1);
          }
        }

        // Unmake
        if (m.type === 'swap') {
          for (let j = 0; j < board.length; j++) {
            if (board[j] === WHITE) board[j] = BLACK;
            else if (board[j] === BLACK) board[j] = WHITE;
          }
        } else {
          board[m.arrow] = EMPTY;
          board[m.to] = EMPTY;
          board[m.from] = side;
        }

        if (aborted) return bestScore > -MATE ? bestScore : alpha;

        if (sc > bestScore) {
          bestScore = sc;
          bestMove = m;
          if (sc > alpha) {
            alpha = sc;
            if (alpha >= beta) break;
          }
        }
      }

      if (!aborted) {
        ttHi[ttIdx] = hashHi;
        ttLo[ttIdx] = hashLo;
        ttDepth[ttIdx] = depth;
        ttScore[ttIdx] = bestScore;
        ttMove[ttIdx] = packMove(bestMove);
        ttFlag[ttIdx] = bestScore <= origAlpha ? 3 : (bestScore >= beta ? 2 : 1);
      }

      return bestScore;
    }

    const rootHash = computeHash(board, turn, pieAvail);
    const rootCands = generateCandidates(board, size, turn, beamQ, beamA, 0, pieAvail);
    if (rootCands.length === 0) {
      return { move: null, score: -MATE, nodes, depth: 0, topMoves: [] };
    }

    let scoredRoot = rootCands.map(m => ({ move: m, score: -MATE - 1 }));
    let completedDepth = 0;

    for (let d = 1; d <= maxDepth; d++) {
      const iterScored = [];
      let alpha = -MATE - 10;
      const beta = MATE + 10;
      const opp = opponent(turn);

      for (let i = 0; i < rootCands.length; i++) {
        const m = rootCands[i];
        let nHi = (rootHash.hi ^ Z_TURN_HI) >>> 0;
        let nLo = (rootHash.lo ^ Z_TURN_LO) >>> 0;
        if (pieAvail) { nHi = (nHi ^ Z_PIE_HI) >>> 0; nLo = (nLo ^ Z_PIE_LO) >>> 0; }

        if (m.type === 'swap') {
          for (let j = 0; j < board.length; j++) {
            if (board[j] === WHITE) board[j] = BLACK;
            else if (board[j] === BLACK) board[j] = WHITE;
          }
          const h = computeHash(board, opp, false);
          nHi = h.hi; nLo = h.lo;
        } else {
          const kFrom = (m.from << 2) | turn;
          const kTo = (m.to << 2) | turn;
          const kArr = (m.arrow << 2) | ARROW;
          nHi = (nHi ^ Z_HI[kFrom] ^ Z_HI[kTo] ^ Z_HI[kArr]) >>> 0;
          nLo = (nLo ^ Z_LO[kFrom] ^ Z_LO[kTo] ^ Z_LO[kArr]) >>> 0;
          board[m.from] = EMPTY;
          board[m.to] = turn;
          board[m.arrow] = ARROW;
        }

        let sc;
        if (d === 1) {
          if (!hasAnyLegalMove(board, size, opp)) sc = MATE - 1;
          else sc = -evaluate(board, size, opp, evalMode);
          nodes++;
        } else {
          // For top-3 move evaluation accuracy, evaluate full window on first 3 candidates if requested
          const fullWin = options.topK && i < 3;
          if (i === 0 || fullWin) {
            sc = -pvs(d - 1, -beta, fullWin ? beta : -alpha, opp, nHi, nLo, false, 1);
          } else {
            sc = -pvs(d - 1, -alpha - 1, -alpha, opp, nHi, nLo, false, 1);
            if (!aborted && sc > alpha) {
              sc = -pvs(d - 1, -beta, -alpha, opp, nHi, nLo, false, 1);
            }
          }
        }

        // Unmake
        if (m.type === 'swap') {
          for (let j = 0; j < board.length; j++) {
            if (board[j] === WHITE) board[j] = BLACK;
            else if (board[j] === BLACK) board[j] = WHITE;
          }
        } else {
          board[m.arrow] = EMPTY;
          board[m.to] = EMPTY;
          board[m.from] = turn;
        }

        if (aborted) break;
        iterScored.push({ move: m, score: sc });
        if (sc > alpha) alpha = sc;
        if (nodes >= maxNodes) { aborted = true; break; }
      }

      if (!aborted || (d === 1 && iterScored.length > 0)) {
        iterScored.sort((a, b) => b.score - a.score);
        scoredRoot = iterScored;
        completedDepth = d;
        // Reorder rootCands for next depth iteration
        for (let i = 0; i < iterScored.length; i++) rootCands[i] = iterScored[i].move;
      }
      if (aborted) break;
    }

    // Ensure sorted
    scoredRoot.sort((a, b) => b.score - a.score);

    let chosen = scoredRoot[0];
    if (!det && rng && scoredRoot.length > 1 && chosen.score < MATE - 100) {
      // Controlled noise / softmax selection for L1-L3
      const poolSize = Math.min(scoredRoot.length, levelId === 1 ? 18 : (levelId === 2 ? 10 : 5));
      const pool = scoredRoot.slice(0, poolSize);
      if (noise > 0) {
        let bestNoisy = -Infinity;
        for (let i = 0; i < pool.length; i++) {
          const ns = pool[i].score + (rng() * 2 - 1) * noise * 10;
          if (ns > bestNoisy) {
            bestNoisy = ns;
            chosen = pool[i];
          }
        }
      }
      if (temp > 0) {
        const maxS = pool[0].score;
        const tScale = temp * 10;
        const weights = pool.map(p => Math.exp(Math.max(-20, (p.score - maxS) / tScale)));
        const sumW = weights.reduce((a, b) => a + b, 0);
        let r = rng() * sumW;
        for (let i = 0; i < pool.length; i++) {
          r -= weights[i];
          if (r <= 0) { chosen = pool[i]; break; }
        }
      }
    }

    return {
      move: chosen.move,
      score: chosen.score,
      nodes,
      depth: completedDepth,
      topMoves: scoredRoot.slice(0, 5)
    };
  }

  function scoreToWinRate(score, opponentLevel = 6) {
    if (score >= MATE - 500) return 99.9;
    if (score <= -MATE + 500) return 0.1;
    // Base logistic conversion: score ~ 1000 => ~88%
    const objProb = 1 / (1 + Math.exp(-score / 520));
    const lv = Math.max(1, Math.min(6, Number(opponentLevel) || 6));
    if (lv === 6) return Math.round(objProb * 1000) / 10;

    const model = OPP_MODEL[lv] || OPP_MODEL[6];
    // Preserve clear blunder warnings: if score is severely negative, don't sugarcoat
    if (score <= model.blunderFloor * 10) {
      return Math.round(objProb * 1000) / 10;
    }
    // Convert objective prob to Elo, add opponent skill offset, convert back
    const clampedP = Math.max(0.002, Math.min(0.998, objProb));
    const elo = -400 * Math.log10((1 - clampedP) / clampedP);
    const adjElo = elo + model.eloBonus;
    const adjProb = 1 / (1 + Math.pow(10, -adjElo / 400));
    return Math.round(Math.max(0.5, Math.min(99.5, adjProb * 100)) * 10) / 10;
  }

  function chooseMove(state, level = 4, options = {}) {
    clearTT();
    return searchBest(state, { ...options, level });
  }

  function evaluatePosition(state, options = {}) {
    clearTT();
    const profile = options.profile || 'deep';
    const oppLv = options.opponentLevel || 6;
    const sep = analyzeSeparated(state.board, state.size, state.turn);

    let depth = 2, maxNodes = 2600, beamQ = 18, beamA = 10, timeMs = 450;
    if (profile === 'fast') {
      depth = 2; maxNodes = 1100; beamQ = 14; beamA = 8; timeMs = 260;
    } else if (profile === 'ultra') {
      depth = 3; maxNodes = 9500; beamQ = 26; beamA = 14; timeMs = 1100;
    } else {
      depth = 3; maxNodes = 4800; beamQ = 20; beamA = 12; timeMs = 680;
    }

    const res = searchBest(state, {
      level: 6,
      depth,
      maxNodes,
      beamQ,
      beamA,
      timeMs,
      det: true,
      topK: 3
    });

    const topMoves = (res.topMoves || []).slice(0, 3).map(item => ({
      move: item.move,
      score: item.score,
      winRate: scoreToWinRate(item.score, oppLv),
      objWinRate: scoreToWinRate(item.score, 6),
      notation: E.formatMove(state.size, item.move)
    }));

    return {
      bestMove: res.move,
      score: res.score,
      winRate: scoreToWinRate(res.score, oppLv),
      objWinRate: scoreToWinRate(res.score, 6),
      separated: sep.separated,
      whiteMoves: sep.whiteMoves,
      blackMoves: sep.blackMoves,
      moveDiff: sep.diff,
      depth: res.depth,
      nodes: res.nodes,
      topMoves
    };
  }

  return {
    MATE,
    clearTT,
    evaluate,
    analyzeSeparated,
    analyzeTerritory,
    findImmediateWin,
    generateCandidates,
    scoreToWinRate,
    chooseMove,
    evaluatePosition
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AmazonsAI;
}
