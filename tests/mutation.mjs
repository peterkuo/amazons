import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const cfgCode = readFileSync(new URL('../config.js', import.meta.url), 'utf8');
const engCode = readFileSync(new URL('../engine.js', import.meta.url), 'utf8');
const aiCode = readFileSync(new URL('../ai.js', import.meta.url), 'utf8');
const pvpCode = readFileSync(new URL('../pvp.js', import.meta.url), 'utf8');

function loadIsolated(overrides = {}) {
  const sandbox = { console, Math, Date, Uint8Array, Uint32Array, Int8Array, Int32Array, Set, Map, Array, Object, Number, String, Boolean };
  const combined = [
    overrides.config || cfgCode,
    overrides.engine || engCode,
    overrides.ai || aiCode,
    overrides.pvp || pvpCode,
    '({ C: AmazonsConfig, E: AmazonsEngine, AI: AmazonsAI, PvP: BoardPvP });'
  ].join('\n');
  return runInNewContext(combined, sandbox);
}

function runSuite({ E, AI, PvP }) {
  // 1. Vacated square arrow shot
  const s6 = E.createState({ size: 6 });
  const mVac = E.parseMove(6, 'd1-d2/d1');
  if (!E.isLegalMove(s6, mVac)) throw Error('Vacated square arrow failed');

  // 2. Blocking check (cannot jump over queen or arrow)
  const sBlk = E.decodePosition('AMZ:6:0:0:w:2:2B3/6/2X3/2W3/6/5W');
  if (E.isLegalMove(sBlk, E.parseMove(6, 'c3-c5/b5'))) throw Error('Allowed jumping over arrow');

  // 3. Diagonal movement check
  if (!E.isLegalMove(s6, E.parseMove(6, 'd1-e2/d1'))) throw Error('Diagonal move failed');

  // 4. Zero-step queen move forbidden
  if (E.isLegalMove(s6, { type: 'move', from: 33, to: 33, arrow: 27 })) throw Error('Zero-step allowed');

  // 5. Stalemate winner check
  const sTrap = E.decodePosition('AMZ:6:0:0:w:20:B5/XX4/6/2W3/6/5W');
  E.applyMove(sTrap, E.parseMove(6, 'c3-c6/b6'));
  if (sTrap.winner !== 1) throw Error('Wrong stalemate winner');

  // 6. Pie Rule swap legality check
  const sNoPie = E.createState({ size: 6, pieRule: false });
  E.applyMove(sNoPie, E.parseMove(6, 'd1-d2/d1'));
  if (E.isLegalMove(sNoPie, { type: 'swap' })) throw Error('Pie swap allowed when disabled');
  const sPie = E.createState({ size: 6, pieRule: true });
  if (E.isLegalMove(sPie, { type: 'swap' })) throw Error('Pie swap allowed at ply 0');

  // 7. Undo integrity check (arrow !== from so arrow clearing is verified)
  const before = E.encodePosition(sNoPie);
  const mv = E.parseMove(6, 'c6-c5/d5');
  E.applyMove(sNoPie, mv);
  E.undoMove(sNoPie);
  if (E.encodePosition(sNoPie) !== before) throw Error('Undo failed to restore board');

  // 8. Position encode/decode preserves pieRule
  const sPieEnc = E.decodePosition(E.encodePosition(sPie));
  if (!sPieEnc || sPieEnc.pieRule !== true) throw Error('pieRule lost in encode/decode');

  // 9. AI 1-move trap detection (nodes === 1 proves immediate win shortcut fired & won)
  const sAiTrap = E.decodePosition('AMZ:6:0:0:w:22:B5/X1X3/6/3W2/6/5W');
  const rTrap = AI.chooseMove(sAiTrap, 3);
  E.applyMove(sAiTrap, rTrap.move);
  if (sAiTrap.winner !== 1 || rTrap.nodes !== 1) throw Error('AI missed immediate 1-move trap shortcut');

  // 10. Separated endgame tie-breaker (W===B => turn loses)
  const sepEq = E.decodePosition('AMZ:6:0:0:w:30:W1XXXX/XXXXXX/XXXXXX/XXXXXX/XXXXXX/B1XXXX');
  if (!(AI.evaluate(sepEq.board, 6, 1) < -4000)) throw Error('Separated tie-breaker wrong');

  // 11. opponentLevel winrate adjustment
  if (!(AI.scoreToWinRate(0, 1) > AI.scoreToWinRate(0, 6))) throw Error('opponentLevel ignored');

  // 12. P2P duplicate / stale match rejection
  const g = PvP.createMessageGuard('mA');
  g.validate({ t: 'move', matchId: 'mA', seq: 1, msgId: 'x1', move: { type: 'swap' } });
  if (g.validate({ t: 'move', matchId: 'mA', seq: 1, msgId: 'x1', move: { type: 'swap' } }).ok) throw Error('Duplicate accepted');
  if (g.validate({ t: 'move', matchId: 'mOLD', seq: 2, msgId: 'x2', move: { type: 'swap' } }).ok) throw Error('Stale match accepted');
}

// Verify baseline passes
runSuite(loadIsolated());

const mutants = [
  { id: 'M01', file: 'engine', desc: 'Disallow shooting arrow onto vacated square', find: 'if (i !== ignoreIdx && board[i] !== EMPTY) return false;', replace: 'if (board[i] !== EMPTY) return false;' },
  { id: 'M02', file: 'engine', desc: 'Allow jumping over obstacles in isClearRay', find: 'if (i !== ignoreIdx && board[i] !== EMPTY) return false;', replace: 'if (r === rb && c === cb && i !== ignoreIdx && board[i] !== EMPTY) return false;' },
  { id: 'M03', file: 'engine', desc: 'Disable diagonal rays in isClearRay', find: 'if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return false;', replace: 'if (dr !== 0 && dc !== 0) return false;' },
  { id: 'M04', file: 'engine', desc: 'Allow zero-step move (a === b)', find: 'if (a === b) return false;', replace: 'if (a === b) return true;' },
  { id: 'M05', file: 'engine', desc: 'Wrong stalemate winner (turn instead of opponent)', find: 'return opponent(state.turn);', replace: 'return state.turn;' },
  { id: 'M06', file: 'engine', desc: 'Ignore pieRule flag in canPieSwap', find: 'return state.winner === 0 && state.pieRule && state.ply === 1 && !state.pieSwapped && state.turn === BLACK;', replace: 'return state.winner === 0 && state.ply === 1 && !state.pieSwapped && state.turn === BLACK;' },
  { id: 'M07', file: 'engine', desc: 'Undo forgets to clear arrow', find: 'state.board[entry.arrow] = EMPTY;', replace: '// mutated: arrow kept' },
  { id: 'M08', file: 'engine', desc: 'encodePosition drops pieRule flag', find: '${pieRule ? 1 : 0}', replace: '0' },
  { id: 'M09', file: 'ai', desc: 'Disable findImmediateWin in searchBest', find: 'if (levelId >= 2 || det) {', replace: 'if (false) {' },
  { id: 'M10', file: 'ai', desc: 'Flip separated endgame tie-breaker', find: 'if (diff > 0) return 5000 + diff * 120;', replace: 'if (diff >= 0) return 5000 + diff * 120;' },
  { id: 'M11', file: 'ai', desc: 'Ignore opponentLevel in scoreToWinRate', find: 'if (lv === 6) return Math.round(objProb * 1000) / 10;', replace: 'return Math.round(objProb * 1000) / 10;' },
  { id: 'M12', file: 'pvp', desc: 'Disable stale match rejection in createMessageGuard', find: 'if (msg.matchId && activeMatchId && msg.matchId !== activeMatchId) {', replace: 'if (false) {' }
];

let killed = 0;
for (const m of mutants) {
  const src = m.file === 'engine' ? engCode : m.file === 'ai' ? aiCode : pvpCode;
  if (!src.includes(m.find)) {
    console.error('MUTANT TARGET NOT FOUND:', m.id);
    process.exit(1);
  }
  const mutated = src.replace(m.find, m.replace);
  let wasKilled = false;
  try {
    runSuite(loadIsolated({ [m.file]: mutated }));
  } catch {
    wasKilled = true;
  }
  console.log(`${m.id} [${wasKilled ? 'KILLED' : 'SURVIVED'}] ${m.desc}`);
  if (wasKilled) killed++;
}

console.log(`\nMutation Score: ${killed}/${mutants.length} (${Math.round((killed / mutants.length) * 100)}%)`);
if (killed !== mutants.length) process.exit(1);
