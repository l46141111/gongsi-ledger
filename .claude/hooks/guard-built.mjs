#!/usr/bin/env node
// PreToolUse（Edit／Write）：擋住直接改「建置產物」。
// 拆成模組的專案，index.html 是 src/ 接出來的；artifact-build/、dist/ 也是產物。改了會被下次建置蓋掉。
import fs from 'node:fs';
import path from 'node:path';
let raw = ''; process.stdin.on('data', d => raw += d).on('end', () => {
  let input = {}; try { input = JSON.parse(raw); } catch { process.exit(0); }
  const file = input.tool_input?.file_path; if (!file) process.exit(0);
  const proj = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const rel = path.relative(proj, path.resolve(proj, file)).split(path.sep).join('/');
  if (/^(artifact-build|dist)\//.test(rel)) {
    console.error(`${rel} 是建置產物，不要直接改。請改原始碼後重新建置。`); process.exit(2);
  }
  const mf = path.join(proj, 'src', 'parts.json');
  if (fs.existsSync(mf)) {
    const out = JSON.parse(fs.readFileSync(mf, 'utf8')).output;
    if (rel === out) { console.error(`${out} 是從 src/ 接出來的，不要直接改。請改 src/ 底下對應的檔案（清單見 src/parts.json），存檔後會自動重新建置。`); process.exit(2); }
  }
  process.exit(0);
});
