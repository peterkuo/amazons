# Amazons 專案規則

本專案沿用上層共用規範 `../webapp-kit/AGENTS.md` 與 `../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md`（備援快照見 `docs/WEBAPP-RULES.md`）。

## 專案定位與確認規格

- **產品名稱**：`amazons`（繁中「亞馬遜棋」、英文「Game of the Amazons」，MIT License）。
- **裝置定位**：一般全裝置，手機直向優先（`390×844` 0px 溢出），兼顧電腦寬螢幕（`1280×800` 雙欄）。
- **規則與變體**：
  - 預設標準 **10×10（4v4）**，支援 **8×8（4v4）** 與 **6×6（2v2）** 切換，並支援選用 **首手交換平衡（Pie Rule）**。
  - 每回合兩段操作：沿八向直線移動一隻皇后，再從新位置沿八向直線射出一支箭永久封鎖該格（可射回剛離開的原位）；不能跨過皇后或箭；無合法步即負，絕無和局。
- **AI 引擎**：純 JS 單一輕量極致版（雙向 Queen/King 領地勢能 $t_1, t_2, c_1, c_2$ ＋ 分離領地精確算步 ＋ 兩階段候選步剪枝 ＋ PVS Alpha-Beta ＋ Zobrist TT），L1–L6 通過 `tools/calibrate-levels.mjs` 校準。
- **憲法對齊**：完整實作名局打譜／題庫、擺殘局、存／讀棋譜（含貼上匯入）、二人電腦輔助（禁用「讓子」）、`opponentLevel` 勝率調整、可捲動互動棋譜、悔棋／前進／獨立分享鍵、線上 P2P 4 碼開房＋最多 8 人觀戰。

## 常用指令

```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/amazons.test.mjs
node tests/mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs --lan <LAN_IP> 4220
```
