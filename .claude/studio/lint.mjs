#!/usr/bin/env node
// 每個專案都適用的檔案檢查：合併記號、JSON、程式語法、太大的檔案。原檔在 dev-hub/studio/shared/。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const files = [...new Set(git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean))].filter(f => fs.existsSync(f) && fs.statSync(f).isFile());
const split = fs.existsSync('src/parts.json');   // 拆開的 src/*.js 是片段，單獨看不是完整的程式
const bad = [], py = [];
for (const f of files) {
  const size = fs.statSync(f).size;
  if (size > 50 * 1048576) bad.push(`${f}：${Math.round(size / 1048576)} MB，太大了，不要放進 git`);
  if (!/\.(m?js|json|jsonl|py|md|css|html|ya?ml|txt|ps1)$/.test(f) || size > 20 * 1048576) continue;
  const t = fs.readFileSync(f, 'utf8');
  if (/^<{7} |^>{7} /m.test(t)) bad.push(`${f}：還有沒解完的合併記號（<<<<<<<）`);
  try {
    if (f.endsWith('.json')) JSON.parse(t.replace(/^\uFEFF/, ''));
    if (f.endsWith('.jsonl')) t.split('\n').filter(l => l.trim()).forEach((l, i) => { try { JSON.parse(l); } catch (e) { throw new Error(`第 ${i + 1} 行 ${e.message}`); } });
  } catch (e) { bad.push(`${f}：JSON 壞了，${e.message.slice(0, 120)}`); }
  if (f.endsWith('.mjs') || (/^(sw|core|views|forms|main)\.js$/.test(f) && !split)) { const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }); if (r.status) bad.push(`${f}：${r.stderr.trim().split('\n').slice(0, 4).join(' ').slice(0, 200)}`); }
  if (f.endsWith('.py')) py.push(f);
  if (/(^|\/)FEEDBACK\.md$/.test(f)) for (const l of t.split('\n')) if (/^\|/.test(l) && /\|\s*待決定[^|]*\|/.test(l) && !/選項：[^｜|]+｜/.test(l)) bad.push(`FEEDBACK.md：「待決定」的這一列沒有選項，總部的大地圖變不成按鈕。處理欄最後加上「問：…？選項：甲（建議）｜乙」：${l.slice(0, 60)}…`);
}
// 每個部門都要有自己的規矩，而且根目錄 CLAUDE.md 的「部門」要列得到；少了就派不出去
const conf = '.claude/studio/config.json';
if (fs.existsSync(conf)) for (const d of JSON.parse(fs.readFileSync(conf, 'utf8')).me?.departments || []) {
  const f = `.claude/agents/${d.id}.md`, t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  if (!new RegExp(`^---\\nname: ${d.id}\\ndescription: .+\\n`).test(t.replace(/\r\n/g, '\n'))) bad.push(`${f}：每個部門都要有這一份，開頭寫 name 和 description`);
  if (!new RegExp(`^\\| (\\*\\*)?${d.id}(\\*\\*)? \\|`, 'm').test(fs.readFileSync('CLAUDE.md', 'utf8'))) bad.push(`CLAUDE.md 的「部門」少了「${d.id}」`);
}
const PY = ['python3', 'py', 'python'].find(c => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);
if (py.length && PY) {
  const r = spawnSync(PY, ['-c', 'import ast,sys\nfor f in sys.argv[1:]:\n  try: ast.parse(open(f,encoding="utf-8-sig").read())\n  except SyntaxError as e: print(f"{f}：第 {e.lineno} 行 {e.msg}")', ...py], { encoding: 'utf8' });
  bad.push(...r.stdout.split('\n').filter(Boolean));
}
if (bad.length) { console.error(bad.map(b => '✗ ' + b).join('\n')); process.exit(1); }
console.log(`✓ ${files.length} 個檔案檢查通過`);
