# 專案交接（amazons）

## 目標與使用情境
- 獨立靜態 Web App「亞馬遜棋（Game of the Amazons）」，slug `amazons`，MIT 授權，支援 10×10（4v4 預設）、8×8（4v4）、6×6（2v2）及選用首手交換平衡（Pie Rule）。
- 完整對齊 `TWO-PLAYER-GAME-SPEC.md` 棋類憲法 10 項清單與 `xiangqi` 基準體驗。
- 裝置定位：一般全裝置，手機直向優先（`390×844` 0px 溢出），兼顧電腦寬螢幕（`1280×800` 雙欄）。

## 使用者已確認的偏好、專案例外及原因
- 支援 `10×10`（預設）、`8×8`、`6×6` 盤面切換，且 **Pie Rule（首手交換平衡）做成選項**。
- 採**純 JS 單一版本**（無須另拆 `*-master`）。
- 憲法 10 項清單 **0 省略**；本棋種為完全公開資訊且無和局，故不適用隱藏資訊 Commit-Reveal。
- **Beta 標記評估**：已完成 6 道強制品質驗收、12/12 Mutation、L1–L6 校準、18 語系全齊及雙視窗實機 E2E，比照已上線之 `othello`、`gomoku`、`connect-four`、`battleship` 直接以正式版 `v001` 發布（不加 `Beta`）。
- **2026-12-25 發布授權**：使用者已於智庫明確授權完成最終核對、Git 本機提交、推送 GitHub、啟用 GitHub Pages、同步公開目錄 `webApps` 與 Local 測試清單。

## 檔案分工、資料保存、版本與快取機制
- `config.js`：棋盤尺寸預設、L1–L6 校準參數、`OPP_MODEL`。
- `engine.js`：純規則引擎（兩段移動＋原位射箭＋阻擋＋困斃＋Pie Swap＋盤面碼 `AMZ:...`＋棋譜匯出／貼上匯入）。
- `ai.js`：雙向 Queen/King Territory 評估＋分離終局精確算步＋PVS Alpha-Beta＋Zobrist TT＋`opponentLevel` 勝率換算。
- `classics.js`：開局定式、Pie Rule 實戰與圍殺殘局題庫。
- `pvp.js`：WebRTC P2P（PeerJS 信令、4 碼房號、最多 8 人唯讀觀戰、協議防重複／亂序／過期局號驗證）。
- `qr.js`：純 JS `QrEncode`（離線產生 QR `<svg>`）。
- `app.js` / `index.html` / `style.css` / `locales.js`：完整互動介面、18 語系、`localStorage` 自動續盤、R042 署名與公開清單連結。
- `sitemap.xml` / `robots.txt`：19 個網址（入口＋18 語系 `?lang=...`）子 Sitemap 與機器人宣告。
- `docs/HANDOFF.md`、`docs/KNOWLEDGE.md`（四層結構、≤ 150 行）：跨 AI 交接與專案知識庫。
- `tools/smoke.mjs`、`.github/workflows/verify.yml`：GitHub Actions CI（靜態／單元／無頭雙視窗＋QR 煙霧測試與 Pages 發布後檢查）。
- `history/index.json`、`history/v001.html`：已封存上一版 `v001`（`c44e9279570daa7d5b77a8beca813de126310ee9`）隔離離線快照。
- 版本：`v004`（Wave 2 棋類 `v2`＋`R163` 護眼配色對齊）。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（排除 `site.js`、`download.js`、`versions.js`、`pvp.js`，保留 R042 公開清單連結供使用者主動點擊另開分頁）。
- `tools/verify.mjs` 與 `tools/history.mjs` 僅對唯一白名單 R042 連結（`https://peterkuo.github.io/webApps/`）放行，其餘 `href=`、`src=`、`goatcounter` 與網路呼叫仍嚴格攔截。
- 零外部字型或圖片素材；圖示由 `tools/icons.mjs` 程式生成，音效由 Web Audio 合成；MIT License。

## 本次更新的通用偏好與範本同步狀態
- 2026-12-27 Wave 2 棋類 `v2`＋`R163` 對齊（`v003` → `v004`）：
  - 手機直向 `390×844` 重構為 5 層 Flex 直列（`.topbar` 單行 ≤52px、狀態→棋盤間距 5px、零重疊、`#playBar` 6 欄緊湊單排 `48px` 高），`stability-smoke` 由 7/8 轉為 **8/8 gates PASS**。
  - 新增 `R163` 護眼背景與功能區同步配色（6 組預設色票＋自訂 `<input type="color">`、WCAG 相對亮度推導、深色模式棋盤微降亮度 `0.93`），持久化至 `amazons_prefs_v1`。
  - 新增 `#evalBar` 細長勝率條（`position: absolute` 0px 擠移）與思考脈衝圓點；猜招 v2（暫停評估防洩題、±3% 好手同認、不破梗 `#study=<id>&ply=<n>&challenge=1` 分享、`amazons_mistakes_v1` 錯題本分頁）；終局手動「覆盤找 3 大失誤」迷你 SVG 曲線與跳步；Step 1 皇后 Pointer 拖曳（觸控上偏 `30px`）；`#pvpBarResignBtn` 3 秒二次確認；`#helpDialog` 移至首個 `<dialog>` 消除 R111/R168 警告；18 語系 205 keys 完整。
- 2026-12-26 Wave1-PublicFix 校準修繕（`v002` → `v003`，依 `docs/REVIEW.md`）：
  - **Top 1 修復 4 項 UX 地雷**：修正 `#pvpRulesBtn` 錯開純認輸列的 Bug，升級 `#pvpResignBar` 完整呈現當前房規摘要、即時提議變更輔助（接通 `rules_req`/`rules_res`）與獨立「認輸」按鈕，並移除線上觀戰人數的 `👁` emoji；`local` 雙人模式點擊 `#swapBtn` 實作翻轉棋盤視角（`localFlipped`）與 Toast 回饋；離線單檔無 `BoardPvP` 時攔截 Online P2P 並提示改用線上版，不再開啟空 `#pvpActiveBox`；`#setupClearBtn` 加入二段防誤觸確認（3 秒自動復原）。
  - **Top 2 首屏 80/20 瘦身**：將低頻控件 `#language` 與 `#evalSpeedSelect` 移入 `#helpDialog` `.prefs-box`，手機端 `.topbar` 單行更緊湊、`#evalBtn` 獨佔整格按鈕；`#moveLog` 改為動態自適應高度（0 手時收斂為單行 `44px`，釋放手機首屏空間）；將 `#modeIoBtn` 移出 `#menuDialog` 模式清單並置於 `#shareDialog` 下方。
  - **Top 3 領地視覺化與操作流升級**：`ai.js` 新增匯出 `analyzeTerritory()`，開啟 `◎ 評估` 或終局時於 `#boardSvg` 繪製低彩度森綠／暖褐領地歸屬著色（區分專屬領地）並於分離／終局顯示 `W:N · B:M` 步數標籤；Step 2 支援直接點擊另一隻己方皇后一步切換（保留點原位射箭規則）；補齊桌面端 `←`/`→` 步進覆盤與打譜快捷鍵；終局系統分享文案帶入盤面尺寸與淨領地勝差；同步補齊 8 個新 i18n keys × 18 語系並重建 `offline.html`。
- 2026-12-25 R2 升級（對齊 `webapp-kit` `d6540e5` 規範與全權委任打磨，`v001` → `v002`）：
  - **四層 `docs/KNOWLEDGE.md`**：升級為願景／憲法／真人原話 → 給人看的技術真相 → 核心決策與踩坑 → 近期收件區（54 行），完整保留既有核心底線與決策。
  - **穩健性底線（防禦性前端）**：`prefs` 與對局存檔加入 `schemaVersion: 1` 及欄位型別驗證（損毀 JSON 安全降級不白屏，嚴守 `localStorage.getItem/setItem/removeItem` 相容 `history.mjs`）；新增全域 `error`／`unhandledrejection` 逃生提示列 `#fatalNotice`（重設設定／`location.replace` 重載／關閉，符合 `offline.html` 禁用 `location.reload` 限制）；零外部執行期 CDN 依賴。
  - **系列一致性與 UI 打磨**：補齊共用 CSS Design Tokens（`--line`、`--tap-min: 44px`）、全域 `:focus-visible`、主要互動控制項 ≥ 44×44px（`390×844` 單行頂部與全盤面免捲動可見）、WCAG AA `--muted` 對比強化（paper `#59544b`、sage `#4e5650`）、`@media (prefers-reduced-motion: reduce)`、Open Graph（`og:type`／`og:title`／`og:description`／`og:url`／`og:image`）、棋盤格 hover 回饋與按鈕微動效。
  - **微互動契約與 18 語系無障礙**：Toast 改為 `1.8s` 自動淡出並修正 `showToast` 偏移殘留；補齊 `Esc`（關彈窗／取消選子）、`?`（開說明）快捷鍵；18 語系補齊 7 個新鍵（179 keys × 18 語系）與 `data-aria`／`data-title` 在地化。
  - **R053 分享升級（`main`）**：保留右上角彎箭頭開 `#shareDialog`（含 QR `<svg>` 與複製棋譜，符合棋類憲法），彈窗內新增主鍵 `#shareNativeBtn`（優先呼叫 `navigator.share`，失敗降級複製乾淨網址＋1.8s Toast），終局狀態列顯示高動機 `#shareResultBtn`；標準開局第 0 手且非 Pie Rule 時回傳乾淨正式網址，離線 `file://` 不洩漏本機路徑。
  - **GitHub Actions CI 與歷史封存**：新增 `tools/smoke.mjs` 與 `.github/workflows/verify.yml`（執行 `node --test tools/verify.mjs tests/amazons.test.mjs`、無頭 Chromium 雙視窗與 QR 檢查、Pages 發布後檢查）；已透過 `tools/history.mjs` 封存 `v001` 至 `history/v001.html`。
- 2026-12-25 `v001` 發布前查核 `webapp-kit`（Rules `b580bef6604c`）補齊：R042 說明頁底部連結、`sitemap.xml`、`robots.txt`、`README.md`。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **Local 測試清單（`webapp-kit/webApps.html`）**：已登記於 `catalog.local`（`"amazons": "亞馬遜棋"`）；本次 R2 依指示未改動 `webApps` 目錄，待協調者統一批次同步版號至 `v002`。
- **GitHub 公開目錄（`peterkuo/webApps`）**：已以 **`app44` / `summary44`**（`twoPlayer` 分類、無 `data-beta`、18 語系、雙語 SEO 介紹頁、`sitemap.xml`）收錄 `v001`（`webApps v110`）；待協調者統一批次同步 `v002`。
- **R044 主站 Sitemap 索引同步（`pagesHome`）**：因本機 DNS 解析異常導致 `peterkuo.github.io` HTTP 逾時，`sitemap-sync.mjs` 記錄 `state: "pending"`；待網路恢復後於乾淨 `webApps` `main` 重跑補齊。

## 本機預覽、測試、建置及發布指令
- 本機預覽：`node tools/preview.mjs`（先前區網 `4220` 預覽伺服器已確認關閉，port 監聽數 `0`）
- 離線單檔：`node tools/offline.mjs`
- 驗證套件：`node --test tools/verify.mjs tests/amazons.test.mjs`
- 定向突變：`node tests/mutation.mjs`
- AI 校準：`node tools/calibrate-levels.mjs`
- 正式發布：`node tools/publish.mjs`

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/amazons`（public）
- 分支：`main`（GitHub Pages 來源：`main` / `/`、`https_enforced: true`）
- 正式網址：`https://peterkuo.github.io/amazons/`
- **`v001` 首次發布提交**：`6518d82ee2d2c54e83b6baa41091bc12a912317f`（GitHub Pages deployment ID `8833066950`，API 狀態 **`success`**，2026-12-25T00:25:45Z）
- 統計：GoatCounter `https://taione.goatcounter.com/count`（固定路徑 `/amazons/`，不含網址參數與遊戲內容）

## 統計、搜尋驗證及索引狀態
- GoatCounter 程式已配置於 `site.js` 並通過 `verify.mjs` 隔離測試（正式站後台入帳待查）。
- 子 Sitemap `https://peterkuo.github.io/amazons/sitemap.xml` 與 `robots.txt` 隨 `v001` 部署；`webApps` R044 `sitemap-sync` 因上述本機 DNS 問題暫為 `pending`。

## 已測項目與結果、實機待測項目
- `v003`（Wave1-PublicFix）：
  - `node --test tools/verify.mjs tests/amazons.test.mjs`：**22/22 PASS**（含 18 語系完整鍵值、2,000 局差分、D4 對稱、AI 必殺與分離終局、P2P 故障注入、`offline.html` 隔離驗證）。
  - `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs amazons`：**PASS**（0 error, 0 warn）。
  - `node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs amazons`：**PASS**（5/5 gates）。
- `v002`（R2 升級）：
  - `node --test tools/verify.mjs tests/amazons.test.mjs`：**22/22 PASS**（含 18 語系、2,000 局差分、D4 對稱、AI 必殺與分離終局、P2P 故障注入、`offline.html`、`history/v001.html` 隔離驗證）。
  - 靜態檢查：全數 `.js`／`tools/smoke.mjs` 語法通過、`index.html` 138 個 ID 零重複、WCAG AA 對比全數達標。
  - 無頭瀏覽器煙霧測試（Microsoft Edge CDP，測完刪除）：桌面 `1280×800` 與手機 `390×844` **0 `console.error`／0 `pageerror`／0 失敗請求／0px 水平溢出**；10 顆主要按鈕皆達 `44px` 高且手機免捲動全可見；落子＋AI 應手＋`schemaVersion: 1` 重整還原、損毀 JSON 降級、R053 `navigator.share` 與剪貼簿降級＋1.8s Toast 自動淡出、QR `<svg>` `166×166px`、`?`／`Esc` 快捷鍵、`#fatalNotice` 逃生提示列、`eval`／`setup`／`study` 切換，以及 `file://` 離線單檔皆 **PASS**。
- `v001` 既有 6 道品質驗收與 L1–L6 校準結果詳見 `AUDIT_REPORT.md`（本輪未更動 `engine.js`／`ai.js`／`config.js`／`classics.js`／`pvp.js`）。
- 待測／未於本機完成：正式站 HTTP 內容逐檔比對（本機 DNS 將 `peterkuo.github.io` 解析至 `202.39.62.156` 逾時，由 GitHub Actions CI `pages-smoke` 接手輔助驗證）、`webApps` 公開清單版號批次同步（交由協調者處理）、R044 主站 Sitemap 補同步、P2P 跨網實機連線、iOS/Android 加入主畫面、GoatCounter 後台收件與 Google Search Console 收錄。

## 已知限制與下一步
- P2P 連線對戰依賴網際網路與 PeerJS Cloud 信令伺服器；離線單檔 `offline.html` 不包含 P2P 連線模組。
- 後續維護依 `webapp-kit` 規範先取鎖並執行 `node tools/check.mjs amazons`。

## v005 回歸檢查

切桌時撤銷單人 AI，防止舊局干預新局。R252 檢查局面與控制權，保留正常單人回合。

## 2026-12-29 · wave5 AMAZONS-P2-001

已修正「同機悔棋未要求對方同意」。Chrome 本機與離線版回測及專案驗證 18 項通過，靜態檢查無新增項目。v006 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v006

已處理 hardware-missing-pagehide、lifecycle-audio、moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 18 項及 strict 通過。沿用本機候選，未提交、未發布。
