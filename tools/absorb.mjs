#!/usr/bin/env node
// 把「單一大檔」上的改動分回 src/ 的小檔。
// 什麼時候用：別的地方（Duet、舊分支、artifact）直接改了整個 index.html，而這個專案已經拆成小檔了。
//
//   node tools/absorb.mjs 新的index.html              # 預覽：哪些小檔會變
//   node tools/absorb.mjs 新的index.html --write      # 寫進 src/，並重新建置 index.html
//   node tools/absorb.mjs --from=origin/某分支 [--write]
//        從分支拿 index.html，先跟目前的版本做三方合併（兩邊的改動都留），再分回小檔。
//        兩邊改到同一段就停下來，不寫任何檔案。
//
// 保證：分完之後把小檔接回去，要跟新的大檔逐位元一樣才會寫。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const from = (args.find(a => a.startsWith('--from=')) || '').slice(7);
const file = args.find(a => !a.startsWith('--'));
const die = (msg, code = 1) => { console.error('✗ ' + msg); process.exit(code); };
if (!from && !file) die('用法：node tools/absorb.mjs <新的 index.html> [--write]，或 --from=<分支> [--write]');

const manifestPath = path.join(root, 'src', 'parts.json');
if (!fs.existsSync(manifestPath)) die('找不到 src/parts.json：這個專案還沒拆成模組。');
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const texts = m.parts.map(p => fs.readFileSync(path.join(root, 'src', p), 'utf8'));
const base = texts.join('');
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'absorb-'));
const put = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text, 'utf8'); return f; };

try {
  // ---- 1. 拿到新的大檔 ----
  let next;
  if (from) {
    let mb;
    try { mb = git('merge-base', 'HEAD', from).trim(); } catch { die(`找不到 ${from} 和目前分支的共同起點。先跑 git fetch。`); }
    const theirs = git('show', `${from}:${m.output}`), old = git('show', `${mb}:${m.output}`);
    const r = spawnSync('git', ['merge-file', '-p', put('ours', base), put('old', old), put('theirs', theirs)], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status > 0 && r.status < 128) die(`${from} 和目前的版本有 ${r.status} 處改到同一段，要先人工決定留哪一邊。沒有寫任何檔案。`, 2);
    if (r.status !== 0) die('三方合併失敗：' + r.stderr);
    next = r.stdout;
  } else next = fs.readFileSync(path.resolve(file), 'utf8');
  if (next === base) { console.log('✓ 沒有差別，不用做任何事。'); process.exit(0); }

  // ---- 2. 逐行比對，決定每一行屬於哪個小檔 ----
  const split = t => t.match(/[^\n]*\n|[^\n]+$/g) || [];
  const owner = []; texts.forEach((t, i) => { for (const _ of split(t)) owner.push(i); });
  const newLines = split(next);
  const d = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', '-U0', '--text', put('a', base), put('b', next)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const hunks = [...d.stdout.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map(h => ({ a: +h[1], b: h[2] === undefined ? 1 : +h[2], c: +h[3], d: h[4] === undefined ? 1 : +h[4] }));
  const out = texts.map(() => []), notes = [];
  let i = 0, j = 0; // i：舊檔的行；j：新檔的行
  for (const h of hunks) {
    const aStart = h.b === 0 ? h.a : h.a - 1; // 純新增時，a 是「接在第幾行後面」
    while (i < aStart) { out[owner[i]].push(newLines[j]); i++; j++; }
    const first = h.b ? owner[i] : owner[Math.max(0, i - 1)], last = h.b ? owner[i + h.b - 1] : first;
    for (let k = 0; k < h.d; k++) out[first].push(newLines[j++]);
    if (first !== last) notes.push(`第 ${h.c} 行附近的改動跨過 ${m.parts[first]} 和 ${m.parts[last]}，先放在前面那個檔`);
    else if (!h.b && i < owner.length && owner[i] !== first) notes.push(`第 ${h.c} 行新增的 ${h.d} 行剛好在兩個檔的交界，放在 ${m.parts[first]} 的最後面`);
    i += h.b;
  }
  while (i < owner.length) { out[owner[i]].push(newLines[j]); i++; j++; }

  // ---- 3. 驗證，再寫 ----
  const results = out.map(l => l.join(''));
  if (results.join('') !== next) die('分完接回去跟新的大檔不一樣，沒有寫任何檔案。', 3);
  const changed = results.map((t, k) => k).filter(k => results[k] !== texts[k]);
  console.log(`${hunks.length} 處改動 → ${changed.length} 個小檔（接回去逐位元一致）`);
  for (const k of changed) console.log(`  ${m.parts[k]}：${split(texts[k]).length} 行 → ${split(results[k]).length} 行${results[k] ? '' : '（變成空的）'}`);
  for (const n of notes) console.log('  ！' + n);
  if (!WRITE) { console.log('這是預覽。確認沒問題再加 --write。'); process.exit(0); }
  for (const k of changed) fs.writeFileSync(path.join(root, 'src', m.parts[k]), results[k], 'utf8');
  execFileSync(process.execPath, [path.join(root, 'tools', 'build.mjs')], { stdio: 'ignore' });
  console.log(`✓ 已寫進 src/ 並更新 ${m.output}`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
