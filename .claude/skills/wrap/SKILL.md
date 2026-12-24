---
name: wrap
description: 收工：把決定和回饋寫進文件、檢查、開 PR 自動整合，再回報總部的大地圖。做完一件事就用；Wei 打 /wrap 或說「收工」「今天先這樣」時也用。
---
# /wrap：收工

1. 改了程式就先照 `/verify` 驗收過。
2. 這次 Wei 說的決定、回饋、點子，還沒寫進文件的先寫：回饋進 `FEEDBACK.md`（填部門和狀態），定案的設計進對應部門的 `CLAUDE.md`，新專案的點子用 `/idea`。
3. `node .claude/studio/integrate.mjs --check`，沒過先修。
4. commit（一行繁體中文，寫 Wei 看得懂的改動）、push 到自己的分支、開 PR，把驗收結果寫進說明。沒做完就開草稿 PR，寫做到哪。
   - 雲端沒有 `gh pr create`，改用 `gh api repos/<帳號>/<repo>/pulls -f title='…' -f head='<分支>' -f base='<整合分支>' -f body='…'`，草稿加 `-F draft=true`。
5. 等檢查結果。通過會自動合併；沒過就照 PR 留言修。
6. **回報總部**：跑 `node .claude/studio/report.mjs --now`，照它印出來的寫進大地圖一次。沒有工具或寫不進去就跳過，在回報裡提一句。
7. 回報 Wei，5 行以內：做了什麼、測過什麼、整合了沒。不要列選項問她；細節用了什麼預設，寫一句就好。公開專案要上線，等她說「可以發佈」。

最後建議她開新對話再做下一件事：舊對話會讓之後每一則訊息都更花額度。
