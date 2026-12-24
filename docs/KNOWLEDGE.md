# 亞馬遜棋（amazons）專案知識庫

> 最後更新：2026-12-25
> 跨棋種共通原則見 `../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md`，本檔僅記錄 `amazons` 專屬規則、演算法與排錯經驗。

## 🏛️ 第一層：專案核心底線
1. **盤面與變體全鏈路同步**：支援 10×10（4v4 預設）、8×8（4v4）、6×6（2v2）與選用首手交換平衡（Pie Rule），規格編入 `AMZ:...` 盤面碼、棋譜、分享連結、P2P 與差分測試。
2. **兩段操作與原位射箭**：每回合移動皇后後，剛離開的原位 `from` 即視為空格，射箭必須允許射回 `from` 或穿過 `from`。
3. **無和局與分離終局精確性**：輪到己方無合法步即負；當雙方領地完全分離且剩餘可走格數相等（`W === B`）時，**輪走方先耗盡而判負**。

## ⭐ 第二層：現行決策與實作踩坑
- **Pie Rule 實作模型**：於 `ply === 1`（白方首手後輪到黑方）開放 `{ type: 'swap' }`，執行時交換盤面所有白／黑皇后顏色並換白方行棋，完全自洽於盤面狀態、Undo/Redo 與 P2P 座位。
- **L1–L6 校準甜區**：L1–L3 透過 `evalMode`（`simple`/`full`）＋可控 `noise/temp` 拉開差距，L4–L6 採固定 `maxNodes`（650 / 3200 / 11500）確保 100% 確定性且 10×10 P95 ≤ 706ms。
- **排錯紀錄**：
  1. `qr.js` 匯出名稱須為 `QrEncode` 且 `ecc` 參數須用 `'medium'`（非 `'M'`），否則靜默產出空白 QR。
  2. `versions.js` 依賴 `#versions` 內的 `#activeVersion`、`#pastVersions`、`#versionNotice`、`#allVersions`。
  3. `offline.mjs` 須排除 `pvp.js`（含 `WebSocket`），避免 `history.mjs` 離線安全檢查攔截。

## 📥 第三層：近期討論收件區
（2026-12-25 初版完成，目前無未決事項）
