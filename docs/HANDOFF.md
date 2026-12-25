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
- 版本：`v001`（正式首發）。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（排除 `site.js`、`download.js`、`versions.js`、`pvp.js`，保留 R042 公開清單連結供使用者主動點擊另開分頁）。
- `tools/verify.mjs` 與 `tools/history.mjs` 僅對唯一白名單 R042 連結（`https://peterkuo.github.io/webApps/`）放行，其餘 `href=`、`src=`、`goatcounter` 與網路呼叫仍嚴格攔截。
- 零外部字型或圖片素材；圖示由 `tools/icons.mjs` 程式生成，音效由 Web Audio 合成；MIT License。

## 本次更新的通用偏好與範本同步狀態
- 2026-12-25 發布前查核 `webapp-kit`（`node tools/check.mjs amazons`，Rules `b580bef6604c`）補齊：
  - **R042**：說明頁（`#helpDialog`）底部補上 18 語系「查看 TaiOne 的其他應用程式 ↗」連結（`target="_blank" rel="noopener noreferrer"`、含 `data-aria` 另開分頁無障礙說明，保留 `MIT License · by TaiOne`）。
  - **SEO / Sitemap**：新增 `sitemap.xml`（19 URLs）與 `robots.txt`，並於 `tools/preview.mjs` 放行 `robots.txt`。
  - **README**：補齊 Add to Home Screen（Safari / Chrome）、線上連線限制與 GoatCounter 隱私統計說明。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **Local 測試清單（`webapp-kit/webApps.html`）**：已登記於 `catalog.local`（`"amazons": "亞馬遜棋"`），並於 2026-12-25 執行 `node tools/catalog.mjs --refresh` 完成更新（本機 `v001`；`live` 欄因本機 DNS 將 `peterkuo.github.io` 解析至 `202.39.62.156` 逾時而暫無法自動核對）。
- **GitHub 公開目錄（`peterkuo/webApps`）**：已以 **`app44` / `summary44`**（`twoPlayer` 分類、無 `data-beta`、18 語系名稱與簡介、搜尋詞、雙語 SEO 介紹頁 `about/amazons/` 與 `about/zh-tw/amazons/`、SVG 卡片、`sitemap.xml`）正式收錄並發布 **`v110`**（listing commit `4c0ff82`、release commit `e2a02b5c03a1773ce1a140bf0683e0334f2f2522`，deployment ID `8833194573`）。
- **R044 主站 Sitemap 索引同步（`pagesHome`）**：因本機 DNS 解析異常導致 `peterkuo.github.io` HTTP 逾時，`sitemap-sync.mjs` 記錄 `state: "pending"`（包含 `amazons` 與先前 5 項）；待網路恢復後於乾淨 `webApps` `main` 重跑 `node tools/publish.mjs` 即可續跑補齊而不重複升版。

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
- 6 道品質驗收與 L1–L6 校準全數通過（詳見 `AUDIT_REPORT.md`）。
- 補齊 R042、`sitemap.xml`、`robots.txt`、`README.md` 後重編 `offline.html`，`node --test tools/verify.mjs tests/amazons.test.mjs` **22/22 PASS**。
- 雙視窗（`1280×800`、`390×844`）實機瀏覽器 E2E 全數通過（0 Console/Page Error、0px 溢出、QR `<svg>` 實機渲染 `166.29×166.29px`）。
- 待測／未於本機完成：正式站 HTTP 內容逐檔比對（本機 DNS 將 `peterkuo.github.io` 解析至 `202.39.62.156` 逾時）、正式站 R044 主站 Sitemap 補同步、P2P 跨網實機連線、iOS/Android 加入主畫面、GoatCounter 後台收件與 Google Search Console 收錄。

## 已知限制與下一步
- P2P 連線對戰依賴網際網路與 PeerJS Cloud 信令伺服器；離線單檔 `offline.html` 不包含 P2P 連線模組。
- 後續維護依 `webapp-kit` 規範先取鎖並執行 `node tools/check.mjs amazons`。
