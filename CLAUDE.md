# 公私分明記帳

Wei 自己用的記帳 PWA，用來取代 Money+。目標是把工作室（賣卡副業）和個人的收支分開，一眼看清楚，另外還有年度總帳。使用說明見 `README.md`，它也是寫給 Wei 看的操作手冊。

**小改動**（修 bug、改字）看這份就夠。**加功能、改存檔、發版前**才讀 skill `tool-dev`。

<!-- 工作室共用規則（原檔在 dev-hub/studio/templates/rules.md，不要在這裡改） -->
## 跟 Wei 合作

- 繁體中文，先講結論，用條列；查證過的才寫成事實，推測要寫明。
- 她交代的是結果，怎麼做你自己想，做到底再回報。她決定的事直接改進文件，不要叫她自己改。
- 要她決定的集中一次問，附選項和建議，並寫進 `FEEDBACK.md`：狀態「待決定」，處理欄最後寫 `問：一句話的問題？選項：甲（建議）｜乙｜丙`，總部的大地圖會變成按鈕。查得到答案的自己查。

## 安全紅線

- **不用問，直接做**：改程式、修 bug、整理、補測試、更新文件、開分支、push、開 PR 到 `next`、檢查通過後自動合併、更新她的私人試玩頁。
- **一定要先問**：公開或上架、送出或貼出任何東西、花錢、刪掉救不回來的資料、改 repo 或帳號設定、改玩法方向或美術風格。密碼和金鑰由她自己輸入，不要在對話裡問。
- 缺檔案、權限或資料，就說缺什麼，不要猜，也不要拿假資料充數。
- `next` 是待發佈的版本。**合併到 `main` 就等於上線，要 Wei 說「可以發佈」。**

## 做一件事

1. `git fetch origin`，從 `origin/next` 開分支 `claude/<部門>-<主題>`（plan 企劃、art 美術、text 文字、fact 考據、tech 技術、release 發布）。一件事一個分支；別的分支也在做時，只改自己部門的資料夾。
2. 做完照 `/verify` 自己驗收：真的打開用、故意弄壞、修到好。沒測過的不能說「做好了」。
3. 照 `/wrap` 收工：更新 `FEEDBACK.md`、檢查、開 PR、回報總部的大地圖（Wei 要的）。檢查通過會自動合併，沒過照 PR 留言修。
<!-- 共用規則結束 -->

## 這個專案特別要注意

- 功能一開始就要齊全，可以參考主流記帳 App（包括 Money+ 付費版）。她不想付費訂閱。

## 改程式

- 只改 `src/`，`index.html` 會自動接出來（不要讀、也不要直接改它）。先看 `src/MAP.md` 找檔案，只打開需要的那一個。
- 手動建置 `node tools/build.mjs`，檢查加 `--check`。別的地方改了整個 `index.html` 時：`node tools/absorb.mjs --from=origin/分支` 先預覽，再加 `--write`。

## 部門地圖：改什麼就先讀哪一份

| 部門 | 資料夾 | 先讀 |
| --- | --- | --- |
| 企劃（計算規則、匯入） | `src/logic/` | `src/logic/CLAUDE.md` |
| 文字與介面 | `src/ui/` `src/shell/` `src/styles/` `src/art/` | `src/ui/CLAUDE.md` |
| 技術（存檔、備份、鎖、雲端） | `src/core/` | `src/core/CLAUDE.md` |

## 發布：push 到 main 就等於更新她手機上的 App

- GitHub Pages 從 `main` 的根目錄部署，手機上的 App 會跳出「有新版本」。
- 每次發版，下面兩個版本號要一起改：
  - `src/core/06-共用工具.js` 的 `APP_VERSION`（改完會自動重建 `index.html`）
  - `sw.js` 的 `VERSION`（格式是 `gongsi-v2.12.0`）
- 改了功能或操作方式，就更新 README 裡對應的段落（寫給一般使用者看的操作手冊，很長，用標題找到那一段就好，不要整份讀）。
- 發版前跑 `python tools/test_upgrade.py`：用假資料測升級、備份還原、訂單，全部要打勾。

## 資料安全（最重要）

- 資料只存在她的手機上：IndexedDB（`gongsi-ledger`）和 localStorage（`gongsi-state`）兩邊同時寫，打開時用比較新的那一份。
- 手機一時讀不到資料時，App 會先停止存檔，**絕對不能把空白的資料蓋上去**。
- 備份檔包含憑證照片。改資料格式時要寫升級程式，並且測試舊的備份檔還原得回來。
- 匯入、修正檔、刪除都要能復原。
- 資料**不能上傳到任何伺服器**，唯一的例外是她自己開啟的「雲端自動備份」：用她的雲端密碼加密（PBKDF2 + AES-GCM）後，傳到**她自己的 GitHub 私人 repo**。金鑰（token）和雲端密碼只存在手機的 IndexedDB（`cloud:cfg`、`cloud:key`），不能放進備份檔、快照或任何 repo。（iCloud 不能用：網頁 App 不能自動寫入。）
- 這個 repo 是 public 的，**README、註解、測試都不能寫她真實的金額、帳戶或帳目**，舉例一律用編的數字。
- 手機快照存在 IndexedDB 的 `snap:*`，會動到大量資料的操作之前先呼叫 `snapshot()`。

## 其他檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | 建置出來的整個 App，手機載入的就是它。不要讀，也不要直接改 |
| `sw.js` | 離線快取 |
| `manifest.webmanifest`、`icons/` | 加到主畫面用的名稱和圖示 |
| `tools/test_upgrade.py` | 發版前的升級、還原、訂單測試（假資料） |
| `fonts/` | 數字用的 Barlow Semi Condensed 字型（OFL 授權） |
| `quotes-symbols.json`、`scripts/quotes.mjs`、`.github/workflows/quotes.yml` | 用 GitHub Actions 定時抓股價，存到 `quotes` 分支的 `quotes.json` 給 App 讀（這個分支不能刪） |
