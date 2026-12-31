'use strict';

// Synced with site.js canApplyUpdate() guard
var count = 0;

const AmazonsApp = (() => {
  const C = AmazonsConfig;
  const E = AmazonsEngine;
  const AI = AmazonsAI;
  const CL = AmazonsClassics;
  const hasOnlinePvP = typeof BoardPvP !== 'undefined';
  const PvP = hasOnlinePvP ? BoardPvP : {
    defaultRules: () => ({ undo: 'consent', assist: 'off', assistCap: 3 }),
    normalizeRules: r => r || { undo: 'consent', assist: 'off', assistCap: 3 },
    canUseAssist: (rules, side) => {
      if (!rules || rules.assist === 'off') return false;
      if (rules.assist === 'both') return true;
      if (rules.assist === 'white') return side === 1;
      if (rules.assist === 'black') return side === 2;
      return false;
    },
    assistCapToEvalOptions: () => ({ profile: 'deep' }),
    createMessageGuard: () => ({ validate: () => ({ ok: false }), reset: () => {}, setExpectedSeq: () => {} }),
    generateRoomCode: () => '0000',
    sanitizeRoomCode: () => '',
    openSession: () => null
  };

  const { EMPTY, WHITE, BLACK, ARROW } = C;

  // App runtime state
  let lang = 'en';
  let mode = 'solo'; // 'solo' | 'local' | 'online' | 'study' | 'setup'
  let humanSide = WHITE;
  let aiLevel = 3;
  let state = E.createState({ size: 10, pieRule: false });
  let viewIndex = null; // null = live latest ply; integer 0..history.length = viewing history
  let selectedFrom = -1;
  let selectedTo = -1;
  let aiThinking = false;
  let evalActive = false;
  let evalResult = null;
  let evalTimer = null;
  let aiTimer = null;

  // Preferences (persisted with schemaVersion)
  const SCHEMA_VERSION = 1;
  const MISTAKES_KEY = 'amazons_mistakes_v1';
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', surfaceAlt: '#ece7da', btn: '#e7e2d5', ink: '#2c2a26', muted: '#59544b', line: '#d7d0c0', accent: '#38574a', accentInk: '#ffffff', danger: '#a83c32', bannerBg: '#f5eedb', bannerBorder: '#d7c38a', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', surfaceAlt: '#d5cebe', btn: '#d5cebe', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentInk: '#ffffff', danger: '#9e2823', bannerBg: '#ddd4bd', bannerBorder: '#bcae8e', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', surfaceAlt: '#c8d6c9', btn: '#c8d6c9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentInk: '#ffffff', danger: '#9e2823', bannerBg: '#d5dfd0', bannerBorder: '#a9bea9', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', surfaceAlt: '#c8d2dc', btn: '#c8d2dc', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentInk: '#ffffff', danger: '#9e2823', bannerBg: '#d3dee8', bannerBorder: '#a9b9c8', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', surfaceAlt: '#3a332b', btn: '#3a332b', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentInk: '#141c17', danger: '#ff8c82', bannerBg: '#3b3328', bannerBorder: '#665640', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', surfaceAlt: '#2a312e', btn: '#2a312e', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentInk: '#111814', danger: '#ff8c82', bannerBg: '#28302d', bannerBorder: '#475750', dark: true }
  };
  const DEFAULT_PREFS = {
    lang: 'auto',
    sound: true,
    hints: true,
    theme: 'paper',
    bgTheme: 'warm',
    bgCustom: '#f4f1e8',
    evalSpeed: 'deep',
    localAssist: 'off'
  };
  let prefs = { ...DEFAULT_PREFS };
  let evalRunning = false;
  let reviewRunning = false;
  let studyPrevEvalActive = false;
  let pvpResignArmed = false;
  let pvpResignTimer = null;
  let dragState = null;

  // Setup mode state
  let setupBoard = null;
  let setupSize = 10;
  let setupTurn = WHITE;
  let setupTool = WHITE;
  let setupClearArmed = false;
  let setupClearTimer = null;
  let localFlipped = false;

  // Study mode state
  let studyItem = null;
  let studyState = null;
  let studyPly = 0;
  let studyAutoTimer = null;
  let studyGuess = false;
  let studyCat = 'all';
  let studyReturnSnap = null;

  // P2P state
  let pvpSession = null;
  let pvpRole = null; // 'host' | 'guest' | 'spectator'
  let pvpMySide = WHITE;
  let pvpRules = PvP.defaultRules();
  let pvpMatchId = 'm1';
  let pvpSeq = 0;
  let pvpGuard = PvP.createMessageGuard('m1');
  let pvpPendingConsent = null;
  let pvpOppDisconnected = false;
  let pvpSelfDisconnected = false;
  let pvpResignedBy = 0;

  // Audio context (synthesized subtle wood tap, no silent audio)
  let audioCtx = null;
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => {
    if (!audioCtx || audioCtx.state === 'closed') return;
    audioCtx.close().catch(() => {});
    audioCtx = null;
  });

  const $ = id => document.getElementById(id);

  function t(key, vars) {
    const dict = (typeof messages !== 'undefined' && (messages[lang] || messages.en)) || {};
    let str = dict[key] || (messages && messages.en && messages.en[key]) || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  function playTap(pitch = 320, dur = 0.045) {
    if (!prefs.sound || typeof window === 'undefined') return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, audioCtx.currentTime + dur);
      gain.gain.setValueAtTime(0.11, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch {}
  }

  function showToast(msg, anchorEl) {
    const toast = $('appToast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('is-visible');
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch { toast.hidden = false; }
    const rect = anchorEl ? anchorEl.getBoundingClientRect() : null;
    if (rect) {
      toast.style.transform = '';
      const tw = toast.offsetWidth || 160;
      const left = Math.max(10, Math.min(window.innerWidth - tw - 10, rect.left + rect.width / 2 - tw / 2));
      const top = rect.bottom + 8 + 44 < window.innerHeight ? rect.bottom + 8 : Math.max(10, rect.top - 44);
      toast.style.left = left + 'px';
      toast.style.top = top + 'px';
    } else {
      toast.style.left = '50%';
      toast.style.top = '18px';
      toast.style.transform = 'translateX(-50%)';
    }
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    clearTimeout(toast._timer);
    clearTimeout(toast._hideTimer);
    toast._timer = setTimeout(() => {
      toast.classList.remove('is-visible');
      toast._hideTimer = setTimeout(() => {
        try { toast.hidePopover(); } catch { toast.hidden = true; }
        toast.style.transform = '';
      }, 180);
    }, 1800);
  }

  function buildShareText() {
    const cur = getActiveState();
    if (mode !== 'setup' && (cur.winner !== 0 || pvpResignedBy)) {
      const winSide = pvpResignedBy ? E.opponent(pvpResignedBy) : cur.winner;
      const sideName = winSide === WHITE ? t('white') : t('black');
      const terr = AI.analyzeTerritory(cur.board, cur.size);
      const diffVal = winSide === WHITE ? (terr.whiteTerr - terr.blackTerr) : (terr.blackTerr - terr.whiteTerr);
      const diffStr = diffVal >= 0 ? `+${diffVal}` : String(diffVal);
      return t('shareResultText', { side: sideName, size: cur.size, diff: diffStr });
    }
    return t('title');
  }

  function shareCurrentUrl(anchorEl) {
    const url = buildShareUrl();
    const text = buildShareText();
    if (navigator.share && typeof navigator.share === 'function') {
      navigator.share({ title: t('title'), text, url }).catch(err => {
        if (err && err.name === 'AbortError') return;
        copyText(url, anchorEl);
      });
      return;
    }
    copyText(url, anchorEl);
  }

  function copyText(text, anchorEl) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(t('copied'), anchorEl),
        () => fallbackCopy(text, anchorEl)
      );
    } else {
      fallbackCopy(text, anchorEl);
    }
  }

  function fallbackCopy(text, anchorEl) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(t('copied'), anchorEl); } catch { showToast(t('copyFailed'), anchorEl); }
    ta.remove();
  }

  function renderQr(container, url) {
    if (!container) return;
    container.textContent = '';
    if (typeof QrEncode !== 'function') return;
    try {
      const svgStr = QrEncode(url, 'svg', { ecc: 'medium', border: 2 });
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgStr, 'image/svg+xml');
      const svgEl = doc.documentElement;
      if (svgEl && svgEl.tagName.toLowerCase() === 'svg') {
        container.appendChild(document.importNode(svgEl, true));
      }
    } catch {}
  }

  function sanitizePrefs(rawObj) {
    const next = { ...DEFAULT_PREFS };
    if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return next;
    if (typeof rawObj.lang === 'string') next.lang = rawObj.lang;
    if (typeof rawObj.sound === 'boolean') next.sound = rawObj.sound;
    if (typeof rawObj.hints === 'boolean') next.hints = rawObj.hints;
    if (rawObj.theme === 'sage' || rawObj.theme === 'paper') next.theme = rawObj.theme;
    if (typeof rawObj.bgTheme === 'string' && (rawObj.bgTheme === 'custom' || Object.prototype.hasOwnProperty.call(BG_PRESETS, rawObj.bgTheme))) {
      next.bgTheme = rawObj.bgTheme;
    }
    if (typeof rawObj.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(rawObj.bgCustom)) {
      next.bgCustom = rawObj.bgCustom.toLowerCase();
    }
    if (['fast', 'deep', 'ultra'].includes(rawObj.evalSpeed)) next.evalSpeed = rawObj.evalSpeed;
    if (['off', 'both', 'white', 'black'].includes(rawObj.localAssist)) next.localAssist = rawObj.localAssist;
    return next;
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function relLum([r, g, b]) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function shiftRgb(rgb, delta) {
    return [rgb[0] + delta, rgb[1] + delta, rgb[2] + delta];
  }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    const surface = rgbToHex(...shiftRgb(rgb, dark ? 14 : 11));
    const surfaceAlt = rgbToHex(...shiftRgb(rgb, dark ? 26 : -14));
    const line = rgbToHex(...shiftRgb(rgb, dark ? 44 : -32));
    return {
      bg: rgbToHex(...rgb),
      surface,
      surfaceAlt,
      btn: surfaceAlt,
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      line,
      accent: dark ? '#7cb396' : '#2f5242',
      accentInk: dark ? '#101814' : '#ffffff',
      danger: dark ? '#ff8c82' : '#a82622',
      bannerBg: rgbToHex(...shiftRgb(rgb, dark ? 20 : -8)),
      bannerBorder: rgbToHex(...shiftRgb(rgb, dark ? 48 : -36)),
      dark
    };
  }
  function applyBgTheme(themeKey, customHex) {
    const p = themeKey === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[themeKey] || BG_PRESETS.warm);
    const root = document.documentElement.style;
    root.setProperty('--bg', p.bg);
    root.setProperty('--surface', p.surface);
    root.setProperty('--surface-alt', p.surfaceAlt);
    root.setProperty('--btn', p.btn);
    root.setProperty('--ink', p.ink);
    root.setProperty('--muted', p.muted);
    root.setProperty('--line', p.line);
    root.setProperty('--border', p.line);
    root.setProperty('--accent', p.accent);
    root.setProperty('--accent-ink', p.accentInk);
    root.setProperty('--danger', p.danger);
    root.setProperty('--banner-bg', p.bannerBg);
    root.setProperty('--banner-border', p.bannerBorder);
    document.body.classList.toggle('bg-dark', Boolean(p.dark));
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', p.bg);
    for (const sw of document.querySelectorAll('#bgThemeSwatches .bg-swatch')) {
      sw.setAttribute('aria-checked', String(themeKey !== 'custom' && sw.dataset.bgTheme === themeKey));
    }
    if ($('bgCustomColor') && /^#[0-9a-f]{6}$/i.test(customHex || '')) {
      $('bgCustomColor').value = customHex;
    }
  }

  function loadMistakes() {
    try {
      const arr = JSON.parse(localStorage.getItem(MISTAKES_KEY) || '[]');
      return Array.isArray(arr) ? arr.slice(0, 50) : [];
    } catch { return []; }
  }
  function recordMistake(entry) {
    if (!entry || !entry.id) return;
    const list = loadMistakes().filter(x => x && x.id !== entry.id);
    list.unshift({ ...entry, at: Date.now() });
    try { localStorage.setItem(MISTAKES_KEY, JSON.stringify(list.slice(0, 50))); } catch {}
  }
  function isAnyDialogOpen() {
    for (const id of ['helpDialog', 'menuDialog', 'newGameDialog', 'pvpDialog', 'ioDialog', 'studyDialog', 'shareDialog']) {
      const d = $(id);
      if (d && d.open) return true;
    }
    return false;
  }

  function savePrefs() {
    try { localStorage.setItem(C.PREFS_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...prefs })); } catch {}
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(C.PREFS_KEY);
      if (!raw) return;
      prefs = sanitizePrefs(JSON.parse(raw));
    } catch {
      prefs = { ...DEFAULT_PREFS };
    }
  }

  function saveGameState() {
    if (mode !== 'solo' && mode !== 'local') return;
    try {
      const payload = {
        schemaVersion: SCHEMA_VERSION,
        mode,
        humanSide,
        aiLevel,
        record: E.exportRecord(state)
      };
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function loadGameState() {
    try {
      const raw = localStorage.getItem(C.STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.record !== 'string') return false;
      const res = E.importText(data.record);
      if (!res.ok) return false;
      mode = data.mode === 'local' ? 'local' : 'solo';
      humanSide = data.humanSide === BLACK ? BLACK : WHITE;
      aiLevel = Math.max(1, Math.min(6, Math.round(Number(data.aiLevel) || 3)));
      state = res.state;
      viewIndex = null;
      return true;
    } catch {
      return false;
    }
  }

  function showFatalNotice() {
    const bar = $('fatalNotice');
    if (!bar) return;
    const msgEl = $('fatalNoticeText');
    if (msgEl && typeof messages !== 'undefined' && messages[lang] && messages[lang].fatalErrorMsg) {
      msgEl.textContent = t('fatalErrorMsg');
    }
    bar.hidden = false;
  }

  function resetAllSavedSettings() {
    try { localStorage.removeItem(C.PREFS_KEY); } catch {}
    try { localStorage.removeItem(C.STORAGE_KEY); } catch {}
    prefs = { ...DEFAULT_PREFS };
    state = E.createState({ size: 10, pieRule: false });
    mode = 'solo';
    viewIndex = null;
    evalActive = false;
    clearSelection();
    clearEval();
    location.replace(location.href);
  }

  function getActiveState() {
    if (mode === 'study' && studyState) return studyState;
    if (viewIndex !== null) return E.stateAtPly(state, viewIndex);
    return state;
  }

  function getCleanBaseUrl() {
    if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol) || location.origin === 'null') {
      return 'https://peterkuo.github.io/amazons/';
    }
    return location.origin + location.pathname;
  }

  function buildShareUrl() {
    const base = getCleanBaseUrl();
    if (mode === 'online' && pvpSession) {
      return `${base}?room=${encodeURIComponent(pvpSession.roomCode)}`;
    }
    if (mode === 'study' && studyItem && $('shareChallengeCheck') && $('shareChallengeCheck').checked) {
      return `${base}#study=${encodeURIComponent(studyItem.id)}&ply=${studyPly}&challenge=1`;
    }
    if (mode === 'setup' && setupBoard) {
      const tmp = E.createState({ size: setupSize, pieRule: false, board: setupBoard, turn: setupTurn });
      return `${base}#pos=${encodeURIComponent(E.encodePosition(tmp))}`;
    }
    const cur = getActiveState();
    if (mode !== 'study' && cur.ply === 0 && !cur.pieRule && cur.size === C.DEFAULT_SIZE) {
      return base;
    }
    return `${base}#pos=${encodeURIComponent(E.encodePosition(cur))}`;
  }

  function buildSpectatorUrl() {
    const base = getCleanBaseUrl();
    if (pvpSession) return `${base}?room=${encodeURIComponent(pvpSession.roomCode)}&spectate=1`;
    return base;
  }

  function applyLanguage() {
    const urlLang = new URLSearchParams(location.search).get('lang');
    const chosen = prefs.lang === 'auto'
      ? (matchLanguage(urlLang) || detectLanguage(navigator.languages, navigator.language))
      : (matchLanguage(prefs.lang) || 'en');
    lang = chosen;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('title');

    for (const el of document.querySelectorAll('[data-text]')) {
      const key = el.getAttribute('data-text');
      if (key) el.textContent = t(key);
    }
    for (const el of document.querySelectorAll('[data-placeholder]')) {
      const key = el.getAttribute('data-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    }
    for (const el of document.querySelectorAll('[data-aria]')) {
      const key = el.getAttribute('data-aria');
      if (key) el.setAttribute('aria-label', t(key));
    }
    for (const el of document.querySelectorAll('[data-title]')) {
      const key = el.getAttribute('data-title');
      if (key) el.setAttribute('title', t(key));
    }

    populateLevelSelect();
    populateLanguageSelect();
    renderAll();
  }

  function populateLanguageSelect() {
    const sel = $('language');
    if (!sel) return;
    sel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = t('auto');
    sel.appendChild(autoOpt);
    for (const [code, dict] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = dict.name;
      sel.appendChild(opt);
    }
    sel.value = prefs.lang;
  }

  function populateLevelSelect() {
    const sel = $('levelSelect');
    if (!sel) return;
    sel.textContent = '';
    for (let lv = 1; lv <= 6; lv++) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = `Lv.${lv} ${t('lv' + lv)}`;
      sel.appendChild(opt);
    }
    sel.value = String(aiLevel);
  }

  function applyTheme() {
    document.body.dataset.theme = prefs.theme === 'sage' ? 'sage' : 'paper';
    if ($('themeSelect')) $('themeSelect').value = prefs.theme;
    applyBgTheme(prefs.bgTheme || 'warm', prefs.bgCustom || '#f4f1e8');
  }

  function clearSelection() {
    selectedFrom = -1;
    selectedTo = -1;
  }

  function clearEval() {
    clearTimeout(evalTimer);
    evalRunning = false;
    evalResult = null;
    if ($('evalDetailBar')) $('evalDetailBar').hidden = true;
    if ($('evalBar')) $('evalBar').hidden = true;
    if ($('evalBtn')) $('evalBtn').classList.remove('is-thinking');
    if ($('studyEvalBtn')) $('studyEvalBtn').classList.remove('is-thinking');
  }

  function updateEvalBar() {
    const bar = $('evalBar');
    const fill = $('evalBarFill');
    if (!bar || !fill) return;
    const hideForGuess = mode === 'study' && studyGuess;
    if (!evalActive || hideForGuess || !evalResult || mode === 'setup') {
      bar.hidden = true;
      return;
    }
    const cur = getActiveState();
    const rawPct = Math.max(2, Math.min(98, Number(evalResult.winRate) || 50));
    const whitePct = cur.turn === WHITE ? rawPct : (100 - rawPct);
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 860;
    bar.hidden = false;
    if (mobile) {
      fill.style.width = whitePct.toFixed(1) + '%';
      fill.style.height = '100%';
    } else {
      fill.style.height = whitePct.toFixed(1) + '%';
      fill.style.width = '100%';
    }
  }

  function canHumanInteract() {
    if (aiThinking) return false;
    if (mode === 'setup') return true;
    if (mode === 'study') return studyGuess && studyItem && studyPly < studyItem.moves.length;
    if (mode === 'online') {
      if (pvpRole === 'spectator' || !pvpSession || !pvpSession.isConnected()) return false;
      if (pvpResignedBy || pvpOppDisconnected || pvpSelfDisconnected) return false;
      const cur = getActiveState();
      if (cur.winner !== 0 || viewIndex !== null) return false;
      return cur.turn === pvpMySide;
    }
    const cur = getActiveState();
    if (cur.winner !== 0) return false;
    if (mode === 'solo' && viewIndex === null) return cur.turn === humanSide;
    return true;
  }

  function isEvalAllowed() {
    if (mode === 'solo' || mode === 'study' || mode === 'setup') return true;
    if (mode === 'local') {
      const cur = getActiveState();
      return PvP.canUseAssist({ assist: prefs.localAssist }, cur.turn);
    }
    if (mode === 'online') {
      if (pvpRole === 'spectator') return false;
      return PvP.canUseAssist(pvpRules, pvpMySide);
    }
    return false;
  }

  function runEvaluation() {
    clearTimeout(evalTimer);
    if (mode === 'study' && studyGuess) {
      evalRunning = false;
      evalResult = null;
      updateEvalBar();
      renderAll();
      return;
    }
    if (!evalActive || !isEvalAllowed()) {
      evalRunning = false;
      evalResult = null;
      updateEvalBar();
      renderAll();
      return;
    }
    const cur = getActiveState();
    if (cur.winner !== 0) {
      evalRunning = false;
      evalResult = null;
      updateEvalBar();
      renderAll();
      return;
    }
    const profile = (mode === 'online')
      ? PvP.assistCapToEvalOptions(pvpRules.assistCap).profile
      : prefs.evalSpeed;
    // Opponent-level winrate applies only in solo vs AI on live board for Lv.1-Lv.5;
    // Lv.6, local 2P, study, setup, and history review use objective Lv.6 winrate.
    const oppLv = (mode === 'solo' && viewIndex === null) ? aiLevel : 6;
    evalRunning = true;
    if ($('evalBtn')) $('evalBtn').classList.add('is-thinking');
    if ($('studyEvalBtn')) $('studyEvalBtn').classList.add('is-thinking');
    evalTimer = setTimeout(() => {
      try {
        evalResult = AI.evaluatePosition(cur, { profile, opponentLevel: oppLv });
      } catch {
        evalResult = null;
      }
      evalRunning = false;
      if ($('evalBtn')) $('evalBtn').classList.remove('is-thinking');
      if ($('studyEvalBtn')) $('studyEvalBtn').classList.remove('is-thinking');
      renderAll();
    }, 30);
  }

  function cancelAiTurn() {
    clearTimeout(aiTimer);
    aiTimer = null;
    aiThinking = false;
  }

  function triggerAiIfNeeded() {
    cancelAiTurn();
    if (mode !== 'solo' || viewIndex !== null || state.winner !== 0) return;
    if (state.turn === humanSide) return;
    aiThinking = true;
    renderStatus();
    const scheduledGame = state;
    const timer = aiTimer = setTimeout(() => {
      if (aiTimer !== timer || state !== scheduledGame || mode !== 'solo' || viewIndex !== null || state.winner !== 0 || state.turn === humanSide) return;
      const res = AI.chooseMove(state, aiLevel);
      aiThinking = false;
      if (res && res.move) {
        E.applyMove(state, res.move);
        count = state.history.length;
        playTap(250, 0.05);
        clearSelection();
        saveGameState();
      }
      renderAll();
      if (evalActive) runEvaluation();
    }, 60);
  }

  function commitPlayerMove(move) {
    if (mode === 'study') {
      handleStudyGuessMove(move);
      return;
    }
    // If viewing history in solo/local, branch from that ply
    if (viewIndex !== null) {
      state = E.stateAtPly(state, viewIndex);
      viewIndex = null;
    }
    if (!E.applyMove(state, move)) return;
    count = state.history.length;
    clearSelection();
    playTap(move.type === 'swap' ? 420 : 340, 0.05);
    saveGameState();

    if (mode === 'online' && pvpSession) {
      pvpSeq++;
      const payload = { t: 'move', matchId: pvpMatchId, seq: pvpSeq, msgId: pvpMatchId + '_' + pvpSeq, move };
      pvpSession.send(payload);
      if (pvpRole === 'host') broadcastSpectatorSync();
    }

    renderAll();
    if (mode === 'solo') {
      triggerAiIfNeeded();
    } else if (evalActive) {
      runEvaluation();
    }
  }

  function handleCellClick(cellIdx) {
    if (mode === 'setup') {
      if (!setupBoard) return;
      if (setupTool === EMPTY) setupBoard[cellIdx] = EMPTY;
      else setupBoard[cellIdx] = setupBoard[cellIdx] === setupTool ? EMPTY : setupTool;
      playTap(360, 0.035);
      renderBoard();
      return;
    }

    if (!canHumanInteract()) return;
    const cur = getActiveState();
    const val = cur.board[cellIdx];

    // Step 2: already picked from & to -> click arrow target or switch to another own queen
    if (selectedFrom >= 0 && selectedTo >= 0) {
      if (cellIdx === selectedTo) {
        // Cancel step 2 back to step 1
        selectedTo = -1;
        renderBoard();
        renderStatus();
        return;
      }
      // Allow switching directly to another own queen (not selectedFrom, which is vacated and a legal arrow target)
      if (val === cur.turn && cellIdx !== selectedFrom) {
        selectedFrom = cellIdx;
        selectedTo = -1;
        playTap(440, 0.03);
        renderBoard();
        renderStatus();
        return;
      }
      if (E.isClearRay(cur.board, cur.size, selectedTo, cellIdx, selectedFrom)) {
        commitPlayerMove({ type: 'move', from: selectedFrom, to: selectedTo, arrow: cellIdx });
      }
      return;
    }

    // Step 1: pick queen or destination
    if (val === cur.turn) {
      if (selectedFrom === cellIdx) {
        clearSelection();
      } else {
        selectedFrom = cellIdx;
        selectedTo = -1;
        playTap(440, 0.03);
      }
      renderBoard();
      renderStatus();
      return;
    }

    if (selectedFrom >= 0 && val === EMPTY) {
      if (E.isClearRay(cur.board, cur.size, selectedFrom, cellIdx, -1)) {
        selectedTo = cellIdx;
        playTap(380, 0.035);
        renderBoard();
        renderStatus();
      }
    }
  }

  // ---- SVG Board Rendering ----
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function renderQueenGlyph(cx, cy, r, isWhite, isSelected) {
    const g = svgEl('g', { class: isWhite ? 'queen white' : 'queen black' });
    g.appendChild(svgEl('circle', {
      cx, cy: cy + r * 0.06, r: r * 0.84,
      fill: 'rgba(0,0,0,0.16)'
    }));
    g.appendChild(svgEl('circle', {
      cx, cy, r: r * 0.82,
      fill: isWhite ? '#fdfcf7' : '#2b2926',
      stroke: isSelected ? '#d9a326' : (isWhite ? '#5a5347' : '#0f0e0c'),
      'stroke-width': isSelected ? r * 0.16 : r * 0.09
    }));
    // Minimalist crown emblem
    const s = r * 0.44;
    const pts = [
      `${cx - s},${cy + s * 0.65}`,
      `${cx - s * 1.05},${cy - s * 0.45}`,
      `${cx - s * 0.42},${cy + s * 0.05}`,
      `${cx},${cy - s * 0.72}`,
      `${cx + s * 0.42},${cy + s * 0.05}`,
      `${cx + s * 1.05},${cy - s * 0.45}`,
      `${cx + s},${cy + s * 0.65}`
    ].join(' ');
    g.appendChild(svgEl('polygon', {
      points: pts,
      fill: isWhite ? '#38574a' : '#e8dec8',
      stroke: isWhite ? '#2c2a26' : '#a89b82',
      'stroke-width': r * 0.05,
      'stroke-linejoin': 'round'
    }));
    return g;
  }

  function renderArrowGlyph(cx, cy, r) {
    const g = svgEl('g', { class: 'arrow-block' });
    const half = r * 0.72;
    g.appendChild(svgEl('rect', {
      x: cx - half, y: cy - half, width: half * 2, height: half * 2,
      rx: r * 0.22,
      fill: 'var(--arrow-fill)',
      stroke: 'var(--arrow-stroke)',
      'stroke-width': r * 0.07
    }));
    const d = r * 0.38;
    g.appendChild(svgEl('line', { x1: cx - d, y1: cy - d, x2: cx + d, y2: cy + d, stroke: '#e6d8be', 'stroke-width': r * 0.12, 'stroke-linecap': 'round' }));
    g.appendChild(svgEl('line', { x1: cx + d, y1: cy - d, x2: cx - d, y2: cy + d, stroke: '#e6d8be', 'stroke-width': r * 0.12, 'stroke-linecap': 'round' }));
    return g;
  }

  function renderBoard() {
    const svg = $('boardSvg');
    if (!svg) return;
    svg.textContent = '';

    const isSetup = mode === 'setup' && setupBoard;
    const cur = isSetup ? { size: setupSize, board: setupBoard, turn: setupTurn, lastMove: null } : getActiveState();
    const size = cur.size;
    const pad = 26;
    const total = 560;
    const boardPx = total - pad * 2;
    const cell = boardPx / size;
    const flipped = (mode === 'solo' && humanSide === BLACK)
      || (mode === 'local' && localFlipped)
      || (mode === 'online' && pvpRole !== 'spectator' && pvpMySide === BLACK);
    const showTerritory = !isSetup && ((evalActive && !(mode === 'study' && studyGuess)) || cur.winner !== 0);
    const territory = showTerritory ? AI.analyzeTerritory(cur.board, size) : null;

    function toScreen(r, c) {
      const sr = flipped ? (size - 1 - r) : r;
      const sc = flipped ? (size - 1 - c) : c;
      return { x: pad + sc * cell, y: pad + sr * cell };
    }

    // Board frame
    svg.appendChild(svgEl('rect', {
      x: pad - 3, y: pad - 3, width: boardPx + 6, height: boardPx + 6,
      rx: 6, fill: 'var(--sq-border)'
    }));

    // Legal highlights
    const moveTargets = new Set();
    const arrowTargets = new Set();
    if (!isSetup && prefs.hints && canHumanInteract()) {
      if (selectedFrom >= 0 && selectedTo < 0) {
        for (const m of E.getQueenMoves(cur.board, size, selectedFrom)) moveTargets.add(m);
      } else if (selectedFrom >= 0 && selectedTo >= 0) {
        for (const a of E.getArrowTargets(cur.board, size, selectedFrom, selectedTo)) arrowTargets.add(a);
      }
    }

    const last = cur.lastMove;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const i = r * size + c;
        const { x, y } = toScreen(r, c);
        const isDark = (r + c) % 2 === 1;
        const rect = svgEl('rect', {
          x, y, width: cell, height: cell,
          fill: isDark ? 'var(--sq-dark)' : 'var(--sq-light)',
          stroke: 'var(--sq-border)',
          'stroke-width': 0.6,
          'data-cell': i,
          style: 'cursor:pointer'
        });
        rect.addEventListener('click', () => {
          if (dragState && dragState.suppressClick) { dragState.suppressClick = false; return; }
          handleCellClick(i);
        });
        svg.appendChild(rect);

        // Territory ownership overlay when evaluating or at endgame
        if (territory && territory.owner[i] !== 0) {
          const isW = territory.owner[i] === 1;
          const isExcl = territory.exclusive[i] === 1;
          svg.appendChild(svgEl('rect', {
            x: x + 0.5, y: y + 0.5, width: cell - 1, height: cell - 1,
            fill: isW
              ? (isExcl ? 'rgba(56, 87, 74, 0.24)' : 'rgba(56, 87, 74, 0.14)')
              : (isExcl ? 'rgba(155, 102, 58, 0.24)' : 'rgba(155, 102, 58, 0.14)'),
            'pointer-events': 'none'
          }));
        }

        // Last move highlight
        if (last && last.type === 'move' && (i === last.from || i === last.to || i === last.arrow)) {
          svg.appendChild(svgEl('rect', {
            x: x + 1, y: y + 1, width: cell - 2, height: cell - 2,
            fill: 'var(--hl-last)', 'pointer-events': 'none'
          }));
        }

        if (i === selectedFrom || i === selectedTo) {
          svg.appendChild(svgEl('rect', {
            x: x + 1, y: y + 1, width: cell - 2, height: cell - 2,
            fill: 'var(--hl-sel)', 'pointer-events': 'none'
          }));
        }

        if (moveTargets.has(i)) {
          svg.appendChild(svgEl('circle', {
            cx: x + cell / 2, cy: y + cell / 2, r: cell * 0.18,
            fill: 'var(--hl-move)', 'pointer-events': 'none'
          }));
        } else if (arrowTargets.has(i)) {
          svg.appendChild(svgEl('circle', {
            cx: x + cell / 2, cy: y + cell / 2, r: cell * 0.19,
            fill: 'var(--hl-arrow)', 'pointer-events': 'none'
          }));
        }

        // Piece / arrow rendering (with tentative queen preview during step 2)
        let pieceVal = cur.board[i];
        if (!isSetup && selectedFrom >= 0 && selectedTo >= 0) {
          if (i === selectedFrom) pieceVal = EMPTY;
          else if (i === selectedTo) pieceVal = cur.turn;
        }

        if (pieceVal === WHITE || pieceVal === BLACK) {
          const q = renderQueenGlyph(x + cell / 2, y + cell / 2, cell * 0.44, pieceVal === WHITE, i === selectedFrom || i === selectedTo);
          q.style.pointerEvents = 'none';
          svg.appendChild(q);
        } else if (pieceVal === ARROW) {
          const ar = renderArrowGlyph(x + cell / 2, y + cell / 2, cell * 0.44);
          ar.style.pointerEvents = 'none';
          svg.appendChild(ar);
        }
      }
    }

    // Coordinates (a..j, 1..N)
    for (let k = 0; k < size; k++) {
      const colChar = String.fromCharCode(97 + (flipped ? size - 1 - k : k));
      const rankNum = String(flipped ? k + 1 : size - k);
      const txCol = svgEl('text', {
        x: pad + k * cell + cell / 2, y: total - 7,
        'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)'
      });
      txCol.textContent = colChar;
      svg.appendChild(txCol);

      const txRow = svgEl('text', {
        x: 12, y: pad + k * cell + cell / 2 + 4,
        'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)'
      });
      txRow.textContent = rankNum;
      svg.appendChild(txRow);
    }

    // Separated / endgame territory count badge in top margin
    if (territory && (territory.separated || cur.winner !== 0)) {
      const badge = svgEl('text', {
        x: total / 2, y: 16,
        'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': '600',
        fill: 'var(--accent)', 'pointer-events': 'none'
      });
      badge.textContent = `W:${territory.whiteMoves} · B:${territory.blackMoves}`;
      svg.appendChild(badge);
    }

    // Evaluation overlay arrows (best move queen trajectory + arrow shot)
    if (!isSetup && evalActive && !(mode === 'study' && studyGuess) && evalResult && evalResult.bestMove && evalResult.bestMove.type === 'move') {
      const bm = evalResult.bestMove;
      const [rf, cf] = E.rcOf(size, bm.from);
      const [rt, ct] = E.rcOf(size, bm.to);
      const [ra, ca] = E.rcOf(size, bm.arrow);
      const pf = toScreen(rf, cf);
      const pt = toScreen(rt, ct);
      const pa = toScreen(ra, ca);
      const cx = p => p.x + cell / 2;
      const cy = p => p.y + cell / 2;
      svg.appendChild(svgEl('line', {
        x1: cx(pf), y1: cy(pf), x2: cx(pt), y2: cy(pt),
        stroke: '#38574a', 'stroke-width': 4.5, 'stroke-linecap': 'round', opacity: 0.78, 'pointer-events': 'none'
      }));
      svg.appendChild(svgEl('line', {
        x1: cx(pt), y1: cy(pt), x2: cx(pa), y2: cy(pa),
        stroke: '#c04637', 'stroke-width': 3.5, 'stroke-dasharray': '6 4', 'stroke-linecap': 'round', opacity: 0.85, 'pointer-events': 'none'
      }));
      svg.appendChild(svgEl('circle', {
        cx: cx(pa), cy: cy(pa), r: cell * 0.22,
        fill: 'none', stroke: '#c04637', 'stroke-width': 3, opacity: 0.9, 'pointer-events': 'none'
      }));
    }
  }

  function renderStatus() {
    const badge = $('modeBadge');
    const ruleTag = $('ruleTag');
    const stText = $('statusText');
    const stMeta = $('statusMeta');
    const cur = getActiveState();

    if (badge) {
      const badgeKey = mode === 'solo' ? 'modeSolo'
        : mode === 'local' ? 'modeLocal'
        : mode === 'study' ? 'modeStudy'
        : mode === 'setup' ? 'modeSetup'
        : (pvpRole === 'spectator' ? 'pvpSpectating' : 'modeOnline');
      badge.textContent = t(badgeKey);
    }

    if (ruleTag) {
      const sz = mode === 'setup' ? setupSize : cur.size;
      const pie = mode === 'setup' ? false : cur.pieRule;
      ruleTag.textContent = `${sz}×${sz}` + (pie ? ' · Pie' : '');
    }

    if (mode === 'setup') {
      stText.textContent = t('setupStatus', { side: setupTurn === WHITE ? t('white') : t('black') });
      stMeta.textContent = '';
    } else if (aiThinking) {
      stText.textContent = t('aiThinking');
    } else if (pvpResignedBy) {
      const winSide = E.opponent(pvpResignedBy);
      stText.textContent = t('winByResign', { side: winSide === WHITE ? t('white') : t('black') });
    } else if (pvpSelfDisconnected) {
      stText.textContent = t('pvpSelfDisconnected');
    } else if (pvpOppDisconnected) {
      stText.textContent = t('pvpOppDisconnected');
    } else if (cur.winner !== 0) {
      stText.textContent = t('winnerText', { side: cur.winner === WHITE ? t('white') : t('black') });
    } else {
      const sideName = cur.turn === WHITE ? t('white') : t('black');
      if (selectedFrom >= 0 && selectedTo >= 0) {
        stText.textContent = t('stepShootArrow', { side: sideName });
      } else {
        stText.textContent = t('stepMoveQueen', { side: sideName });
      }
    }

    // Eval metadata or move counter
    if (evalActive && evalResult && mode !== 'setup') {
      if (evalResult.separated) {
        const d = evalResult.moveDiff;
        stMeta.textContent = d > 0 ? t('sepWin', { n: d }) : t('sepLoss', { n: Math.abs(d) + 1 });
      } else {
        stMeta.textContent = `${t('winRateShort')} ${evalResult.winRate.toFixed(1)}%`;
      }
    } else if (mode !== 'setup') {
      stMeta.textContent = `${t('plyLabel')} ${cur.ply}`;
    }

    // Context action pills
    const showPie = mode !== 'setup' && mode !== 'study' && canHumanInteract() && E.canPieSwap(cur);
    if ($('pieSwapBtn')) $('pieSwapBtn').hidden = !showPie;
    if ($('cancelStepBtn')) $('cancelStepBtn').hidden = !(selectedFrom >= 0 && selectedTo >= 0);
    if ($('resumeAiBtn')) $('resumeAiBtn').hidden = !(mode === 'solo' && viewIndex !== null && cur.winner === 0);
    if ($('backToStudyBtn')) $('backToStudyBtn').hidden = !(studyReturnSnap && mode !== 'study');
    if ($('shareResultBtn')) $('shareResultBtn').hidden = !(mode !== 'setup' && (cur.winner !== 0 || pvpResignedBy));

    const showEvalDetail = evalActive && !(mode === 'study' && studyGuess) && evalResult && evalResult.topMoves && evalResult.topMoves.length && mode !== 'setup';
    // Eval detail bar
    const edb = $('evalDetailBar');
    if (edb) {
      if (showEvalDetail) {
        edb.hidden = false;
        edb.textContent = '';
        if (evalResult.separated) {
          const tag = document.createElement('span');
          tag.className = 'eval-chip best';
          tag.textContent = t('sepExactHint', { w: evalResult.whiteMoves, b: evalResult.blackMoves });
          edb.appendChild(tag);
        }
        evalResult.topMoves.forEach((tm, idx) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = idx === 0 ? 'eval-chip best' : 'eval-chip';
          chip.textContent = `${idx + 1}. ${tm.notation} (${tm.winRate.toFixed(1)}%)`;
          chip.onclick = () => {
            if (canHumanInteract() && tm.move) commitPlayerMove(tm.move);
          };
          edb.appendChild(chip);
        });
      } else {
        edb.hidden = true;
      }
    }
  }

  function renderMoveLog() {
    const box = $('moveLog');
    if (!box) return;
    box.hidden = (mode === 'study' || mode === 'setup');
    if (box.hidden) return;
    box.textContent = '';
    box.classList.toggle('is-empty', state.history.length === 0);
    if (state.history.length === 0) {
      const p = document.createElement('div');
      p.className = 'move-log-empty';
      p.textContent = t('noMovesYet');
      box.appendChild(p);
      return;
    }
    const activeIdx = viewIndex === null ? state.history.length : viewIndex;
    for (let i = 0; i < state.history.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';
      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = String((i >> 1) + 1) + '.';
      row.appendChild(num);

      for (let k = 0; k < 2; k++) {
        const hi = i + k;
        if (hi < state.history.length) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'move-chip' + (activeIdx === hi + 1 ? ' active' : '');
          btn.textContent = state.history[hi].notation;
          btn.onclick = () => {
            viewIndex = (hi + 1 === state.history.length) ? null : (hi + 1);
            clearSelection();
            renderAll();
            if (evalActive) runEvaluation();
          };
          row.appendChild(btn);
        } else {
          row.appendChild(document.createElement('span'));
        }
      }
      box.appendChild(row);
    }
    if (viewIndex === null) box.scrollTop = box.scrollHeight;
  }

  function renderControls() {
    const isPlay = mode === 'solo' || mode === 'local' || mode === 'online';
    $('playBar').hidden = !isPlay;
    $('setupBar').hidden = mode !== 'setup';
    $('studyBar').hidden = mode !== 'study';
    $('levelSelect').hidden = mode !== 'solo';

    if (isPlay) {
      const canUndo = mode === 'online'
        ? (pvpRole !== 'spectator' && pvpSession && pvpSession.isConnected() && pvpRules.undo !== 'none' && state.history.length > 0)
        : (state.history.length > 0 && !aiThinking);
      const canRedo = mode !== 'online' && state.redoStack.length > 0 && !aiThinking;
      $('undoBtn').disabled = !canUndo;
      $('redoBtn').disabled = !canRedo;
      $('swapBtn').disabled = mode === 'online' || aiThinking;

      const evalOk = isEvalAllowed();
      $('evalBtn').disabled = !evalOk;
      $('evalBtn').setAttribute('aria-pressed', String(evalActive && evalOk));
      $('evalSpeedSelect').disabled = !evalOk || mode === 'online';
      $('evalSpeedSelect').value = prefs.evalSpeed;
    }

    if (mode === 'setup') {
      $('setupSizeBtn').textContent = `${setupSize}×${setupSize}`;
      $('setupTurnBtn').textContent = setupTurn === WHITE ? t('turnWhite') : t('turnBlack');
      $('toolWhiteBtn').classList.toggle('active', setupTool === WHITE);
      $('toolBlackBtn').classList.toggle('active', setupTool === BLACK);
      $('toolArrowBtn').classList.toggle('active', setupTool === ARROW);
      $('toolEraseBtn').classList.toggle('active', setupTool === EMPTY);
    }

    // P2P top badges
    const inOnline = mode === 'online' && pvpSession;
    $('pvpRoomBadge').hidden = !inOnline;
    $('pvpRulesBtn').hidden = !(inOnline && pvpRole !== 'spectator');
    if (inOnline) {
      const sc = pvpRole === 'host' ? pvpSession.spectatorCount() : 0;
      $('pvpRoomBadge').textContent = `#${pvpSession.roomCode}` + (sc > 0 ? ` · +${sc}` : '');
    }
    if ($('pvpRulesSummary')) {
      $('pvpRulesSummary').textContent = t('pvpRulesSummary', { assist: t('assist_' + pvpRules.assist) });
    }
    if ($('pvpLiveAssistSelect') && document.activeElement !== $('pvpLiveAssistSelect')) {
      $('pvpLiveAssistSelect').value = pvpRules.assist;
    }
    if (!inOnline && $('pvpResignBar')) $('pvpResignBar').hidden = true;
    const oppAssistBar = $('pvpOppAssistBar');
    if (oppAssistBar) {
      if (inOnline && pvpRules.assist !== 'off') {
        oppAssistBar.hidden = false;
        oppAssistBar.textContent = `${t('assistLabel')}: ${t('assist_' + pvpRules.assist)}`;
      } else {
        oppAssistBar.hidden = true;
      }
    }
    updateEvalBar();
    // Show post-game review strip when game ends with history
    const revStrip = $('reviewStrip');
    if (revStrip) {
      const canReview = (mode === 'solo' || mode === 'local') && state.winner !== 0 && state.history.length >= 2;
      revStrip.hidden = !canReview;
      if (!canReview && $('reviewResults')) $('reviewResults').hidden = true;
    }
  }

  function renderAll() {
    renderBoard();
    renderStatus();
    renderMoveLog();
    renderControls();
    if (mode === 'study') renderStudyBar();
  }

  function runPostGameReview() {
    if (reviewRunning || state.history.length < 2) return;
    reviewRunning = true;
    const btn = $('reviewMistakesBtn');
    const prog = $('reviewProgress');
    const resBox = $('reviewResults');
    const closeBtn = $('reviewCloseBtn');
    if (btn) btn.disabled = true;
    if (prog) { prog.hidden = false; prog.textContent = `0 / ${state.history.length}`; }
    if (resBox) resBox.hidden = true;

    const total = state.history.length;
    const scores = new Array(total + 1).fill(50); // White win%
    let idx = 0;
    function step() {
      const st = E.stateAtPly(state, idx);
      let wPct = 50;
      if (st.winner === WHITE) wPct = 100;
      else if (st.winner === BLACK) wPct = 0;
      else {
        try {
          const ev = AI.evaluatePosition(st, { profile: 'fast', opponentLevel: 6 });
          const raw = ev ? (Number(ev.winRate) || 50) : 50;
          wPct = st.turn === WHITE ? raw : (100 - raw);
        } catch { wPct = 50; }
      }
      scores[idx] = Math.max(0, Math.min(100, wPct));
      idx++;
      if (prog) prog.textContent = `${Math.min(idx, total)} / ${total}`;
      if (idx <= total) {
        setTimeout(step, 8);
        return;
      }
      reviewRunning = false;
      if (btn) btn.disabled = false;
      if (prog) prog.hidden = true;
      if (closeBtn) closeBtn.hidden = false;
      if (resBox) resBox.hidden = false;

      // Render mini SVG chart
      const chart = $('reviewChart');
      if (chart) {
        chart.textContent = '';
        chart.appendChild(svgEl('line', { x1: 0, y1: 22, x2: 280, y2: 22, stroke: 'var(--line)', 'stroke-dasharray': '3 3', 'stroke-width': 1 }));
        const pts = scores.map((sc, i) => {
          const x = total > 0 ? (i / total) * 276 + 2 : 2;
          const y = 42 - (sc / 100) * 40;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');
        chart.appendChild(svgEl('polyline', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, points: pts }));
      }

      // Find top 3 drops for the mover
      const drops = [];
      for (let i = 0; i < total; i++) {
        const moverIsWhite = (i % 2) === 0;
        const drop = moverIsWhite ? (scores[i] - scores[i + 1]) : (scores[i + 1] - scores[i]);
        if (drop > 2) {
          drops.push({ ply: i, notation: state.history[i].notation, drop, side: moverIsWhite ? WHITE : BLACK });
        }
      }
      drops.sort((a, b) => b.drop - a.drop);
      const top3 = drops.slice(0, 3);
      const list = $('reviewList');
      if (list) {
        list.textContent = '';
        if (top3.length === 0) {
          const ok = document.createElement('div');
          ok.className = 'move-log-empty';
          ok.textContent = t('reviewNoMistakes');
          list.appendChild(ok);
        } else {
          top3.forEach(item => {
            const stBefore = E.stateAtPly(state, item.ply);
            recordMistake({
              id: `rev_${state.size}_${item.ply}_${item.notation}`,
              title: `${state.size}×${state.size} · #${item.ply + 1} ${item.notation}`,
              summary: t('reviewDropLabel', { drop: item.drop.toFixed(1) }),
              position: E.encodePosition(stBefore),
              size: state.size,
              move: item.notation
            });
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'review-item';
            const left = document.createElement('span');
            left.textContent = `#${item.ply + 1} ${item.notation}`;
            const right = document.createElement('span');
            right.className = 'review-drop';
            right.textContent = `-${item.drop.toFixed(1)}%`;
            row.appendChild(left);
            row.appendChild(right);
            row.onclick = () => {
              viewIndex = item.ply;
              clearSelection();
              renderAll();
              if (evalActive) runEvaluation();
            };
            list.appendChild(row);
          });
        }
      }
    }
    setTimeout(step, 8);
  }

  // ---- Study Mode ----
  function openStudyLibrary() {
    const dlg = $('studyDialog');
    renderStudyList();
    dlg.showModal();
  }

  function renderStudyList() {
    const tabs = $('studyCatTabs');
    const list = $('studyListContainer');
    const q = ($('studySearchInput').value || '').trim().toLowerCase();
    const cats = ['all', 'opening', 'pie', 'puzzle', 'mistakes'];
    tabs.textContent = '';
    for (const c of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn' + (studyCat === c ? ' active' : '');
      btn.textContent = t('cat_' + c);
      btn.onclick = () => { studyCat = c; renderStudyList(); };
      tabs.appendChild(btn);
    }

    list.textContent = '';
    if (studyCat === 'mistakes') {
      const mistakes = loadMistakes();
      if (!mistakes.length) {
        const empty = document.createElement('div');
        empty.className = 'move-log-empty';
        empty.textContent = t('mistakesEmpty');
        list.appendChild(empty);
        return;
      }
      for (const m of mistakes) {
        if (q && !String(m.title).toLowerCase().includes(q) && !String(m.summary).toLowerCase().includes(q)) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-item';
        const st = document.createElement('strong');
        st.textContent = m.title;
        const sp = document.createElement('span');
        sp.textContent = m.summary || '';
        btn.appendChild(st);
        btn.appendChild(sp);
        btn.onclick = () => {
          $('studyDialog').close();
          if (m.studyId) {
            const found = CL.ITEMS.find(it => it.id === m.studyId);
            if (found) { startStudyItem(found, m.ply || 0); return; }
          }
          const s = m.position ? E.decodePosition(m.position) : null;
          if (s) {
            closeOnlineSession();
            stopStudyAuto();
            state = s;
            viewIndex = null;
            mode = 'solo';
            humanSide = s.turn;
            clearSelection();
            renderAll();
          }
        };
        list.appendChild(btn);
      }
      return;
    }

    for (const item of CL.ITEMS) {
      if (studyCat !== 'all' && item.category !== studyCat) continue;
      const title = CL.getTitle(item, lang);
      const summary = CL.getSummary(item, lang);
      if (q && !title.toLowerCase().includes(q) && !summary.toLowerCase().includes(q)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-item';
      const st = document.createElement('strong');
      st.textContent = title;
      const sp = document.createElement('span');
      sp.textContent = summary;
      btn.appendChild(st);
      btn.appendChild(sp);
      btn.onclick = () => {
        $('studyDialog').close();
        startStudyItem(item);
      };
      list.appendChild(btn);
    }
  }

  function startStudyItem(item, initialPly = 0) {
    cancelAiTurn();
    stopStudyAuto();
    mode = 'study';
    studyItem = item;
    studyGuess = false;
    studyReturnSnap = null;
    clearSelection();
    clearEval();
    goToStudyPly(initialPly);
    renderAll();
  }

  function goToStudyPly(ply) {
    if (!studyItem) return;
    const clamped = Math.max(0, Math.min(studyItem.moves.length, ply));
    studyPly = clamped;
    studyState = studyItem.position
      ? E.decodePosition(studyItem.position)
      : E.createState({ size: studyItem.size, pieRule: studyItem.pieRule });
    for (let i = 0; i < clamped; i++) {
      const mv = E.parseMove(studyState.size, studyItem.moves[i]);
      if (mv) E.applyMove(studyState, mv);
    }
    clearSelection();
    renderAll();
    if (evalActive) runEvaluation();
  }

  function renderStudyBar() {
    if (!studyItem) return;
    $('studyTitle').textContent = CL.getTitle(studyItem, lang);
    const note = studyGuess ? '' : (CL.getNote(studyItem, Math.max(0, studyPly - 1), lang) || CL.getSummary(studyItem, lang));
    $('studyNote').textContent = note;
    $('studyNote').hidden = !note;

    const movesEl = $('studyMoves');
    movesEl.textContent = '';
    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (studyPly === 0 ? ' active' : '');
    startChip.textContent = t('studyStartChip');
    startChip.onclick = () => { stopStudyAuto(); goToStudyPly(0); };
    movesEl.appendChild(startChip);

    studyItem.moves.forEach((mStr, idx) => {
      if (studyGuess && idx >= studyPly) return;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (studyPly === idx + 1 ? ' active' : '');
      chip.textContent = `${idx + 1}. ${mStr}`;
      chip.onclick = () => { stopStudyAuto(); goToStudyPly(idx + 1); };
      movesEl.appendChild(chip);
    });

    $('studyPlayBtn').setAttribute('aria-pressed', String(Boolean(studyAutoTimer)));
    $('studyEvalBtn').setAttribute('aria-pressed', String(evalActive && !studyGuess));
    $('studyEvalBtn').disabled = studyGuess;
    $('studyGuessBtn').setAttribute('aria-pressed', String(studyGuess));
  }

  function stopStudyAuto() {
    if (studyAutoTimer) {
      clearInterval(studyAutoTimer);
      studyAutoTimer = null;
    }
  }

  function handleStudyGuessMove(move) {
    if (!studyItem || studyPly >= studyItem.moves.length) return;
    const expected = E.parseMove(studyState.size, studyItem.moves[studyPly]);
    const match = expected && expected.type === move.type &&
      (move.type === 'swap' || (move.from === expected.from && move.to === expected.to && move.arrow === expected.arrow));
    if (match) {
      $('studyStatus').textContent = t('studyGuessCorrect');
      playTap(460, 0.05);
      goToStudyPly(studyPly + 1);
      return;
    }
    // ±3% winrate tolerance: recognize equivalently strong move
    let isGoodAlt = false;
    try {
      const sExp = E.cloneState(studyState);
      const sAlt = E.cloneState(studyState);
      if (expected && E.applyMove(sExp, expected) && E.applyMove(sAlt, move)) {
        const evExp = AI.evaluatePosition(sExp, { profile: 'fast', opponentLevel: 6 });
        const evAlt = AI.evaluatePosition(sAlt, { profile: 'fast', opponentLevel: 6 });
        const moverExp = evExp ? (100 - (Number(evExp.winRate) || 50)) : 50;
        const moverAlt = evAlt ? (100 - (Number(evAlt.winRate) || 50)) : 50;
        if (moverAlt >= moverExp - 3.0) isGoodAlt = true;
      }
    } catch {}
    if (isGoodAlt) {
      $('studyStatus').textContent = t('studyGuessGood', { move: studyItem.moves[studyPly] });
      playTap(430, 0.05);
      goToStudyPly(studyPly + 1);
      return;
    }
    recordMistake({
      id: `study_${studyItem.id}_${studyPly}`,
      studyId: studyItem.id,
      ply: studyPly,
      title: `${CL.getTitle(studyItem, lang)} · #${studyPly + 1}`,
      summary: t('studyGuessWrong', { move: studyItem.moves[studyPly] })
    });
    $('studyStatus').textContent = t('studyGuessWrong', { move: studyItem.moves[studyPly] });
    playTap(180, 0.06);
    clearSelection();
    renderBoard();
  }

  // ---- P2P Online ----
  function broadcastSpectatorSync() {
    if (!pvpSession || pvpRole !== 'host') return;
    pvpSession.broadcastSpectators({
      t: 'spectate_sync',
      matchId: pvpMatchId,
      seq: pvpSeq,
      record: E.exportRecord(state),
      rules: pvpRules
    });
  }

  function startOnlineSession(role, roomCode) {
    if (!hasOnlinePvP) {
      showToast(t('pvpOfflineUnavailable'));
      return;
    }
    closeOnlineSession();
    pvpRole = role;
    pvpMySide = role === 'host' ? WHITE : BLACK;
    pvpOppDisconnected = false;
    pvpSelfDisconnected = false;
    pvpResignedBy = 0;

    if (role === 'host') {
      const sz = Number($('pvpSizeSelect').value) || 10;
      const pie = Boolean($('pvpPieToggle').checked);
      pvpRules = PvP.normalizeRules({ assist: $('pvpAssistSelect').value, undo: 'consent', assistCap: 3 });
      state = E.createState({ size: sz, pieRule: pie });
      viewIndex = null;
      pvpMatchId = 'm_' + Date.now().toString(36);
      pvpSeq = 0;
      pvpGuard.reset(pvpMatchId);
    }

    mode = 'online';
    clearSelection();
    clearEval();
    evalActive = false;

    pvpSession = PvP.openSession(role, 'amazons', roomCode, {
      onStatus(st, detail) {
        if (st === 'waiting') {
          $('pvpActiveBox').hidden = false;
          $('pvpStatusLine').textContent = t('pvpWaiting', { code: roomCode });
          renderQr($('pvpQrBox'), buildShareUrl());
        } else if (st === 'connected') {
          $('pvpStatusLine').textContent = t('pvpConnected');
          pvpOppDisconnected = false;
          pvpSelfDisconnected = false;
          if (role === 'host') {
            pvpSession.send({
              t: 'hello',
              matchId: pvpMatchId,
              seq: pvpSeq,
              record: E.exportRecord(state),
              rules: pvpRules
            });
          }
          if ($('pvpDialog').open) $('pvpDialog').close();
        } else if (st === 'disconnected') {
          if (navigator.onLine === false) pvpSelfDisconnected = true;
          else pvpOppDisconnected = true;
          $('pvpStatusLine').textContent = t('pvpDisconnected');
        } else if (st === 'error') {
          $('pvpStatusLine').textContent = t('pvpError') + (detail ? ` (${detail})` : '');
        }
        renderAll();
      },
      onMessage(msg) {
        handlePvpMessage(msg);
      },
      onSpectator(peerId) {
        if (peerId && pvpRole === 'host') {
          pvpSession.sendToSpectator(peerId, {
            t: 'spectate_sync',
            matchId: pvpMatchId,
            seq: pvpSeq,
            record: E.exportRecord(state),
            rules: pvpRules
          });
        }
        renderControls();
      }
    });

    $('pvpActiveBox').hidden = false;
    renderQr($('pvpQrBox'), buildShareUrl());
    renderAll();
  }

  function handlePvpMessage(msg) {
    const v = pvpGuard.validate(msg);
    if (!v.ok) return;

    if (msg.t === 'hello' || msg.t === 'sync' || msg.t === 'spectate_sync') {
      const imp = E.importText(msg.record || '');
      if (imp.ok) {
        state = imp.state;
        viewIndex = null;
        pvpMatchId = msg.matchId || pvpMatchId;
        pvpSeq = Number(msg.seq) || state.history.length;
        pvpGuard.reset(pvpMatchId);
        pvpGuard.setExpectedSeq(pvpSeq + 1);
        if (msg.rules) pvpRules = PvP.normalizeRules(msg.rules);
        pvpResignedBy = 0;
        renderAll();
      }
      return;
    }

    if (msg.t === 'move') {
      if (E.applyMove(state, msg.move)) {
        pvpSeq = msg.seq;
        count = state.history.length;
        playTap(280, 0.05);
        if (pvpRole === 'host') broadcastSpectatorSync();
        renderAll();
        if (evalActive) runEvaluation();
      }
      return;
    }

    if (msg.t === 'resign') {
      pvpResignedBy = msg.side || E.opponent(pvpMySide);
      renderAll();
      return;
    }

    if (msg.t === 'undo_req') {
      pvpPendingConsent = { type: 'undo' };
      $('pvpConsentText').textContent = t('pvpUndoReq');
      $('pvpConsentBanner').hidden = false;
      return;
    }

    if (msg.t === 'undo_res') {
      if (msg.accept) {
        E.undoMove(state);
        pvpSeq = Math.max(0, pvpSeq - 1);
        pvpGuard.setExpectedSeq(pvpSeq + 1);
        showToast(t('pvpUndoAccepted'));
        renderAll();
      } else {
        showToast(t('pvpRequestDeclined'));
      }
      return;
    }

    if (msg.t === 'rules_req') {
      pvpPendingConsent = { type: 'rules', rules: PvP.normalizeRules(msg.rules) };
      $('pvpConsentText').textContent = t('pvpRulesReq', { assist: t('assist_' + pvpPendingConsent.rules.assist) });
      $('pvpConsentBanner').hidden = false;
      return;
    }

    if (msg.t === 'rules_res') {
      if (msg.accept && msg.rules) {
        pvpRules = PvP.normalizeRules(msg.rules);
        if ($('pvpDialog').open) $('pvpDialog').close();
        showToast(t('pvpRulesUpdated'));
        renderAll();
      } else {
        showToast(t('pvpRequestDeclined'));
      }
    }
  }

  function closeOnlineSession() {
    cancelAiTurn();
    if (pvpSession) {
      pvpSession.close();
      pvpSession = null;
    }
    pvpRole = null;
    pvpPendingConsent = null;
    pvpOppDisconnected = false;
    pvpSelfDisconnected = false;
    pvpResignedBy = 0;
    if ($('pvpConsentBanner')) $('pvpConsentBanner').hidden = true;
    if ($('pvpActiveBox')) $('pvpActiveBox').hidden = true;
  }

  // ---- URL Hash & Query Handling ----
  function applyUrlParams() {
    const params = new URLSearchParams(location.search);
    const room = params.get('room');
    if (room && /^\d{4,6}$/.test(room)) {
      const spectate = params.get('spectate') === '1';
      $('pvpCodeInput').value = room;
      startOnlineSession(spectate ? 'spectator' : 'guest', room);
      return true;
    }
    if (location.hash && location.hash.length > 1) {
      const h = new URLSearchParams(location.hash.slice(1));
      const studyId = h.get('study');
      if (studyId) {
        const found = CL.ITEMS.find(it => it.id === studyId);
        if (found) {
          startStudyItem(found, Number(h.get('ply')) || 0);
          if (h.get('challenge') === '1') {
            studyGuess = true;
            $('studyStatus').textContent = t('studyGuessPrompt');
            renderAll();
          }
          return true;
        }
      }
      const pos = h.get('pos');
      if (pos) {
        const s = E.decodePosition(pos);
        if (s) {
          state = s;
          viewIndex = null;
          mode = 'solo';
          return true;
        }
      }
      const sz = Number(h.get('size'));
      if (C.VALID_SIZES.includes(sz)) {
        state = E.createState({ size: sz, pieRule: h.get('pie') === '1' });
        return true;
      }
    }
    return false;
  }

  function openHelpDialog() {
    if ($('language')) $('language').value = prefs.lang;
    if ($('evalSpeedSelect')) $('evalSpeedSelect').value = prefs.evalSpeed;
    $('soundToggle').checked = prefs.sound;
    $('hintsToggle').checked = prefs.hints;
    $('themeSelect').value = prefs.theme;
    $('helpDialog').showModal();
  }

  // ---- Wire Events ----
  function bindEvents() {
    $('language').addEventListener('change', e => {
      prefs.lang = e.target.value;
      savePrefs();
      applyLanguage();
    });

    $('levelSelect').addEventListener('change', e => {
      aiLevel = Math.max(1, Math.min(6, Number(e.target.value) || 3));
      saveGameState();
      if (evalActive) runEvaluation();
    });

    $('help').addEventListener('click', openHelpDialog);

    $('soundToggle').addEventListener('change', e => { prefs.sound = e.target.checked; savePrefs(); });
    $('hintsToggle').addEventListener('change', e => { prefs.hints = e.target.checked; savePrefs(); renderBoard(); });
    $('themeSelect').addEventListener('change', e => { prefs.theme = e.target.value; savePrefs(); applyTheme(); });

    for (const sw of document.querySelectorAll('#bgThemeSwatches .bg-swatch')) {
      sw.addEventListener('click', () => {
        prefs.bgTheme = sw.dataset.bgTheme || 'warm';
        savePrefs();
        applyBgTheme(prefs.bgTheme, prefs.bgCustom);
      });
    }
    if ($('bgCustomColor')) {
      $('bgCustomColor').addEventListener('input', e => {
        prefs.bgTheme = 'custom';
        prefs.bgCustom = e.target.value;
        savePrefs();
        applyBgTheme('custom', prefs.bgCustom);
      });
    }

    if ($('reviewMistakesBtn')) $('reviewMistakesBtn').addEventListener('click', runPostGameReview);
    if ($('reviewCloseBtn')) $('reviewCloseBtn').addEventListener('click', () => {
      if ($('reviewResults')) $('reviewResults').hidden = true;
      $('reviewCloseBtn').hidden = true;
    });

    if ($('shareChallengeCheck')) {
      $('shareChallengeCheck').addEventListener('change', () => {
        const url = buildShareUrl();
        $('shareUrlText').textContent = url;
        renderQr($('shareQrBox'), url);
      });
    }

    // Pointer drag-to-move for Step 1 queen move (touch offset -30px upward, 1.15x scale)
    const boardSvgEl = $('boardSvg');
    if (boardSvgEl) {
      const cellFromClient = (clientX, clientY) => {
        const r = boardSvgEl.getBoundingClientRect();
        if (!r.width || !r.height) return -1;
        const cur = getActiveState();
        const size = cur.size;
        const pad = 26, total = 560, boardPx = total - pad * 2, cell = boardPx / size;
        const sx = ((clientX - r.left) / r.width) * total;
        const sy = ((clientY - r.top) / r.height) * total;
        const sc = Math.floor((sx - pad) / cell);
        const sr = Math.floor((sy - pad) / cell);
        if (sr < 0 || sr >= size || sc < 0 || sc >= size) return -1;
        const flipped = (mode === 'solo' && humanSide === BLACK)
          || (mode === 'local' && localFlipped)
          || (mode === 'online' && pvpRole !== 'spectator' && pvpMySide === BLACK);
        const row = flipped ? (size - 1 - sr) : sr;
        const col = flipped ? (size - 1 - sc) : sc;
        return row * size + col;
      };
      boardSvgEl.addEventListener('pointerdown', e => {
        if (mode === 'setup' || !canHumanInteract() || selectedTo >= 0) return;
        const idx = cellFromClient(e.clientX, e.clientY);
        if (idx < 0) return;
        const cur = getActiveState();
        if (cur.board[idx] !== cur.turn) return;
        dragState = { from: idx, startX: e.clientX, startY: e.clientY, active: false, suppressClick: false, ghost: null, isTouch: e.pointerType === 'touch' };
        try { boardSvgEl.setPointerCapture(e.pointerId); } catch {}
      });
      boardSvgEl.addEventListener('pointermove', e => {
        if (!dragState) return;
        const dx = e.clientX - dragState.startX, dy = e.clientY - dragState.startY;
        if (!dragState.active && Math.hypot(dx, dy) > 8) {
          dragState.active = true;
          selectedFrom = dragState.from;
          selectedTo = -1;
          renderBoard();
          const cur = getActiveState();
          const g = svgEl('circle', {
            cx: 0, cy: 0, r: ((560 - 52) / cur.size) * 0.42,
            fill: cur.turn === WHITE ? '#fdfcf7' : '#2b2926',
            stroke: '#d9a326', 'stroke-width': 3.5, opacity: 0.92,
            'pointer-events': 'none', class: 'drag-ghost'
          });
          boardSvgEl.appendChild(g);
          dragState.ghost = g;
        }
        if (dragState.active && dragState.ghost) {
          const r = boardSvgEl.getBoundingClientRect();
          const yOff = dragState.isTouch ? -30 : 0;
          const sx = ((e.clientX - r.left) / r.width) * 560;
          const sy = ((e.clientY + yOff - r.top) / r.height) * 560;
          dragState.ghost.setAttribute('cx', String(sx));
          dragState.ghost.setAttribute('cy', String(sy));
        }
      });
      const finishDrag = e => {
        if (!dragState) return;
        const ds = dragState;
        dragState = null;
        if (ds.ghost && ds.ghost.parentNode) ds.ghost.remove();
        if (!ds.active) return;
        const yOff = ds.isTouch ? -30 : 0;
        const dest = cellFromClient(e.clientX, e.clientY + yOff);
        const cur = getActiveState();
        if (dest >= 0 && dest !== ds.from && cur.board[dest] === EMPTY && E.isClearRay(cur.board, cur.size, ds.from, dest, -1)) {
          selectedFrom = ds.from;
          selectedTo = dest;
          playTap(380, 0.035);
          renderBoard();
          renderStatus();
          dragState = { suppressClick: true };
        }
      };
      boardSvgEl.addEventListener('pointerup', finishDrag);
      boardSvgEl.addEventListener('pointercancel', finishDrag);
    }

    $('quickShareBtn').addEventListener('click', () => {
      if ($('shareChallengeRow')) $('shareChallengeRow').hidden = mode !== 'study' || !studyItem;
      if ($('shareChallengeCheck')) $('shareChallengeCheck').checked = false;
      const url = buildShareUrl();
      $('shareUrlText').textContent = url;
      renderQr($('shareQrBox'), url);
      $('shareDialog').showModal();
    });

    $('shareNativeBtn').addEventListener('click', e => shareCurrentUrl(e.currentTarget));
    $('shareResultBtn').addEventListener('click', e => shareCurrentUrl(e.currentTarget));
    $('shareCopyLinkBtn').addEventListener('click', e => copyText(buildShareUrl(), e.currentTarget));
    $('shareCopyRecordBtn').addEventListener('click', e => copyText(E.exportRecord(getActiveState()), e.currentTarget));

    if ($('fatalResetBtn')) $('fatalResetBtn').addEventListener('click', resetAllSavedSettings);
    if ($('fatalReloadBtn')) $('fatalReloadBtn').addEventListener('click', () => location.replace(location.href));
    if ($('fatalDismissBtn')) $('fatalDismissBtn').addEventListener('click', () => { $('fatalNotice').hidden = true; });

    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
      const anyDialogOpen = isAnyDialogOpen();
      if (e.key === '?' && !typing && !anyDialogOpen) {
        e.preventDefault();
        openHelpDialog();
        return;
      }
      if (e.key === 'Escape' && !anyDialogOpen && selectedFrom >= 0) {
        clearSelection();
        renderBoard();
        renderStatus();
        return;
      }
      if (!typing && !anyDialogOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (mode === 'study' && studyItem) {
          e.preventDefault();
          stopStudyAuto();
          goToStudyPly(studyPly + (e.key === 'ArrowLeft' ? -1 : 1));
          return;
        }
        if ((mode === 'solo' || mode === 'local' || mode === 'online') && state.history.length > 0) {
          e.preventDefault();
          const curIdx = viewIndex === null ? state.history.length : viewIndex;
          const nextIdx = Math.max(0, Math.min(state.history.length, curIdx + (e.key === 'ArrowLeft' ? -1 : 1)));
          viewIndex = nextIdx === state.history.length ? null : nextIdx;
          clearSelection();
          renderAll();
          if (evalActive) runEvaluation();
        }
      }
    });

    $('pieSwapBtn').addEventListener('click', () => {
      if (canHumanInteract() && E.canPieSwap(getActiveState())) {
        commitPlayerMove({ type: 'swap' });
      }
    });

    $('cancelStepBtn').addEventListener('click', () => {
      selectedTo = -1;
      renderBoard();
      renderStatus();
    });

    $('resumeAiBtn').addEventListener('click', () => {
      if (mode !== 'solo' || viewIndex === null) return;
      state = E.stateAtPly(state, viewIndex);
      viewIndex = null;
      humanSide = E.opponent(state.turn);
      renderAll();
      triggerAiIfNeeded();
    });

    $('backToStudyBtn').addEventListener('click', () => {
      if (!studyReturnSnap) return;
      const snap = studyReturnSnap;
      studyReturnSnap = null;
      startStudyItem(snap.item, snap.ply);
    });

    function performUndo() {
      if (mode === 'online' && pvpSession) {
        pvpSession.send({ t: 'undo_req', matchId: pvpMatchId });
        showToast(t('pvpUndoSent'), $('undoBtn'));
        return;
      }
      if (aiThinking || state.history.length === 0) return;
      viewIndex = null;
      clearSelection();
      if (mode === 'solo' && state.turn === humanSide && state.history.length >= 2) {
        E.undoMove(state);
        E.undoMove(state);
      } else {
        E.undoMove(state);
      }
      count = state.history.length;
      saveGameState();
      renderAll();
      if (evalActive) runEvaluation();
  }
  $('undoBtn').addEventListener('click', () => {
    if (mode !== 'local') return performUndo();
    if ($('localUndo') || $('undoBtn').disabled) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'localUndo';
    const question = document.createElement('p');
    question.textContent = t('pvpUndoReq');
    dialog.setAttribute('aria-label', question.textContent);
    dialog.append(question);
    for (const key of ['pvpDecline', 'pvpAccept']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-btn';
      button.textContent = t(key);
      button.addEventListener('click', () => {
        if (!dialog.open) return;
        dialog.close();
        dialog.remove();
        if (key === 'pvpAccept') performUndo();
      });
      dialog.append(button);
    }
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
    });

    $('redoBtn').addEventListener('click', () => {
      if (mode === 'online' || aiThinking || state.redoStack.length === 0) return;
      viewIndex = null;
      clearSelection();
      if (mode === 'solo' && state.redoStack.length >= 2) {
        E.redoMove(state);
        E.redoMove(state);
      } else {
        E.redoMove(state);
      }
      count = state.history.length;
      saveGameState();
      renderAll();
      if (evalActive) runEvaluation();
    });

    $('swapBtn').addEventListener('click', e => {
      if (mode === 'online' || aiThinking) return;
      if (mode === 'local') {
        localFlipped = !localFlipped;
        clearSelection();
        renderAll();
        showToast(t('localFlippedToast'), e.currentTarget);
        return;
      }
      humanSide = E.opponent(humanSide);
      clearSelection();
      saveGameState();
      renderAll();
      if (mode === 'solo') triggerAiIfNeeded();
    });

    $('evalBtn').addEventListener('click', () => {
      if (!isEvalAllowed()) return;
      evalActive = !evalActive;
      if (evalActive) runEvaluation();
      else { clearEval(); renderAll(); }
    });

    $('evalSpeedSelect').addEventListener('change', e => {
      prefs.evalSpeed = e.target.value;
      savePrefs();
      if (evalActive) runEvaluation();
    });

    $('newGameQuickBtn').addEventListener('click', () => {
      $('ngSizeSelect').value = String(state.size);
      $('ngSideSelect').value = String(humanSide);
      $('ngPieToggle').checked = state.pieRule;
      $('newGameDialog').showModal();
    });

    $('ngCancelBtn').addEventListener('click', () => $('newGameDialog').close());
    $('ngStartBtn').addEventListener('click', () => {
      const sz = Number($('ngSizeSelect').value) || 10;
      const side = Number($('ngSideSelect').value) === BLACK ? BLACK : WHITE;
      const pie = Boolean($('ngPieToggle').checked);
      closeOnlineSession();
      stopStudyAuto();
      if (mode !== 'local') mode = 'solo';
      humanSide = side;
      state = E.createState({ size: sz, pieRule: pie });
      viewIndex = null;
      count = 0;
      clearSelection();
      clearEval();
      saveGameState();
      $('newGameDialog').close();
      renderAll();
      if (mode === 'solo') triggerAiIfNeeded();
    });

    $('menuBtn').addEventListener('click', () => {
      $('localAssistBox').hidden = mode !== 'local';
      $('localAssistSelect').value = prefs.localAssist;
      $('menuDialog').showModal();
    });

    $('localAssistSelect').addEventListener('change', e => {
      prefs.localAssist = e.target.value;
      savePrefs();
      renderAll();
      if (evalActive) runEvaluation();
    });

    $('modeSoloBtn').addEventListener('click', () => {
      closeOnlineSession();
      stopStudyAuto();
      mode = 'solo';
      $('menuDialog').close();
      renderAll();
      triggerAiIfNeeded();
    });

    $('modeLocalBtn').addEventListener('click', () => {
      closeOnlineSession();
      stopStudyAuto();
      mode = 'local';
      $('localAssistBox').hidden = false;
      $('localAssistSelect').value = prefs.localAssist;
      saveGameState();
      renderAll();
    });

    $('modeOnlineBtn').addEventListener('click', e => {
      $('menuDialog').close();
      if (!hasOnlinePvP) {
        showToast(t('pvpOfflineUnavailable'));
        return;
      }
      $('pvpSizeSelect').value = String(state.size);
      $('pvpPieToggle').checked = state.pieRule;
      $('pvpAssistSelect').value = pvpRules.assist;
      $('pvpDialog').showModal();
    });

    $('modeStudyBtn').addEventListener('click', () => {
      $('menuDialog').close();
      openStudyLibrary();
    });

    $('modeSetupBtn').addEventListener('click', () => {
      $('menuDialog').close();
      closeOnlineSession();
      stopStudyAuto();
      mode = 'setup';
      setupSize = state.size;
      setupBoard = new Uint8Array(state.board);
      setupTurn = state.turn;
      setupTool = WHITE;
      clearSelection();
      clearEval();
      evalActive = false;
      renderAll();
    });

    $('modeIoBtn').addEventListener('click', () => {
      if ($('shareDialog').open) $('shareDialog').close();
      if ($('menuDialog').open) $('menuDialog').close();
      $('ioTextArea').value = E.exportRecord(getActiveState());
      $('ioStatus').textContent = '';
      $('ioDialog').showModal();
    });

    // Save / Load (#ioDialog)
    $('ioCopyBtn').addEventListener('click', e => copyText($('ioTextArea').value, e.currentTarget));
    $('ioDownloadBtn').addEventListener('click', e => {
      const blob = new Blob([$('ioTextArea').value], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', url);
      a.setAttribute('download', `amazons-${state.size}x${state.size}.txt`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t('downloaded'), e.currentTarget);
    });
    $('ioImportBtn').addEventListener('click', () => {
      const res = E.importText($('ioTextArea').value);
      if (!res.ok) {
        $('ioStatus').textContent = t('importError');
        return;
      }
      closeOnlineSession();
      stopStudyAuto();
      state = res.state;
      viewIndex = null;
      count = state.history.length;
      if (mode !== 'local') mode = 'solo';
      clearSelection();
      clearEval();
      saveGameState();
      $('ioDialog').close();
      renderAll();
      showToast(t('importedOk'));
    });

    // Setup controls
    function disarmSetupClear() {
      setupClearArmed = false;
      clearTimeout(setupClearTimer);
      const btn = $('setupClearBtn');
      if (btn) {
        btn.classList.remove('danger-btn');
        btn.textContent = t('setupClear');
      }
    }
    $('setupSizeBtn').addEventListener('click', () => {
      disarmSetupClear();
      const idx = C.VALID_SIZES.indexOf(setupSize);
      setupSize = C.VALID_SIZES[(idx + 1) % C.VALID_SIZES.length];
      setupBoard = E.createInitialBoard(setupSize);
      renderAll();
    });
    $('setupTurnBtn').addEventListener('click', () => {
      disarmSetupClear();
      setupTurn = E.opponent(setupTurn);
      renderAll();
    });
    $('setupShareBtn').addEventListener('click', () => {
      disarmSetupClear();
      const url = buildShareUrl();
      $('shareUrlText').textContent = url;
      renderQr($('shareQrBox'), url);
      $('shareDialog').showModal();
    });
    $('toolWhiteBtn').addEventListener('click', () => { disarmSetupClear(); setupTool = WHITE; renderControls(); });
    $('toolBlackBtn').addEventListener('click', () => { disarmSetupClear(); setupTool = BLACK; renderControls(); });
    $('toolArrowBtn').addEventListener('click', () => { disarmSetupClear(); setupTool = ARROW; renderControls(); });
    $('toolEraseBtn').addEventListener('click', () => { disarmSetupClear(); setupTool = EMPTY; renderControls(); });
    $('setupStdBtn').addEventListener('click', () => { disarmSetupClear(); setupBoard = E.createInitialBoard(setupSize); renderBoard(); });
    $('setupClearBtn').addEventListener('click', e => {
      if (!setupBoard) return;
      const hasAnyPiece = setupBoard.some(v => v !== EMPTY);
      if (!hasAnyPiece) return;
      if (!setupClearArmed) {
        setupClearArmed = true;
        e.currentTarget.classList.add('danger-btn');
        e.currentTarget.textContent = t('setupClearConfirm');
        clearTimeout(setupClearTimer);
        setupClearTimer = setTimeout(disarmSetupClear, 3000);
        return;
      }
      disarmSetupClear();
      setupBoard = new Uint8Array(setupSize * setupSize);
      renderBoard();
    });
    $('setupCancelBtn').addEventListener('click', () => { disarmSetupClear(); mode = 'solo'; renderAll(); });
    $('setupStartBtn').addEventListener('click', () => {
      const check = E.validateSetup(setupBoard, setupSize, setupTurn);
      if (!check.ok) {
        showToast(t('setupInvalid_' + check.error), $('setupStartBtn'));
        return;
      }
      state = E.createState({ size: setupSize, pieRule: false, board: setupBoard, turn: setupTurn });
      viewIndex = null;
      humanSide = setupTurn;
      mode = 'solo';
      count = 0;
      clearSelection();
      saveGameState();
      renderAll();
    });

    // Study controls
    $('studySearchInput').addEventListener('input', () => renderStudyList());
    $('studyFirstBtn').addEventListener('click', () => { stopStudyAuto(); goToStudyPly(0); });
    $('studyPrevBtn').addEventListener('click', () => { stopStudyAuto(); goToStudyPly(studyPly - 1); });
    $('studyNextBtn').addEventListener('click', () => { stopStudyAuto(); goToStudyPly(studyPly + 1); });
    $('studyPlayBtn').addEventListener('click', () => {
      if (studyAutoTimer) {
        stopStudyAuto();
        renderStudyBar();
      } else {
        studyAutoTimer = setInterval(() => {
          if (!studyItem || studyPly >= studyItem.moves.length) {
            stopStudyAuto();
            renderStudyBar();
            return;
          }
          goToStudyPly(studyPly + 1);
        }, 1200);
        renderStudyBar();
      }
    });
    $('studyEvalBtn').addEventListener('click', () => {
      if (studyGuess) return;
      evalActive = !evalActive;
      if (evalActive) runEvaluation();
      else { clearEval(); renderAll(); }
    });
    $('studyGuessBtn').addEventListener('click', () => {
      studyGuess = !studyGuess;
      if (studyGuess) {
        studyPrevEvalActive = evalActive;
        evalActive = false;
        clearEval();
        $('studyStatus').textContent = t('studyGuessPrompt');
      } else {
        evalActive = studyPrevEvalActive;
        $('studyStatus').textContent = '';
        if (evalActive) runEvaluation();
      }
      renderAll();
    });
    $('studyTakeoverBtn').addEventListener('click', () => {
      if (!studyItem || !studyState) return;
      stopStudyAuto();
      studyReturnSnap = { item: studyItem, ply: studyPly };
      state = E.cloneState(studyState);
      viewIndex = null;
      humanSide = state.turn;
      mode = 'solo';
      renderAll();
      if (evalActive) runEvaluation();
    });
    $('studyShareBtn').addEventListener('click', () => {
      if ($('shareChallengeRow')) $('shareChallengeRow').hidden = false;
      if ($('shareChallengeCheck')) $('shareChallengeCheck').checked = true;
      const url = buildShareUrl();
      $('shareUrlText').textContent = url;
      renderQr($('shareQrBox'), url);
      $('shareDialog').showModal();
    });
    $('studyListBtn').addEventListener('click', () => openStudyLibrary());
    $('studyExitBtn').addEventListener('click', () => {
      stopStudyAuto();
      mode = 'solo';
      clearEval();
      renderAll();
    });

    // P2P dialog & consent banners
    $('pvpCreateBtn').addEventListener('click', () => {
      const code = PvP.generateRoomCode();
      $('pvpCodeInput').value = code;
      startOnlineSession('host', code);
    });
    $('pvpJoinBtn').addEventListener('click', () => {
      const code = PvP.sanitizeRoomCode($('pvpCodeInput').value);
      if (code.length < 4) { showToast(t('pvpInvalidCode'), $('pvpJoinBtn')); return; }
      startOnlineSession('guest', code);
    });
    $('pvpSpectateBtn').addEventListener('click', () => {
      const code = PvP.sanitizeRoomCode($('pvpCodeInput').value);
      if (code.length < 4) { showToast(t('pvpInvalidCode'), $('pvpSpectateBtn')); return; }
      startOnlineSession('spectator', code);
    });
    $('pvpCopyRoomBtn').addEventListener('click', e => copyText(buildShareUrl(), e.currentTarget));
    $('pvpCopySpecBtn').addEventListener('click', e => copyText(buildSpectatorUrl(), e.currentTarget));
    $('pvpLeaveBtn').addEventListener('click', () => {
      closeOnlineSession();
      mode = 'solo';
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpRulesBtn').addEventListener('click', () => {
      if ($('pvpLiveAssistSelect')) $('pvpLiveAssistSelect').value = pvpRules.assist;
      $('pvpResignBar').hidden = !$('pvpResignBar').hidden;
    });
    if ($('pvpProposeRulesBtn')) {
      $('pvpProposeRulesBtn').addEventListener('click', e => {
        if (!pvpSession || !pvpSession.isConnected()) return;
        const nextRules = PvP.normalizeRules({ ...pvpRules, assist: $('pvpLiveAssistSelect').value });
        pvpSession.send({ t: 'rules_req', matchId: pvpMatchId, rules: nextRules });
        showToast(t('pvpRulesSent'), e.currentTarget);
      });
    }
    function disarmPvpResign() {
      pvpResignArmed = false;
      clearTimeout(pvpResignTimer);
      if ($('pvpBarResignBtn')) $('pvpBarResignBtn').textContent = t('pvpResign');
    }
    $('pvpBarCancelBtn').addEventListener('click', () => { disarmPvpResign(); $('pvpResignBar').hidden = true; });
    $('pvpBarResignBtn').addEventListener('click', e => {
      if (!pvpResignArmed) {
        pvpResignArmed = true;
        e.currentTarget.textContent = t('resignConfirm');
        clearTimeout(pvpResignTimer);
        pvpResignTimer = setTimeout(disarmPvpResign, 3000);
        return;
      }
      disarmPvpResign();
      $('pvpResignBar').hidden = true;
      if (pvpSession && pvpSession.isConnected()) {
        pvpSession.send({ t: 'resign', matchId: pvpMatchId, side: pvpMySide });
        pvpResignedBy = pvpMySide;
        renderAll();
      }
    });
    $('pvpAcceptBtn').addEventListener('click', () => {
      $('pvpConsentBanner').hidden = true;
      if (!pvpPendingConsent || !pvpSession) return;
      if (pvpPendingConsent.type === 'undo') {
        E.undoMove(state);
        pvpSeq = Math.max(0, pvpSeq - 1);
        pvpGuard.setExpectedSeq(pvpSeq + 1);
        pvpSession.send({ t: 'undo_res', matchId: pvpMatchId, accept: true });
      } else if (pvpPendingConsent.type === 'rules') {
        pvpRules = pvpPendingConsent.rules;
        pvpSession.send({ t: 'rules_res', matchId: pvpMatchId, accept: true, rules: pvpRules });
      }
      pvpPendingConsent = null;
      renderAll();
    });
    $('pvpDeclineBtn').addEventListener('click', () => {
      $('pvpConsentBanner').hidden = true;
      if (!pvpPendingConsent || !pvpSession) return;
      const type = pvpPendingConsent.type === 'undo' ? 'undo_res' : 'rules_res';
      pvpSession.send({ t: type, matchId: pvpMatchId, accept: false });
      pvpPendingConsent = null;
    });

    window.addEventListener('online', () => {
      if (mode === 'online' && pvpSelfDisconnected) { pvpSelfDisconnected = false; renderStatus(); }
    });
    window.addEventListener('offline', () => {
      if (mode === 'online') { pvpSelfDisconnected = true; renderStatus(); }
    });
  }

  function init() {
    if ($('version') && typeof RELEASE !== 'undefined') {
      $('version').textContent = RELEASE;
    }
    loadPrefs();
    applyTheme();
    bindEvents();
    if (!applyUrlParams()) {
      loadGameState();
    }
    count = state.history.length;
    applyLanguage();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('error', e => {
      if (e && typeof e.message === 'string' && /ResizeObserver/i.test(e.message)) return;
      showFatalNotice();
    });
    window.addEventListener('unhandledrejection', () => {
      showFatalNotice();
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }

  return {
    getState: () => state,
    getMode: () => mode,
    isBusy: () => state.history.length > 0 && state.winner === 0
  };
})();
