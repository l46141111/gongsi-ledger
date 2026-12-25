# src/ 地圖（建置時自動產生，不要手改）

照接回去的順序排。

| 檔案 | KB | 裡面的段落 |
| --- | --- | --- |
| shell/01-開頭.html | 1 |  |
| styles/02-主要樣式.css | 24 | top bar；layout；category bars；accounts；transactions；filters；calendar；buttons；settings；tab bar & add button；記帳本 / 錢包 summary；圖表分析；sheet |
| styles/03-記帳輸入樣式.css | 11 | editor；charts；tables；import；photos；lock |
| shell/04-畫面外框.html | 1 |  |
| core/05-開頭.js | 1 |  |
| core/06-共用工具.js | 5 | helpers |
| core/07-狀態.js | 10 | state |
| core/08-存檔.js | 6 | persistence (IndexedDB, stays on… |
| core/09-索引與計算.js | 11 | indexes & math；recurring；UI primitives |
| ui/10-圖表元件.js | 7 | charts；top bar & tabs |
| art/11-圖示與常數.js | 9 | icons (inline SVG, constant mark…；render |
| ui/12-首頁.js | 7 | HOME |
| logic/13-公私往來.js | 32 | 公私往來: how much studio money is s… |
| ui/14-圖表分析.js | 8 | 圖表分析 |
| ui/15-單筆記錄列.js | 5 | transaction row |
| ui/16-記錄清單.js | 7 | LIST |
| ui/17-記帳輸入.js | 35 | EDITOR |
| ui/18-年度總帳.js | 11 | YEAR；CASH FLOW (現金流) |
| logic/19-未來90天預估.js | 11 | 90 day forecast from today's cas… |
| logic/20-年度固定支出.js | 11 | ANNUAL FIXED COSTS (年度固定支出) |
| ui/21-設定.js | 8 | SETTINGS |
| core/22-App鎖.js | 13 | App lock: PIN (salted SHA 256) +…；business lines |
| ui/23-帳戶.js | 21 | accounts；投資項目: money lent or invested in … |
| logic/24-股票與定期定額.js | 43 | 股票庫存與定期定額 |
| ui/25-類別.js | 7 | categories |
| ui/26-預算.js | 45 | budget；recurring；訂單：卡拍拍、賣貨便… 出貨到撥款，撥款才記收入；找漏記的發票：匯入財政部電子發票整合服務平台的消費明細，只比對、… |
| logic/27-訂單信件.js | 23 | 訂單信件：卡拍拍、賣貨便寄來的信，自動變成訂單 |
| core/27-備份與還原.js | 28 | backup |
| logic/28-匯入CSV.js | 35 | IMPORT (Money+ CSV)；手機裡的自動快照 |
| core/28-自動備份.js | 21 | 自動備份：連網就把加密過的帳存到 Wei 自己的備份空間 |
| core/29-開啟流程.js | 6 | 備份檔加密；boot |
| shell/30-結尾.html | 1 |  |
