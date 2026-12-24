'use strict';

const AmazonsEngine = (() => {
  const cfg = typeof AmazonsConfig !== 'undefined' ? AmazonsConfig : require('./config.js');
  const { EMPTY, WHITE, BLACK, ARROW, DEFAULT_SIZE, VALID_SIZES, INITIAL_QUEENS } = cfg;

  const DIRS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1]
  ];

  function opponent(side) {
    return side === WHITE ? BLACK : WHITE;
  }

  function normalizeSize(s) {
    const n = Number(s);
    return VALID_SIZES.includes(n) ? n : DEFAULT_SIZE;
  }

  function idx(size, r, c) {
    return r * size + c;
  }

  function rcOf(size, i) {
    return [(i / size) | 0, i % size];
  }

  function rcToCoord(size, r, c) {
    return String.fromCharCode(97 + c) + String(size - r);
  }

  function idxToCoord(size, i) {
    return rcToCoord(size, (i / size) | 0, i % size);
  }

  function coordToIdx(size, str) {
    if (typeof str !== 'string') return -1;
    const m = /^([a-j])(\d{1,2})$/i.exec(str.trim());
    if (!m) return -1;
    const c = m[1].toLowerCase().charCodeAt(0) - 97;
    const rank = Number(m[2]);
    if (c < 0 || c >= size || rank < 1 || rank > size) return -1;
    const r = size - rank;
    return r * size + c;
  }

  function formatMove(size, move) {
    if (!move) return '';
    if (move.type === 'swap') return 'swap';
    return `${idxToCoord(size, move.from)}-${idxToCoord(size, move.to)}/${idxToCoord(size, move.arrow)}`;
  }

  function parseMove(size, str) {
    if (typeof str !== 'string') return null;
    const s = str.trim().toLowerCase();
    if (s === 'swap' || s === 'pie') return { type: 'swap' };
    const m = /^([a-j]\d{1,2})\s*[-–>]\s*([a-j]\d{1,2})\s*(?:\/|\(|\[|,|\s+)\s*([a-j]\d{1,2})[\)\]]?$/.exec(s);
    if (!m) return null;
    const from = coordToIdx(size, m[1]);
    const to = coordToIdx(size, m[2]);
    const arrow = coordToIdx(size, m[3]);
    if (from < 0 || to < 0 || arrow < 0) return null;
    return { type: 'move', from, to, arrow };
  }

  function createInitialBoard(size) {
    const n = normalizeSize(size);
    const board = new Uint8Array(n * n);
    const placement = INITIAL_QUEENS[n];
    for (const [r, c] of placement[WHITE]) board[r * n + c] = WHITE;
    for (const [r, c] of placement[BLACK]) board[r * n + c] = BLACK;
    return board;
  }

  function createState(options = {}) {
    const size = normalizeSize(options.size || DEFAULT_SIZE);
    const pieRule = Boolean(options.pieRule);
    const board = options.board ? new Uint8Array(options.board) : createInitialBoard(size);
    const turn = options.turn === BLACK ? BLACK : WHITE;
    const ply = Number.isInteger(options.ply) ? Math.max(0, options.ply) : 0;
    const pieSwapped = Boolean(options.pieSwapped);
    const state = {
      size,
      pieRule,
      board,
      turn,
      ply,
      pieSwapped,
      winner: 0,
      history: [],
      redoStack: [],
      lastMove: null,
      initialBoard: new Uint8Array(board),
      initialTurn: turn,
      initialPly: ply,
      initialPieSwapped: pieSwapped
    };
    state.winner = computeWinner(state);
    return state;
  }

  function cloneState(state) {
    return {
      size: state.size,
      pieRule: state.pieRule,
      board: new Uint8Array(state.board),
      turn: state.turn,
      ply: state.ply,
      pieSwapped: state.pieSwapped,
      winner: state.winner,
      history: state.history.map(h => ({ ...h })),
      redoStack: state.redoStack.map(h => ({ ...h })),
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      initialBoard: new Uint8Array(state.initialBoard),
      initialTurn: state.initialTurn,
      initialPly: state.initialPly,
      initialPieSwapped: state.initialPieSwapped
    };
  }

  function canPieSwap(state) {
    return state.winner === 0 && state.pieRule && state.ply === 1 && !state.pieSwapped && state.turn === BLACK;
  }

  function getQueenMoves(board, size, fromIdx) {
    const out = [];
    const r0 = (fromIdx / size) | 0;
    const c0 = fromIdx % size;
    for (let d = 0; d < 8; d++) {
      const dr = DIRS[d][0], dc = DIRS[d][1];
      let r = r0 + dr, c = c0 + dc;
      while (r >= 0 && r < size && c >= 0 && c < size) {
        const i = r * size + c;
        if (board[i] !== EMPTY) break;
        out.push(i);
        r += dr;
        c += dc;
      }
    }
    return out;
  }

  function getArrowTargets(board, size, fromIdx, toIdx) {
    const out = [];
    const r0 = (toIdx / size) | 0;
    const c0 = toIdx % size;
    for (let d = 0; d < 8; d++) {
      const dr = DIRS[d][0], dc = DIRS[d][1];
      let r = r0 + dr, c = c0 + dc;
      while (r >= 0 && r < size && c >= 0 && c < size) {
        const i = r * size + c;
        if (i !== fromIdx && board[i] !== EMPTY) break;
        out.push(i);
        r += dr;
        c += dc;
      }
    }
    return out;
  }

  function isClearRay(board, size, a, b, ignoreIdx = -1) {
    if (a === b) return false;
    const ra = (a / size) | 0, ca = a % size;
    const rb = (b / size) | 0, cb = b % size;
    const dr = rb - ra, dc = cb - ca;
    if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return false;
    const sr = Math.sign(dr), sc = Math.sign(dc);
    let r = ra + sr, c = ca + sc;
    while (true) {
      const i = r * size + c;
      if (i !== ignoreIdx && board[i] !== EMPTY) return false;
      if (r === rb && c === cb) return true;
      r += sr;
      c += sc;
    }
  }

  function hasAnyLegalMove(board, size, side) {
    const len = size * size;
    for (let i = 0; i < len; i++) {
      if (board[i] !== side) continue;
      const r0 = (i / size) | 0, c0 = i % size;
      for (let d = 0; d < 8; d++) {
        const r = r0 + DIRS[d][0], c = c0 + DIRS[d][1];
        if (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === EMPTY) {
          return true;
        }
      }
    }
    return false;
  }

  function computeWinner(state) {
    if (canPieSwap(state)) return 0;
    if (!hasAnyLegalMove(state.board, state.size, state.turn)) {
      return opponent(state.turn);
    }
    return 0;
  }

  function isLegalMove(state, move) {
    if (!move || state.winner !== 0) return false;
    if (move.type === 'swap') return canPieSwap(state);
    const { from, to, arrow } = move;
    const len = state.size * state.size;
    if (!Number.isInteger(from) || !Number.isInteger(to) || !Number.isInteger(arrow)) return false;
    if (from < 0 || from >= len || to < 0 || to >= len || arrow < 0 || arrow >= len) return false;
    if (state.board[from] !== state.turn) return false;
    if (!isClearRay(state.board, state.size, from, to, -1)) return false;
    if (!isClearRay(state.board, state.size, to, arrow, from)) return false;
    return true;
  }

  function getAllLegalMoves(state) {
    if (state.winner !== 0) return [];
    const moves = [];
    if (canPieSwap(state)) moves.push({ type: 'swap' });
    const { board, size, turn } = state;
    const len = size * size;
    for (let from = 0; from < len; from++) {
      if (board[from] !== turn) continue;
      const dests = getQueenMoves(board, size, from);
      for (let di = 0; di < dests.length; di++) {
        const to = dests[di];
        const arrows = getArrowTargets(board, size, from, to);
        for (let ai = 0; ai < arrows.length; ai++) {
          moves.push({ type: 'move', from, to, arrow: arrows[ai] });
        }
      }
    }
    return moves;
  }

  function applyMove(state, move, clearRedo = true) {
    if (!isLegalMove(state, move)) return false;
    const side = state.turn;
    if (move.type === 'swap') {
      const len = state.size * state.size;
      for (let i = 0; i < len; i++) {
        if (state.board[i] === WHITE) state.board[i] = BLACK;
        else if (state.board[i] === BLACK) state.board[i] = WHITE;
      }
      state.pieSwapped = true;
      state.turn = opponent(side);
      state.ply += 1;
      const entry = { type: 'swap', side, notation: 'swap' };
      state.history.push(entry);
      state.lastMove = entry;
      if (clearRedo) state.redoStack = [];
      state.winner = computeWinner(state);
      return true;
    }

    const { from, to, arrow } = move;
    state.board[from] = EMPTY;
    state.board[to] = side;
    state.board[arrow] = ARROW;
    state.turn = opponent(side);
    state.ply += 1;
    const entry = {
      type: 'move',
      from,
      to,
      arrow,
      side,
      notation: formatMove(state.size, { type: 'move', from, to, arrow })
    };
    state.history.push(entry);
    state.lastMove = entry;
    if (clearRedo) state.redoStack = [];
    state.winner = computeWinner(state);
    return true;
  }

  function undoMove(state) {
    if (state.history.length === 0) return null;
    const entry = state.history.pop();
    if (entry.type === 'swap') {
      const len = state.size * state.size;
      for (let i = 0; i < len; i++) {
        if (state.board[i] === WHITE) state.board[i] = BLACK;
        else if (state.board[i] === BLACK) state.board[i] = WHITE;
      }
      state.pieSwapped = false;
      state.turn = entry.side;
      state.ply -= 1;
    } else {
      state.board[entry.arrow] = EMPTY;
      state.board[entry.to] = EMPTY;
      state.board[entry.from] = entry.side;
      state.turn = entry.side;
      state.ply -= 1;
    }
    state.redoStack.push(entry);
    state.lastMove = state.history.length ? state.history[state.history.length - 1] : null;
    state.winner = computeWinner(state);
    return entry;
  }

  function redoMove(state) {
    if (state.redoStack.length === 0) return null;
    const entry = state.redoStack.pop();
    const ok = applyMove(state, entry, false);
    if (!ok) {
      state.redoStack.push(entry);
      return null;
    }
    return entry;
  }

  function stateAtPly(state, targetHistoryIndex) {
    const clamped = Math.max(0, Math.min(state.history.length, targetHistoryIndex));
    const s = createState({
      size: state.size,
      pieRule: state.pieRule,
      board: state.initialBoard,
      turn: state.initialTurn,
      ply: state.initialPly,
      pieSwapped: state.initialPieSwapped
    });
    for (let i = 0; i < clamped; i++) {
      applyMove(s, state.history[i], true);
    }
    return s;
  }

  function countPieces(board) {
    let w = 0, b = 0, a = 0, e = 0;
    for (let i = 0; i < board.length; i++) {
      const v = board[i];
      if (v === WHITE) w++;
      else if (v === BLACK) b++;
      else if (v === ARROW) a++;
      else e++;
    }
    return { white: w, black: b, arrows: a, empty: e };
  }

  function encodePosition(state) {
    const { size, pieRule, pieSwapped, turn, ply, board } = state;
    const rows = [];
    for (let r = 0; r < size; r++) {
      let rowStr = '';
      let emp = 0;
      for (let c = 0; c < size; c++) {
        const v = board[r * size + c];
        if (v === EMPTY) {
          emp++;
        } else {
          if (emp > 0) { rowStr += String(emp); emp = 0; }
          rowStr += v === WHITE ? 'W' : v === BLACK ? 'B' : 'X';
        }
      }
      if (emp > 0) rowStr += String(emp);
      rows.push(rowStr);
    }
    return `AMZ:${size}:${pieRule ? 1 : 0}:${pieSwapped ? 1 : 0}:${turn === WHITE ? 'w' : 'b'}:${ply}:${rows.join('/')}`;
  }

  function decodePosition(code) {
    if (typeof code !== 'string') return null;
    const m = /^AMZ:(\d+):([01]):([01]):([wb]):(\d+):([WBX0-9/]+)$/i.exec(code.trim());
    if (!m) return null;
    const size = Number(m[1]);
    if (!VALID_SIZES.includes(size)) return null;
    const pieRule = m[2] === '1';
    const pieSwapped = m[3] === '1';
    const turn = m[4].toLowerCase() === 'b' ? BLACK : WHITE;
    const ply = Number(m[5]);
    const rows = m[6].split('/');
    if (rows.length !== size) return null;
    const board = new Uint8Array(size * size);
    for (let r = 0; r < size; r++) {
      const rowStr = rows[r];
      let c = 0;
      let i = 0;
      while (i < rowStr.length) {
        const ch = rowStr[i];
        if (ch >= '0' && ch <= '9') {
          let num = 0;
          while (i < rowStr.length && rowStr[i] >= '0' && rowStr[i] <= '9') {
            num = num * 10 + (rowStr.charCodeAt(i) - 48);
            i++;
          }
          if (num <= 0) return null;
          c += num;
        } else {
          if (c >= size) return null;
          const up = ch.toUpperCase();
          if (up === 'W') board[r * size + c] = WHITE;
          else if (up === 'B') board[r * size + c] = BLACK;
          else if (up === 'X') board[r * size + c] = ARROW;
          else return null;
          c++;
          i++;
        }
      }
      if (c !== size) return null;
    }
    const counts = countPieces(board);
    if (counts.white === 0 || counts.black === 0) return null;
    return createState({ size, pieRule, pieSwapped, turn, ply, board });
  }

  function isStandardInitial(state) {
    if (state.initialTurn !== WHITE || state.initialPly !== 0 || state.initialPieSwapped) return false;
    const std = createInitialBoard(state.size);
    if (std.length !== state.initialBoard.length) return false;
    for (let i = 0; i < std.length; i++) {
      if (std[i] !== state.initialBoard[i]) return false;
    }
    return true;
  }

  function exportRecord(state) {
    const lines = [];
    lines.push(`[Amazons size=${state.size} pie=${state.pieRule ? 1 : 0}]`);
    if (!isStandardInitial(state)) {
      const initS = createState({
        size: state.size,
        pieRule: state.pieRule,
        board: state.initialBoard,
        turn: state.initialTurn,
        ply: state.initialPly,
        pieSwapped: state.initialPieSwapped
      });
      lines.push(`[Position ${encodePosition(initS)}]`);
    }
    if (state.history.length > 0) {
      const pairs = [];
      for (let i = 0; i < state.history.length; i += 2) {
        const num = (i >> 1) + 1;
        const m1 = state.history[i].notation;
        const m2 = state.history[i + 1] ? ' ' + state.history[i + 1].notation : '';
        pairs.push(`${num}. ${m1}${m2}`);
      }
      lines.push(pairs.join('\n'));
    } else if (isStandardInitial(state)) {
      lines.push(encodePosition(state));
    }
    return lines.join('\n');
  }

  function importText(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) return { ok: false, error: 'empty' };
    const text = rawText.trim();

    // Direct position code
    if (/^AMZ:/i.test(text) && !text.includes('\n')) {
      const s = decodePosition(text);
      return s ? { ok: true, state: s } : { ok: false, error: 'invalidPosition' };
    }

    let size = DEFAULT_SIZE;
    let pieRule = false;
    let baseState = null;

    const headerMatch = /\[Amazons([^\]]*)\]/i.exec(text);
    if (headerMatch) {
      const sm = /size\s*=\s*(\d+)/i.exec(headerMatch[1]);
      if (sm && VALID_SIZES.includes(Number(sm[1]))) size = Number(sm[1]);
      const pm = /pie\s*=\s*([01])/i.exec(headerMatch[1]);
      if (pm) pieRule = pm[1] === '1';
    }

    const posMatch = /\[Position\s+(AMZ:[^\]]+)\]/i.exec(text) || /(AMZ:\d+:[01]:[01]:[wb]:\d+:[WBX0-9/]+)/i.exec(text);
    if (posMatch) {
      baseState = decodePosition(posMatch[1]);
      if (!baseState) return { ok: false, error: 'invalidPosition' };
      size = baseState.size;
      pieRule = baseState.pieRule;
    }

    // Strip headers and AMZ tokens to parse moves
    const body = text
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/AMZ:\S+/gi, ' ')
      .replace(/\b\d+\./g, ' ');

    const tokens = body.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      if (baseState) return { ok: true, state: baseState };
      if (headerMatch) return { ok: true, state: createState({ size, pieRule }) };
      return { ok: false, error: 'invalidFormat' };
    }

    // If no explicit header and a token contains 'swap', enable pieRule
    if (!headerMatch && !posMatch && tokens.some(t => t.toLowerCase() === 'swap')) {
      pieRule = true;
    }

    const state = baseState || createState({ size, pieRule });
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (/^(1-0|0-1|\*)$/.test(tok)) break;
      const mv = parseMove(state.size, tok);
      if (!mv) return { ok: false, error: 'invalidMove', token: tok };
      if (!applyMove(state, mv)) return { ok: false, error: 'illegalMove', token: tok };
    }
    return { ok: true, state };
  }

  function validateSetup(board, size, turn) {
    const counts = countPieces(board);
    if (counts.white < 1) return { ok: false, error: 'needWhite' };
    if (counts.black < 1) return { ok: false, error: 'needBlack' };
    if (!hasAnyLegalMove(board, size, turn)) return { ok: false, error: 'noMovesForTurn' };
    return { ok: true };
  }

  return {
    EMPTY, WHITE, BLACK, ARROW, DIRS, DEFAULT_SIZE, VALID_SIZES, INITIAL_QUEENS,
    opponent, normalizeSize, idx, rcOf, rcToCoord, idxToCoord, coordToIdx,
    formatMove, parseMove, createInitialBoard, createState, cloneState,
    canPieSwap, getQueenMoves, getArrowTargets, isClearRay,
    hasAnyLegalMove, computeWinner, isLegalMove, getAllLegalMoves,
    applyMove, undoMove, redoMove, stateAtPly, countPieces,
    encodePosition, decodePosition, isStandardInitial, exportRecord, importText, validateSetup
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AmazonsEngine;
}
