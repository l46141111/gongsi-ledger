#!/usr/bin/env node
// SessionStart：開工時給 Claude 一段很短的專案現況（10 行以內），省得它自己去讀一堆檔案。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const proj = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const git = (...a) => { try { return execFileSync('git', ['-C', proj, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const out = [];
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
