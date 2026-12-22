#!/usr/bin/env node
// 建置：照 src/parts.json 的順序把 src/ 底下的小檔接回一個檔（通常是 index.html）。
//   node tools/build.mjs           接回去，寫出 index.html
//   node tools/build.mjs --check   不寫檔，只檢查 index.html 是不是跟 src/ 一致（不一致就回傳錯誤）
// 建置時會順便更新 src/MAP.md：每個小檔多大、裡面有哪些段落。找東西先看那一份，不用打開檔案猜。
// 輸出只有一行，省得佔 Claude 的對話空間。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'src', 'parts.json');
if (!fs.existsSync(manifestPath)) { console.error('找不到 src/parts.json：這個專案還沒拆成模組。'); process.exit(1); }
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const missing = m.parts.filter(p => !fs.existsSync(path.join(root, 'src', p)));
if (missing.length) { console.error('src/parts.json 列了不存在的檔案：' + missing.join('、')); process.exit(1); }
const out = m.parts.map(p => fs.readFileSync(path.join(root, 'src', p), 'utf8')).join('');
const target = path.join(root, m.output);

if (process.argv.includes('--check')) {
  const cur = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (cur === out) { console.log(`✓ ${m.output} 跟 src/ 一致（${m.parts.length} 個檔）`); process.exit(0); }
  console.error(`✗ ${m.output} 跟 src/ 不一致：跑 node tools/build.mjs 重新建置。`); process.exit(1);
}
fs.writeFileSync(target, out, 'utf8');

// ---- src/MAP.md：從段落標題自動產生，不要手改 ----
const HEADER = /^\s*(\/\/|\/\*|<!--)\s*(=|─|-|#|【|■|━){2,}/;
const title = l => l.replace(/<!--|-->|\/\*|\*\/|\/\//g, '').replace(/[=─\-#■━【】|]+/g, ' ').trim().replace(/\s+/g, ' ');
const rows = m.parts.map(p => {
  const t = fs.readFileSync(path.join(root, 'src', p), 'utf8');
  const heads = p.startsWith('assets/') ? ['（內嵌資料，不要讀）'] : t.split('\n').filter(l => l.length < 400 && HEADER.test(l)).map(title).filter(Boolean).map(x => x.length > 32 ? x.slice(0, 32) + '…' : x);
  return `| ${p} | ${Math.max(1, Math.round(Buffer.byteLength(t) / 1024))} | ${heads.join('；')} |`;
});
fs.writeFileSync(path.join(root, 'src', 'MAP.md'), `# src/ 地圖（建置時自動產生，不要手改）\n\n照接回去的順序排。\n\n| 檔案 | KB | 裡面的段落 |\n| --- | --- | --- |\n${rows.join('\n')}\n`, 'utf8');
console.log(`✓ 已建置 ${m.output}（${(Buffer.byteLength(out) / 1024).toFixed(0)} KB，${m.parts.length} 個檔）`);
