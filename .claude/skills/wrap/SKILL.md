---
name: wrap
description: 收工：把這次的決定和回饋寫進文件、檢查、推上分支、開 PR，讓它自動整合。Wei 打 /wrap 或說「收工」「今天先這樣」時用。
---
# /wrap：收工

1. 這次 Wei 說的決定、回饋、點子，還沒寫進文件的先寫：回饋進 `FEEDBACK.md`（填部門和狀態），定案的設計進對應部門的 `CLAUDE.md`，新專案的點子用 `/idea`。量多就交給 doc-keeper。
2. `node .claude/studio/integrate.mjs --check`，沒過先修。
3. commit（一行繁體中文，寫 Wei 看得懂的改動）、push 到自己的分支、開 PR。沒做完就開草稿 PR，並在說明寫做到哪。
   - 雲端沒有 `gh pr create`，改用 `gh api repos/<帳號>/<repo>/pulls -f title='…' -f head='<分支>' -f base='<整合分支>' -f body='…'`，草稿加 `-F draft=true`。
4. 等檢查結果。通過會自動合併；沒過就照 PR 留言修。
5. 回報 5 行以內：做了什麼、整合了沒、要 Wei 決定的。公開專案要上線，等她說「可以發佈」。

最後建議她 `/clear` 再開始下一件事：舊對話會讓之後每一則訊息都更花額度。
