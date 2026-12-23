#!/usr/bin/env node
// SessionStart：開工時給 Claude 一段很短的專案現況（10 行以內），省得它自己去讀一堆檔案。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const proj = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const git = (...a) => { try { return execFileSync('git', ['-C', proj, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const out = [];
// 先跟 GitHub 對齊：停在整合分支又沒有沒存的修改，就自動更新到最新；沒網路就跳過
let base = 'main'; try { base = JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'studio', 'config.json'), 'utf8')).base; } catch { /* 沒有設定就用 main */ }
try {
  execFileSync('git', ['-C', proj, 'fetch', '-q', '--prune', 'origin'], { stdio: 'ignore', timeout: 15000 });
  const now = git('branch', '--show-current'), behind = +git('rev-list', '--count', `HEAD..origin/${base}`) || 0;
  if (behind && now === base && !git('status', '--porcelain')) out.push(git('merge', '--ff-only', `origin/${base}`) ? `已自動更新到最新（${behind} 個新 commit）` : `落後 ${behind} 個 commit，但這裡有還沒推的 commit，要先整合`);
  else if (behind) out.push(`${base} 有 ${behind} 個新 commit，動手前先 git merge origin/${base}`);
  const wait = git('for-each-ref', `--no-merged=origin/${base}`, '--sort=-committerdate', '--format=%(refname:lstrip=3)（%(committerdate:short)）', 'refs/remotes/origin/claude/').split('\n').filter(Boolean);
  if (wait.length) out.push(`還沒整合的部門分支 ${wait.length} 個：${wait.slice(0, 5).join('、')}`);
} catch { out.push('連不上 GitHub，現況可能不是最新的'); }
const fbPath = path.join(proj, 'FEEDBACK.md');
if (fs.existsSync(fbPath)) {
  const md = fs.readFileSync(fbPath, 'utf8');
  const n = re => (md.match(re) || []).length;
  const open = md.split('\n').filter(l => /^\|/.test(l) && /\|\s*(待決定|還要改|做了・等 ?(?:你驗|Wei [玩用驗]))[^|]*\|/.test(l)).map(l => l.split('|').map(c => c.trim()).filter(Boolean)).slice(0, 4);
  out.push(`FEEDBACK.md：沒做 ${n(/\|\s*沒做\s*\|/g)}、還要改 ${n(/\|\s*還要改\s*\|/g)}、等 Wei 玩 ${n(/\|\s*做了・等 ?(?:你驗|Wei [玩用驗])[^|]*\|/g)}、待決定 ${n(/\|\s*待決定\s*\|/g)}`);
  for (const c of open) {
    const st = c.find(x => /待決定|還要改|做了・等/.test(x));
    out.push(`  - ${st.split('（')[0]}：${(c.find(x => x !== st && x.length > 12) || c[1] || '').slice(0, 60)}`);
  }
  if (/狀態不明/.test(md)) out.push('  - 還有「搬家時狀態不明」的項目：先跟 Wei 對過再動那些功能');
}
const last = git('log', '-1', '--format=%ad %s', '--date=short'); if (last) out.push(`最近 commit：${last}`);
const dirty = git('status', '--porcelain'); if (dirty) out.push(`有 ${dirty.split('\n').length} 個檔案改了還沒 commit`);
if (fs.existsSync(path.join(proj, 'src', 'parts.json'))) out.push('這個專案已拆成模組：改 src/，index.html 會自動重建；不要讀或改 index.html。');
if (out.length) console.log('【專案現況】\n' + out.join('\n'));
// 記下開工時的樣子；做完有變，Stop hook 會自動回報總部的大地圖
try { execFileSync(process.execPath, [path.join(proj, '.claude', 'studio', 'report.mjs'), '--start'], { stdio: 'ignore', timeout: 40000 }); } catch { /* 不影響開工 */ }
