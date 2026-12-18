# 公私分明記帳

Wei 自己用的記帳 PWA，用來取代 Money+。目標是把工作室（賣卡副業）和個人的收支分開，一眼看清楚，另外還有年度總帳。使用說明見 `README.md`，它也是寫給 Wei 看的操作手冊。

改功能、修 bug、發版前，先讀 skill `tool-dev`。

## 跟 Wei 合作

- 回覆用繁體中文。先講結論，重點用條列。不要用「當然！」「好問題！」開頭。
- 查證過的才寫成事實，不捏造來源或數據。推測要寫明是推測。
- Wei 做了決定或改變想法時，直接改 README 或這份 CLAUDE.md，不要列待辦叫她自己改。
- commit、push 只在 Wei 要求時做。
- Wei 要的是功能從一開始就齊全，可以參考主流記帳 App（包括 Money+ 付費版的功能）。她不想付費訂閱。

## 發布：push 到 main 就等於更新她手機上的 App

- GitHub Pages 從 `main` 的根目錄部署，手機上的 App 會跳出「有新版本」。
- 每次發版，下面兩個版本號要一起改：
  - `index.html` 的 `APP_VERSION`（約第 495 行）
  - `sw.js` 的 `VERSION`（格式是 `gongsi-v2.11.0`）
- 改了功能或操作方式，就更新 README 裡對應的段落。README 的語氣是寫給一般使用者看的。

## 資料安全（最重要）

- 資料只存在她的手機上：IndexedDB（`gongsi-ledger`）和 localStorage（`gongsi-state`）兩邊同時寫，打開時用比較新的那一份。
- 手機一時讀不到資料時，App 會先停止存檔，**絕對不能把空白的資料蓋上去**。
- 備份檔包含憑證照片。改資料格式時要寫升級程式，並且測試舊的備份檔還原得回來。
- 匯入、修正檔、刪除都要能復原。
- 資料**不能上傳到任何伺服器**，唯一的例外是她自己開啟的「雲端自動備份」：用她的雲端密碼加密（PBKDF2 + AES-GCM）後，傳到**她自己的 GitHub 私人 repo**。金鑰（token）和雲端密碼只存在手機的 IndexedDB（`cloud:cfg`、`cloud:key`），不能放進備份檔、快照或任何 repo。
- 這個 repo 是 public 的，裡面只有程式碼，不能放她的帳目。
- 手機快照存在 IndexedDB 的 `snap:*`，會動到大量資料的操作之前先呼叫 `snapshot()`。

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | 整個 App（畫面、計算、匯入、備份），約 33 萬字元 |
| `sw.js` | 離線快取 |
| `manifest.webmanifest`、`icons/` | 加到主畫面用的名稱和圖示 |
| `fonts/` | 數字用的 Barlow Semi Condensed 字型（OFL 授權） |
| `quotes-symbols.json`、`scripts/quotes.mjs`、`.github/workflows/quotes.yml` | 用 GitHub Actions 定時抓股價，存到 `quotes` 分支的 `quotes.json` 給 App 讀 |

## 業務背景

- 工作室底下有兩條事業線：「卡牌」（遊戲王、寶可夢卡，在露天和卡拍拍賣）和「PLAKORO」（周邊）。
- 工作室收入的類別就是賣貨管道：卡拍拍、轉交、面交、賣貨便、匯款後店到店、其他收入。
- 「還要轉多少進公司帳」、投資項目「另計」、股票定期定額的算法，README 都有詳細規則。修改前先讀 README 的那一段。

## iPhone 的注意事項

- 輸入框的字要 16px，iPhone 才不會自動放大。畫面也要禁止雙指或雙擊縮放。
- 在主畫面 App 裡用過鍵盤後，底下會多一條黑帶，這是 iOS 的已知問題。App 會在鍵盤收起後重排一次。
- 改版面後要用手機尺寸截圖檢查（至少 390×844 和 375×667）。
