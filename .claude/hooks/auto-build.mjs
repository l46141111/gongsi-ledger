#!/usr/bin/env node
// PostToolUse（Edit／Write）：改了 src/ 底下的檔案，就自動重新建置 index.html。
// 成功時不輸出任何東西（不佔對話空間）；失敗才把一行錯誤交給 Claude。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
let raw = ''; process.stdin.on('data', d => raw += d).on('end', () => {
  let input = {}; try { input = JSON.parse(raw); } catch { process.exit(0); }
  const file = input.tool_input?.file_path; if (!file) process.exit(0);
  const proj = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const rel = path.relative(proj, path.resolve(proj, file)).split(path.sep).join('/');
  if (!rel.startsWith('src/') || !fs.existsSync(path.join(proj, 'src', 'parts.json')) || !fs.existsSync(path.join(proj, 'tools', 'build.mjs'))) process.exit(0);
  try { execFileSync(process.execPath, [path.join(proj, 'tools', 'build.mjs')], { cwd: proj, stdio: ['ignore', 'ignore', 'pipe'] }); process.exit(0); }
  catch (e) { console.error('自動建置失敗：' + String(e.stderr || e.message).trim().split('\n')[0]); process.exit(2); }
});
