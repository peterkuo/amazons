'use strict';

const AmazonsConfig = (() => {
  const EMPTY = 0;
  const WHITE = 1;
  const BLACK = 2;
  const ARROW = 3;

  const DEFAULT_SIZE = 10;
  const VALID_SIZES = [6, 8, 10];

  // Standard symmetric initial queen placements [row, col] (row 0 = top rank N, row N-1 = bottom rank 1)
  const INITIAL_QUEENS = {
    10: {
      1: [[6, 0], [9, 3], [9, 6], [6, 9]], // a4, d1, g1, j4
      2: [[3, 0], [0, 3], [0, 6], [3, 9]]  // a7, d10, g10, j7
    },
    8: {
      1: [[5, 0], [7, 2], [7, 5], [5, 7]], // a3, c1, f1, h3
      2: [[2, 0], [0, 2], [0, 5], [2, 7]]  // a6, c8, f8, h6
    },
    6: {
      1: [[3, 0], [5, 3]], // a3, d1
      2: [[2, 5], [0, 2]]  // f4, c6
    }
  };

  // L1-L6 AI profiles (calibrated by tools/calibrate-levels.mjs)
  const LEVELS = {
    1: { id: 1, key: 'lv1', depth: 1, maxNodes: 40,    beamQ: 4,  beamA: 3,  noise: 90, temp: 55,  det: false, evalMode: 'simple', timeMs: 120 },
    2: { id: 2, key: 'lv2', depth: 1, maxNodes: 180,   beamQ: 8,  beamA: 5,  noise: 24, temp: 12,  det: false, evalMode: 'simple', timeMs: 180 },
    3: { id: 3, key: 'lv3', depth: 1, maxNodes: 500,   beamQ: 12, beamA: 7,  noise: 7,  temp: 4.0, det: false, evalMode: 'full',   timeMs: 260 },
    4: { id: 4, key: 'lv4', depth: 2, maxNodes: 650,   beamQ: 8,  beamA: 4,  noise: 0,  temp: 0,   det: true,  evalMode: 'mid',    timeMs: 320 },
    5: { id: 5, key: 'lv5', depth: 2, maxNodes: 3200,  beamQ: 15, beamA: 8,  noise: 0,  temp: 0,   det: true,  evalMode: 'full',   timeMs: 360 },
    6: { id: 6, key: 'lv6', depth: 4, maxNodes: 11500, beamQ: 18, beamA: 10, noise: 0,  temp: 0,   det: true,  evalMode: 'full',   timeMs: 850 }
  };

  // Expected winrate adjustment by opponent AI level (Lv.6 = objective 0 offset)
  const OPP_MODEL = {
    1: { eloBonus: 420, blunderFloor: -90 },
    2: { eloBonus: 290, blunderFloor: -85 },
    3: { eloBonus: 180, blunderFloor: -80 },
    4: { eloBonus: 100, blunderFloor: -75 },
    5: { eloBonus: 45,  blunderFloor: -70 },
    6: { eloBonus: 0,   blunderFloor: -60 }
  };

  const STORAGE_KEY = 'amazons_state_v1';
  const PREFS_KEY = 'amazons_prefs_v1';

  return {
    EMPTY, WHITE, BLACK, ARROW,
    DEFAULT_SIZE, VALID_SIZES, INITIAL_QUEENS,
    LEVELS, OPP_MODEL, STORAGE_KEY, PREFS_KEY
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AmazonsConfig;
}
