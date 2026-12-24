import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const C = require('../config.js');
const E = require('../engine.js');
const AI = require('../ai.js');

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateOpenings(size, count, seed) {
  const rng = makeRng(seed);
  const openings = [];
  const seen = new Set();
  while (openings.length < count) {
    const s = E.createState({ size, pieRule: false });
    let ok = true;
    for (let ply = 0; ply < 2; ply++) {
      const qs = [];
      for (let i = 0; i < size * size; i++) if (s.board[i] === s.turn) qs.push(i);
      const from = qs[Math.floor(rng() * qs.length)];
      const dests = E.getQueenMoves(s.board, size, from);
      if (!dests.length) { ok = false; break; }
      const to = dests[Math.floor(rng() * dests.length)];
      const arrows = E.getArrowTargets(s.board, size, from, to);
      const arrow = arrows[Math.floor(rng() * arrows.length)];
      E.applyMove(s, { type: 'move', from, to, arrow });
    }
    if (!ok || s.winner !== 0) continue;
    const code = E.encodePosition(s);
    if (!seen.has(code)) {
      seen.add(code);
      openings.push(code);
    }
  }
  return openings;
}

function playMatch(openingCode, whiteLv, blackLv, seed) {
  const s = E.decodePosition(openingCode);
  const rng = makeRng(seed);
  let ply = 0;
  while (s.winner === 0 && ply < 60) {
    const lv = s.turn === C.WHITE ? whiteLv : blackLv;
    const res = AI.chooseMove(s, lv, { rng });
    if (!res.move || !E.applyMove(s, res.move)) break;
    ply++;
  }
  return s.winner;
}

function p95(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
}

console.log('=== Amazons L1-L6 Calibration ===\n');
let allPass = true;

// 1. Adjacent level monotonicity (14 openings x 2 sides = 28 games per pair on 6x6)
const openings6 = generateOpenings(6, 14, 202601);
console.log('1) Adjacent Level Win Rates (Target: 65% - 92%):');
for (let hi = 2; hi <= 6; hi++) {
  const lo = hi - 1;
  let hiWins = 0;
  const total = openings6.length * 2;
  for (let i = 0; i < openings6.length; i++) {
    const w1 = playMatch(openings6[i], hi, lo, 1000 * hi + i * 2);
    if (w1 === C.WHITE) hiWins++;
    const w2 = playMatch(openings6[i], lo, hi, 1000 * hi + i * 2 + 1);
    if (w2 === C.BLACK) hiWins++;
  }
  const pct = (hiWins / total) * 100;
  const ok = pct >= 65 && pct <= 92;
  if (!ok) allPass = false;
  console.log(`  L${hi} vs L${lo}: ${hiWins}/${total} (${pct.toFixed(1)}%) ${ok ? 'PASS' : 'FAIL'}`);
}

// 2. Tactical 1-move trap floor (L3-L6 must have 0% missed win)
console.log('\n2) Tactical 1-Move Trap Detection (L3-L6 Target: 0% miss):');
const trapTests = [
  'AMZ:6:0:0:w:20:B5/XX4/6/2W3/6/5W',
  'AMZ:6:0:0:w:22:B5/X1X3/6/3W2/6/5W',
  'AMZ:8:0:0:w:30:B1X5/X1X5/XX6/8/4W3/8/8/7W',
  'AMZ:10:0:0:w:40:B1X7/XX8/10/10/10/10/5W4/10/10/9W'
];
for (let lv = 3; lv <= 6; lv++) {
  let missed = 0;
  for (const pos of trapTests) {
    const s = E.decodePosition(pos);
    const res = AI.chooseMove(s, lv);
    if (!res.move || !E.applyMove(s, res.move) || s.winner !== C.WHITE) missed++;
  }
  const ok = missed === 0;
  if (!ok) allPass = false;
  console.log(`  L${lv}: missed ${missed}/${trapTests.length} ${ok ? 'PASS' : 'FAIL'}`);
}

// 3. Determinism check (L4-L6: 5 repeats on 3 positions = 100% identical)
console.log('\n3) Determinism Check (L4-L6 Target: 100% identical across 5 repeats):');
const detPositions = [
  E.encodePosition(E.createState({ size: 10 })),
  E.encodePosition(E.createState({ size: 8 })),
  openings6[0]
];
for (let lv = 4; lv <= 6; lv++) {
  let consistent = true;
  for (const pos of detPositions) {
    const s = E.decodePosition(pos);
    const first = E.formatMove(s.size, AI.chooseMove(s, lv).move);
    for (let r = 0; r < 4; r++) {
      const next = E.formatMove(s.size, AI.chooseMove(s, lv).move);
      if (next !== first) consistent = false;
    }
  }
  if (!consistent) allPass = false;
  console.log(`  L${lv}: ${consistent ? '100% PASS' : 'FAIL'}`);
}

// 4. Latency P95 on 10x10 standard board (L1-L5 <= 400ms, L6 <= 1000ms)
console.log('\n4) 10x10 Latency P95 (Target: L1-L5 <= 400ms, L6 <= 1000ms):');
const openings10 = generateOpenings(10, 6, 9999);
for (let lv = 1; lv <= 6; lv++) {
  const times = [];
  for (const pos of openings10) {
    const s = E.decodePosition(pos);
    const t0 = performance.now();
    AI.chooseMove(s, lv);
    times.push(performance.now() - t0);
  }
  const p = p95(times);
  const limit = lv === 6 ? 1000 : 400;
  const ok = p <= limit;
  if (!ok) allPass = false;
  console.log(`  L${lv}: P95 = ${p.toFixed(1)}ms (limit ${limit}ms) ${ok ? 'PASS' : 'FAIL'}`);
}

console.log('\nOverall Calibration:', allPass ? 'ALL PASS' : 'NEEDS TUNING');
if (!allPass) process.exit(1);
