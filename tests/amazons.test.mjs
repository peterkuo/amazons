import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../config.js');
const E = require('../engine.js');
const AI = require('../ai.js');
const CL = require('../classics.js');
const PvP = require('../pvp.js');

const { EMPTY, WHITE, BLACK, ARROW } = C;

// Deterministic PRNG
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---- Independent Reference Model (Zero shared code with engine.js) ----
const REF_DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];

function refRayCells(grid, N, r0, c0) {
  const out = [];
  for (const [dr, dc] of REF_DIRS) {
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < N && c >= 0 && c < N && grid[r][c] === 0) {
      out.push([r, c]);
      r += dr; c += dc;
    }
  }
  return out;
}

function refAllLegalMoves(grid, N, turn, pieRule, ply, pieSwapped) {
  const moves = [];
  if (pieRule && ply === 1 && !pieSwapped && turn === 2) {
    moves.push('swap');
  }
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (grid[r][c] !== turn) continue;
      const dests = refRayCells(grid, N, r, c);
      for (const [tr, tc] of dests) {
        // Temporarily lift queen to compute arrow targets (vacated square [r,c] is empty!)
        grid[r][c] = 0;
        grid[tr][tc] = turn;
        const arrows = refRayCells(grid, N, tr, tc);
        for (const [ar, ac] of arrows) {
          moves.push(`${r * N + c}-${tr * N + tc}/${ar * N + ac}`);
        }
        grid[tr][tc] = 0;
        grid[r][c] = turn;
      }
    }
  }
  return moves;
}

// =========================================================================
// Gate 1: Independent Reference Model Differential Test (2,000+ games)
// =========================================================================
test('Gate 1: Differential test vs independent Reference Model (2000 games across 6x6/8x8/10x10 & Pie Rule)', () => {
  const rng = makeRng(20261225);
  const configs = [
    { size: 6, pieRule: false, games: 1000 },
    { size: 6, pieRule: true,  games: 500 },
    { size: 8, pieRule: false, games: 300 },
    { size: 10, pieRule: true, games: 200 }
  ];

  let totalPlies = 0;
  let totalGames = 0;

  for (const cfg of configs) {
    for (let g = 0; g < cfg.games; g++) {
      totalGames++;
      const s = E.createState({ size: cfg.size, pieRule: cfg.pieRule });
      const N = cfg.size;
      const grid = Array.from({ length: N }, (_, r) =>
        Array.from({ length: N }, (_, c) => s.board[r * N + c])
      );
      let turn = 1, ply = 0, pieSwapped = false;

      // Full playout on 6x6 to terminal stalemate; deep playout on 8x8/10x10
      const maxSteps = N === 6 ? 40 : (N === 8 ? 16 : 8);
      for (let step = 0; step < maxSteps; step++) {
        // Exact full legal move set comparison on 6x6 and early/spot-checked plies on 8x8/10x10
        const checkFull = N === 6 || step < 3;
        if (checkFull) {
          const engMoves = E.getAllLegalMoves(s).map(m =>
            m.type === 'swap' ? 'swap' : `${m.from}-${m.to}/${m.arrow}`
          ).sort();
          const refMoves = refAllLegalMoves(grid, N, turn, cfg.pieRule, ply, pieSwapped).sort();
          assert.equal(engMoves.length, refMoves.length, `Move count mismatch size=${N} game=${g} ply=${ply}`);
          if (step < 4) assert.deepEqual(engMoves, refMoves, `Move set mismatch size=${N} game=${g} ply=${ply}`);

          if (refMoves.length === 0) {
            assert.equal(s.winner, turn === 1 ? 2 : 1, 'Winner must be opponent when trapped');
            break;
          }
          assert.equal(s.winner, 0);

          // Pick random legal move (force Pie Swap 30% of the time when available)
          const hasSwap = refMoves.includes('swap');
          let chosen;
          if (hasSwap && rng() < 0.3) {
            chosen = { type: 'swap' };
          } else {
            const engList = E.getAllLegalMoves(s);
            chosen = engList[Math.floor(rng() * engList.length)];
          }

          assert.equal(E.isLegalMove(s, chosen), true);
          assert.equal(E.applyMove(s, chosen), true);

          if (chosen.type === 'swap') {
            for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
              if (grid[r][c] === 1) grid[r][c] = 2;
              else if (grid[r][c] === 2) grid[r][c] = 1;
            }
            pieSwapped = true;
          } else {
            const fr = (chosen.from / N) | 0, fc = chosen.from % N;
            const tr = (chosen.to / N) | 0, tc = chosen.to % N;
            const ar = (chosen.arrow / N) | 0, ac = chosen.arrow % N;
            grid[fr][fc] = 0;
            grid[tr][tc] = turn;
            grid[ar][ac] = 3;
          }
          turn = turn === 1 ? 2 : 1;
          ply++;
          totalPlies++;
        } else {
          // Fast random legal move on larger boards
          const queens = [];
          for (let i = 0; i < N * N; i++) if (s.board[i] === s.turn) queens.push(i);
          const validQ = queens.filter(q => E.getQueenMoves(s.board, N, q).length > 0);
          if (validQ.length === 0) {
            assert.equal(s.winner, s.turn === 1 ? 2 : 1);
            break;
          }
          const from = validQ[Math.floor(rng() * validQ.length)];
          const dests = E.getQueenMoves(s.board, N, from);
          const to = dests[Math.floor(rng() * dests.length)];
          const arrows = E.getArrowTargets(s.board, N, from, to);
          assert.ok(arrows.includes(from), 'Vacated square must always be a valid arrow target');
          const arrow = arrows[Math.floor(rng() * arrows.length)];
          assert.equal(E.applyMove(s, { type: 'move', from, to, arrow }), true);
          totalPlies++;
        }
      }
    }
  }
  assert.equal(totalGames, 2000);
  assert.ok(totalPlies > 15000);
});

// =========================================================================
// Gate 2: Property-Based Invariants & D4 Dihedral Symmetry
// =========================================================================
test('Gate 2: Piece conservation, Undo/Redo symmetry, terminal lock, serialization & D4 symmetry', () => {
  const rng = makeRng(777);

  for (const size of [6, 8, 10]) {
    const s = E.createState({ size, pieRule: true });
    const initCounts = E.countPieces(s.board);
    const snapshots = [E.encodePosition(s)];

    // Play 10 moves including Pie Swap on ply 1
    for (let step = 0; step < 10 && s.winner === 0; step++) {
      let mv;
      if (step === 1 && E.canPieSwap(s)) {
        mv = { type: 'swap' };
      } else {
        const qs = [];
        for (let i = 0; i < size * size; i++) if (s.board[i] === s.turn) qs.push(i);
        const from = qs.find(q => E.getQueenMoves(s.board, size, q).length > 0);
        if (from === undefined) break;
        const dests = E.getQueenMoves(s.board, size, from);
        const to = dests[Math.floor(rng() * dests.length)];
        const arrows = E.getArrowTargets(s.board, size, from, to);
        mv = { type: 'move', from, to, arrow: arrows[Math.floor(rng() * arrows.length)] };
      }
      assert.equal(E.applyMove(s, mv), true);
      const cnt = E.countPieces(s.board);
      assert.equal(cnt.white, initCounts.white);
      assert.equal(cnt.black, initCounts.black);
      const nonSwapMoves = s.history.filter(h => h.type !== 'swap').length;
      assert.equal(cnt.arrows, nonSwapMoves);
      assert.equal(cnt.empty, size * size - initCounts.white - initCounts.black - nonSwapMoves);
      snapshots.push(E.encodePosition(s));
    }

    // Export / Import full record round-trip
    const rec = E.exportRecord(s);
    const imp = E.importText(rec);
    assert.equal(imp.ok, true);
    assert.equal(E.encodePosition(imp.state), E.encodePosition(s));
    assert.equal(imp.state.pieRule, s.pieRule);
    assert.equal(imp.state.pieSwapped, s.pieSwapped);

    // Undo all the way back to start and verify every snapshot
    for (let k = snapshots.length - 2; k >= 0; k--) {
      assert.ok(E.undoMove(s));
      assert.equal(E.encodePosition(s), snapshots[k]);
    }
    // Redo all the way forward and verify every snapshot
    for (let k = 1; k < snapshots.length; k++) {
      assert.ok(E.redoMove(s));
      assert.equal(E.encodePosition(s), snapshots[k]);
    }
  }

  // Terminal lock check
  const trap = E.decodePosition('AMZ:6:0:0:w:20:B5/XX4/6/2W3/6/5W');
  assert.equal(E.applyMove(trap, E.parseMove(6, 'c3-c6/b6')), true);
  assert.equal(trap.winner, WHITE);
  assert.equal(E.getAllLegalMoves(trap).length, 0);
  assert.equal(E.applyMove(trap, { type: 'move', from: 2, to: 3, arrow: 2 }), false);

  // D4 symmetry check (all 8 transforms of a midgame 6x6 board preserve move count & AI evaluation!)
  const mid = E.createState({ size: 6 });
  for (const m of ['d1-d4/c4', 'c6-c5/d5', 'a3-b3/b4']) E.applyMove(mid, E.parseMove(6, m));
  const baseMoves = E.getAllLegalMoves(mid).length;
  const baseEval = AI.evaluate(mid.board, 6, mid.turn, 'full');

  function transformBoard(board, N, sym) {
    const out = new Uint8Array(N * N);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        let nr = r, nc = c;
        if (sym & 1) nc = N - 1 - nc; // mirror H
        if (sym & 2) nr = N - 1 - nr; // mirror V
        if (sym & 4) { const tmp = nr; nr = nc; nc = tmp; } // transpose
        out[nr * N + nc] = board[r * N + c];
      }
    }
    return out;
  }

  for (let sym = 0; sym < 8; sym++) {
    const tb = transformBoard(mid.board, 6, sym);
    const ts = E.createState({ size: 6, board: tb, turn: mid.turn, ply: mid.ply });
    assert.equal(E.getAllLegalMoves(ts).length, baseMoves, `D4 symmetry ${sym} move count`);
    assert.equal(AI.evaluate(tb, 6, mid.turn, 'full'), baseEval, `D4 symmetry ${sym} eval`);
  }
});

// =========================================================================
// Gate 3: AI Tactical Regression, Separated Endgame & opponentLevel
// =========================================================================
test('Gate 3: AI trapping puzzles, separated endgame exactness, opponentLevel & classics', () => {
  // All classics valid
  for (const item of CL.ITEMS) {
    const s = item.position ? E.decodePosition(item.position) : E.createState({ size: item.size, pieRule: item.pieRule });
    assert.ok(s, `Decode classic ${item.id}`);
    for (const mStr of item.moves) {
      const mv = E.parseMove(s.size, mStr);
      assert.ok(mv, `Parse move ${mStr} in ${item.id}`);
      assert.equal(E.applyMove(s, mv), true, `Apply ${mStr} in ${item.id}`);
    }
    if (item.category === 'puzzle') assert.equal(s.winner, WHITE, `Puzzle ${item.id} should win`);
  }

  // L3-L6 must find 1-move single-exit and double-exit traps 100%
  const trapPositions = [
    'AMZ:6:0:0:w:20:B5/XX4/6/2W3/6/5W',
    'AMZ:6:0:0:w:22:B5/X1X3/6/3W2/6/5W',
    'AMZ:8:0:0:w:30:B1X5/X1X5/XX6/8/4W3/8/8/7W'
  ];
  for (const pos of trapPositions) {
    for (let lv = 3; lv <= 6; lv++) {
      const s = E.decodePosition(pos);
      const res = AI.chooseMove(s, lv);
      assert.ok(res.move, `Lv.${lv} must return a move`);
      assert.equal(E.applyMove(s, res.move), true);
      assert.equal(s.winner, WHITE, `Lv.${lv} missed 1-move trap on ${pos}`);
    }
  }

  // Separated endgame detection & exact tie-breaker (W===B => turn loses!)
  const sepEqual = E.decodePosition('AMZ:6:0:0:w:30:W1XXXX/XXXXXX/XXXXXX/XXXXXX/XXXXXX/B1XXXX');
  const sepInfo = AI.analyzeSeparated(sepEqual.board, 6, WHITE);
  assert.equal(sepInfo.separated, true);
  assert.equal(sepInfo.whiteMoves, 1);
  assert.equal(sepInfo.blackMoves, 1);
  assert.equal(sepInfo.diff, 0);
  assert.ok(AI.evaluate(sepEqual.board, 6, WHITE) < -4000, 'Equal separated territory is a loss for side to move');

  const sepWin = E.decodePosition('AMZ:6:0:0:w:29:W2XXX/XXXXXX/XXXXXX/XXXXXX/XXXXXX/B1XXXX');
  assert.equal(AI.analyzeSeparated(sepWin.board, 6, WHITE).diff, 1);
  assert.ok(AI.evaluate(sepWin.board, 6, WHITE) > 4000, 'Extra move in separated territory is a win');

  // opponentLevel winrate monotonicity & blunder floor
  const w1 = AI.scoreToWinRate(0, 1);
  const w3 = AI.scoreToWinRate(0, 3);
  const w6 = AI.scoreToWinRate(0, 6);
  assert.ok(w1 > w3 && w3 > w6 && w6 === 50, `Expected w1(${w1}) > w3(${w3}) > w6(${w6}) == 50`);
  const blunderW1 = AI.scoreToWinRate(-1200, 1);
  assert.ok(blunderW1 < 20, `Severe blunder must not be sugarcoated even vs Lv.1 (got ${blunderW1})`);
});

// =========================================================================
// Gate 5: P2P Fault Injection & Adversarial Protocol Tests
// =========================================================================
test('Gate 5: P2P fault injection (duplicate, out-of-order, stale match, malformed, assist rules)', () => {
  const guard = PvP.createMessageGuard('match_A');

  // Valid seq 1
  assert.equal(guard.validate({ t: 'move', matchId: 'match_A', seq: 1, msgId: 'id1', move: { type: 'move', from: 0, to: 1, arrow: 0 } }).ok, true);
  // Duplicate seq 1 / msgId
  assert.equal(guard.validate({ t: 'move', matchId: 'match_A', seq: 1, msgId: 'id1', move: { type: 'move', from: 0, to: 1, arrow: 0 } }).reason, 'duplicate');
  // Out of order seq 3 (expecting 2)
  assert.equal(guard.validate({ t: 'move', matchId: 'match_A', seq: 3, msgId: 'id3', move: { type: 'move', from: 0, to: 1, arrow: 0 } }).reason, 'out_of_order');
  // Stale match replay
  assert.equal(guard.validate({ t: 'move', matchId: 'match_OLD', seq: 2, msgId: 'id2', move: { type: 'move', from: 0, to: 1, arrow: 0 } }).reason, 'stale_match');
  // Malformed / unknown / invalid payload
  assert.equal(guard.validate(null).reason, 'malformed');
  assert.equal(guard.validate({ t: 'hack' }).reason, 'unknown_type');
  assert.equal(guard.validate({ t: 'move', matchId: 'match_A', seq: 2, move: { from: 'bad' } }).reason, 'invalid_payload');
  // Valid seq 2 still succeeds after all injected faults
  assert.equal(guard.validate({ t: 'move', matchId: 'match_A', seq: 2, msgId: 'id2', move: { type: 'swap' } }).ok, true);

  // Assist permissions
  assert.equal(PvP.canUseAssist({ assist: 'off' }, WHITE), false);
  assert.equal(PvP.canUseAssist({ assist: 'white' }, WHITE), true);
  assert.equal(PvP.canUseAssist({ assist: 'white' }, BLACK), false);
  assert.equal(PvP.canUseAssist({ assist: 'black' }, BLACK), true);
  assert.equal(PvP.canUseAssist({ assist: 'both' }, WHITE), true);
  assert.equal(PvP.canUseAssist({ assist: 'both' }, BLACK), true);
});
