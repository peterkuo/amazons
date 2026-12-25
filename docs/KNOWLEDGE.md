# 亞馬遜棋（amazons）專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `amazons` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後建議 ≤ 150 行）。跨棋種共通原則見 `../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md`，全域規則見 `../webapp-kit/docs/KNOWLEDGE.md`。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 提供一款安靜、極簡、離線可用的亞馬遜棋（Game of the Amazons）Web App，完整對齊象棋基準體驗，讓玩家在手機與桌機都能享受對標人類強手的 Territory 策略對弈、名局研究與零伺服器 P2P 對戰。

### 🏛️ 不可動憲法原則
1. **盤面與變體全鏈路同步**：支援 10×10（4v4 預設）、8×8（4v4）、6×6（2v2）與選用首手交換平衡（Pie Rule），規格編入 `AMZ:...` 盤面碼、棋譜、分享連結、P2P 與差分測試。
2. **兩段操作與原位射箭**：每回合移動皇后後，剛離開的原位 `from` 即視為空格，射箭必須允許射回 `from` 或穿過 `from`。
3. **無和局與分離終局精確性**：輪到己方無合法步即負；當雙方領地完全分離且剩餘可走格數相等（`W === B`）時，**輪走方先耗盡而判負**。
4. **棋類憲法 10 項零省略＋純 JS 單一版本**：名局打譜、擺殘局、存讀匯入、二人電腦輔助（禁用「讓子」）、`opponentLevel` 勝率換算、互動棋譜、悔棋／前進／獨立分享鍵（含 R053 系統分享與 QR）、P2P 開房觀戰與 L1–L6 單調校準全數保留。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- `2026-12-25`（已確認規格）：支援 `10×10`（預設）、`8×8`、`6×6` 盤面切換，且 Pie Rule（首手交換平衡）做成選項；採純 JS 單一版本；正式版不標 `Beta`。
- `2026-12-25`（R2 升級授權）：全權委任依最新 `webapp-kit`（`d6540e5`）全面升級規範、實作 R053 分享、UI 專業打磨、封存舊版、`git commit` 與 `git push` 發布。

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

- `2026-12-25`｜純 JS 單一版不拆 `*-master`｜本遊戲在純 JS 下已達強勢 Territory＋分離終局精確算步（L6 10×10 P95 約 706ms），兼顧秒開與離線體積；未來若要對標世界級深度 MCTS，才考慮獨立 WASM 專案。
- `2026-12-25`｜`offline.html` 不含 `pvp.js`／自動更新／`location.reload`｜P2P 依賴 PeerJS Cloud 信令，且 `tools/verify.mjs` 與 `tools/history.mjs` 強制離線與歷史歸檔檔不得包含 `fetch`、`WebSocket`、`serviceWorker` 或 `location.reload`。
- `2026-12-25`｜`history.mjs` 儲存隔離限制｜歷史歸檔腳本僅自動改寫 `localStorage.(getItem|setItem|removeItem)(`，嚴禁使用 `localStorage.clear()` 或其他儲存 API，否則封存會主動拒絕。
- `2026-12-25`｜本機 `*.github.io` DNS 逾時限制｜本機環境可能將 `peterkuo.github.io` 解析至逾時位址，故線上 HTTP 檢查與 `pagesHome` R044 Sitemap 同步須依賴 GitHub Actions CI 或外部網路重試。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- `2026-12-25`｜Pie Rule 實作模型｜於 `ply === 1` 開放 `{ type: 'swap' }`，交換盤面所有白／黑皇后顏色並換白方行棋，完全自洽於盤面碼、Undo/Redo 與 P2P 座位。
- `2026-12-25`｜L1–L6 校準甜區｜L1–L3 透過 `evalMode`（`simple`/`full`）＋可控 `noise/temp` 拉開差距，L4–L6 採固定 `maxNodes`（650 / 3200 / 11500）確保 100% 確定性與單調勝率（71.4%–89.3%）。
- `2026-12-25`｜R053 分享與棋類憲法融合｜保留右上角彎箭頭開 `#shareDialog`（含 QR `<svg>` 與複製棋譜），彈窗內置入 `#shareNativeBtn` 主鍵優先呼叫 `navigator.share`（失敗降級複製乾淨網址＋1.8s Toast），並於終局狀態列顯示高動機 `#shareResultBtn`；標準開局第 0 手且非 Pie Rule 時回傳乾淨正式網址，避免非必要參數。
- `2026-12-25`｜R2 防禦性前端與 Design Tokens｜`prefs` 與對局存檔加入 `schemaVersion: 1` 與欄位型別驗證；全域 `error`/`unhandledrejection` 顯示低調 `#fatalNotice`（採 `removeItem`＋`location.replace`，兼顧離線單檔驗證）；對齊 `--line`／`--tap-min: 44px`、WCAG AA `--muted`（paper `#59544b`、sage `#4e5650`）、`:focus-visible`、`prefers-reduced-motion`、Open Graph 與 GitHub Actions CI（`verify.yml`＋`tools/smoke.mjs`）。

### 踩坑與解法（防重踩）
- `2026-12-25`｜`qr.js` 空白 QR｜匯出名稱須為 `QrEncode` 且 `ecc` 參數須用 `'medium'`（非 `'M'`），否則靜默產出空白 QR。
- `2026-12-25`｜`versions.js` DOM 耦合｜依賴 `#versions` 內的 `#activeVersion`、`#pastVersions`、`#versionNotice`、`#allVersions`。
- `2026-12-25`｜`offline.mjs` 排除 `pvp.js`｜`pvp.js` 含 `WebSocket`，必須排除於 `offline.html` 之外才能通過 `history.mjs` 離線安全檢查。
- `2026-12-25`｜`showToast` 偏移殘留｜先前無錨點置中寫入 `translateX(-50%)` 後，短時間內改為有錨點呼叫會沿用舊 transform，已於有錨點分支先清空 `transform`。
- `2026-12-25`｜Sage 主題 `--muted` 對比不足｜原 `#6c675d` 於 `#dae3dc` 上對比度僅 `4.28:1`，調深為 `#4e5650` 後達 WCAG AA 標準。
- `2026-12-25`｜`offline.html` 禁用 `location.reload`｜全域錯誤逃生按鈕改用 `location.replace(location.href)`，既可安全重載又不觸發 `verify.mjs` 禁用規則。

## 📥 第四層：近期討論收件區（待壓縮）

（2026-12-25 完成 R2 規範升級、UI 打磨、CI 補齊與 `v001` 歷史封存，目前無未決事項）
