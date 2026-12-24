'use strict';

// Curated classic openings, Pie Rule studies, and tactical trapping puzzles for Game of the Amazons.
// All move sequences and positions are validated by tests/amazons.test.mjs.
const AmazonsClassics = (() => {
  const ITEMS = [
    {
      id: 'std-center-control',
      category: 'opening',
      size: 10,
      pieRule: false,
      title: {
        'zh-TW': '標準 10×10｜中央爭奪定式',
        'zh-CN': '标准 10×10｜中央争夺定式',
        en: '10×10 Standard | Center Control Opening'
      },
      summary: {
        'zh-TW': '白方搶佔中腹 d6 並以箭封鎖黑方側翼通道，展開經典領地分割。',
        'zh-CN': '白方抢占中腹 d6 并以箭封锁黑方侧翼通道，展开经典领地分割。',
        en: 'White seizes the center on d6 and seals Black’s flank corridor to begin territorial partitioning.'
      },
      moves: ['d1-d6/g6', 'g10-g7/e5', 'g1-e3/e4', 'd10-e9/d8', 'a4-c4/f7', 'j7-h5/f5'],
      notes: {
        0: { 'zh-TW': '白方第一步 d1-d6/g6：皇后進駐中腹，同時用箭切斷 g7 與右翼聯繫。', en: 'White 1. d1-d6/g6 claims the central rank while cutting the right flank.' },
        1: { 'zh-TW': '黑方 g10-g7/e5 回擊中心，雙方開始在中腹築牆。', en: 'Black replies g10-g7/e5 to contest the central diagonal.' },
        2: { 'zh-TW': '白方 g1-e3/e4 加固中路箭牆，準備向左上展開。', en: 'White reinforces the central wall with g1-e3/e4.' }
      }
    },
    {
      id: 'std-wing-split',
      category: 'opening',
      size: 10,
      pieRule: false,
      title: {
        'zh-TW': '標準 10×10｜雙翼築牆分割',
        'zh-CN': '标准 10×10｜双翼筑墙分割',
        en: '10×10 Standard | Twin-Flank Partition'
      },
      summary: {
        'zh-TW': '雙方沿第四與第七橫線對射箭矢，快速形成上下半區對峙。',
        'zh-CN': '双方沿第四与第七横线对射箭矢，快速形成上下半区对峙。',
        en: 'Both sides shoot along central ranks to partition the board into north and south territories.'
      },
      moves: ['g1-g5/d5', 'd10-d6/g6', 'j4-h6/h5', 'a7-c5/c6', 'd1-f3/f4', 'g10-e8/e7'],
      notes: {
        0: { 'zh-TW': '白方 g1-g5/d5 直插中路並橫射 d5，先手築牆。', en: 'White shoots across the 5th rank to build an early barrier.' },
        1: { 'zh-TW': '黑方對稱回應 d10-d6/g6，防止白方獨吞中腹。', en: 'Black mirrors with d10-d6/g6 to keep the center balanced.' }
      }
    },
    {
      id: 'pie-swap-demo',
      category: 'pie',
      size: 10,
      pieRule: true,
      title: {
        'zh-TW': '首手交換（Pie Rule）｜強手互換實戰',
        'zh-CN': '首手交换（Pie Rule）｜强手互换实战',
        en: 'Pie Rule | Strong First Move Swap'
      },
      summary: {
        'zh-TW': '白方走出強力中腹開局後，黑方行使首手交換接管優勢局面。',
        'zh-CN': '白方走出强力中腹开局后，黑方行使首手交换接管优势局面。',
        en: 'After an aggressive central opening, Black invokes Pie Rule swap to take over the position.'
      },
      moves: ['d1-e2/e6', 'swap', 'd10-d7/f7', 'e2-g4/g7', 'a7-c5/c7'],
      notes: {
        0: { 'zh-TW': '白方搶占關鍵格 e6，若無交換規則先手優勢明顯。', en: 'White claims a strong central arrow at e6.' },
        1: { 'zh-TW': '黑方選擇 swap（首手交換），雙色皇后互換，原白方改以新白方身分續行！', en: 'Black invokes Pie Rule swap! Queen colors reverse and play continues.' }
      }
    },
    {
      id: 'mini-6x6-opening',
      category: 'opening',
      size: 6,
      pieRule: false,
      title: {
        'zh-TW': '6×6 快速盤｜中線封門定式',
        'zh-CN': '6×6 快速盘｜中线封门定式',
        en: '6×6 Blitz | Central Gate Opening'
      },
      summary: {
        'zh-TW': '6×6 盤面步步緊逼，第一步即決定領地主導權。',
        'zh-CN': '6×6 盘面步步紧逼，第一步即决定领地主导权。',
        en: 'On the 6×6 blitz board, the very first arrow immediately shapes the territorial battle.'
      },
      moves: ['d1-d4/c4', 'c6-c5/d5', 'a3-b3/b4', 'f4-e4/e3'],
      notes: {
        0: { 'zh-TW': '白方 d1-d4/c4 切開盤面中心。', en: 'White slices the center immediately with d1-d4/c4.' }
      }
    },
    {
      id: 'puzzle-6x6-trap1',
      category: 'puzzle',
      size: 6,
      pieRule: false,
      position: 'AMZ:6:0:0:w:20:B5/XX4/6/2W3/6/5W',
      title: {
        'zh-TW': '殘局殺題 1｜一步封死黑皇后（6×6）',
        'zh-CN': '残局杀题 1｜一步封死黑皇后（6×6）',
        en: 'Endgame Puzzle 1 | 1-Move Trap (6×6)'
      },
      summary: {
        'zh-TW': '黑皇后在 a6 僅剩最後一個出口 b6，白方如何一步鎖死獲勝？',
        'zh-CN': '黑皇后在 a6 仅剩最后一个出口 b6，白方如何一步锁死获胜？',
        en: 'Black’s lone queen on a6 has only b6 left open. Find the 1-move winning seal!'
      },
      moves: ['c3-c6/b6'],
      notes: {
        0: { 'zh-TW': '白皇后移至 c6 並射箭封死 b6（或直接移到 b6 再射箭），黑方無路可走即負！', en: 'Moving c3-c6 and shooting b6 seals Black’s last exit for an immediate win.' }
      }
    },
    {
      id: 'puzzle-6x6-double-seal',
      category: 'puzzle',
      size: 6,
      pieRule: false,
      position: 'AMZ:6:0:0:w:22:B5/X1X3/6/3W2/6/5W',
      title: {
        'zh-TW': '殘局殺題 2｜雙格同封必勝（6×6）',
        'zh-CN': '残局杀题 2｜双格同封必胜（6×6）',
        en: 'Endgame Puzzle 2 | Double-Exit Seal (6×6)'
      },
      summary: {
        'zh-TW': '黑皇后在 a6 有 b6 與 b5 兩個出口，利用「移動佔一格＋射箭封一格」一次全封！',
        'zh-CN': '黑皇后在 a6 有 b6 与 b5 两个出口，利用「移动占一格＋射箭封一格」一次全封！',
        en: 'Black has two exits (b6 and b5). Use queen placement + arrow shot to seal both in one turn!'
      },
      moves: ['d3-b5/b6'],
      notes: {
        0: { 'zh-TW': '白皇后直接佔領 b5，再射箭封死 b6，雙出口一步清空！', en: 'White occupies b5 with the queen and shoots b6 to trap Black completely.' }
      }
    },
    {
      id: 'puzzle-8x8-corridor',
      category: 'puzzle',
      size: 8,
      pieRule: false,
      position: 'AMZ:8:0:0:w:30:B1X5/X1X5/XX6/8/4W3/8/8/7W',
      title: {
        'zh-TW': '中殘局戰術｜8×8 關門打狗',
        'zh-CN': '中残局战术｜8×8 关门打狗',
        en: '8×8 Tactic | Slamming the Gate'
      },
      summary: {
        'zh-TW': '黑方皇后被困在左上角落，找出精準的封門落點與箭矢徹底奪取大領地。',
        'zh-CN': '黑方皇后被困在左上角落，找出精准的封门落点与箭矢彻底夺取大领地。',
        en: 'Black’s queen is nearly boxed in the top-left. Slam the gate to claim the entire board.'
      },
      moves: ['e4-b7/b8'],
      notes: {
        0: { 'zh-TW': 'e4-b7/b8 一步堵死黑皇后最後兩個呼吸點，直接獲勝！', en: 'e4-b7/b8 plugs the last two squares simultaneously.' }
      }
    }
  ];

  function getTitle(item, lang) {
    return item.title[lang] || (lang && lang.startsWith('zh') ? item.title['zh-TW'] : item.title.en);
  }

  function getSummary(item, lang) {
    return item.summary[lang] || (lang && lang.startsWith('zh') ? item.summary['zh-TW'] : item.summary.en);
  }

  function getNote(item, ply, lang) {
    if (!item.notes || !item.notes[ply]) return '';
    const n = item.notes[ply];
    return n[lang] || (lang && lang.startsWith('zh') ? n['zh-TW'] : n.en) || '';
  }

  return { ITEMS, getTitle, getSummary, getNote };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AmazonsClassics;
}
