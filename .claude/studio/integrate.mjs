#!/usr/bin/env node
// 整合程式：把部門分支合併進整合分支、重建產物、跑檢查。每個專案都一樣，原檔在 dev-hub/studio/shared/，不要在專案裡改。
//   node .claude/studio/integrate.mjs --check       只建置和檢查現在的檔案（收工之前先跑這個）
//   node .claude/studio/integrate.mjs <分支> …      在電腦上把分支合併進目前的分支（不會 push）
//   node .claude/studio/integrate.mjs --branch      GitHub Actions 用：把寫了「[收工]」的分支合併並推上去
//   node .claude/studio/integrate.mjs --base        GitHub Actions 用：有人直接推到整合分支時檢查
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'));
const args = process.argv.slice(2);

class Stop extends Error { constructor(kind, detail, fix) { super(kind); Object.assign(this, { kind, detail, fix }); } }
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).trim();
const tryGit = (...a) => { try { return { ok: true, out: git(...a) }; } catch (e) { return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }; } };
const lines = s => s.split('\n').filter(Boolean);
const isGen = f => cfg.generated.includes(f);
const tail = (s, n = 30) => s.trim().split('\n').slice(-n).join('\n').slice(-3000);

/* 設定裡的指令：開頭寫 python 的，換成這台電腦上找得到的那一個 */
const PY = ['python3', 'py', 'python'].find(c => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);
function run(cmd, kind) {
  const c = cmd.replace(/^python /, `${PY || 'python3'} `);
  console.log(`▶ ${c}`);
  const r = spawnSync(c, { cwd: ROOT, shell: true, encoding: 'utf8', maxBuffer: 1 << 28 });
  const out = (r.stdout || '') + (r.stderr || '');
  if (r.status !== 0) { console.log(tail(out)); throw new Stop(kind, `\`${cmd}\`\n\n\`\`\`\n${tail(out)}\n\`\`\``, '照上面的訊息修好，再推一次。'); }
}
const build = () => cfg.build.forEach(c => run(c, '建置失敗'));
const check = () => { run('node .claude/studio/lint.mjs', '檔案檢查沒過'); cfg.check.forEach(c => run(c, '測試沒過')); };
const setup = () => (cfg.setup || []).forEach(c => run(c, '環境準備失敗'));

/* 合併一個分支。產物（index.html 這類）衝突不用管，重建就好；原始碼衝突才停下來 */
function merge(ref, msg) {
  if (git('rev-list', '--count', `HEAD..${ref}`) === '0') return false;
  const base = git('merge-base', 'HEAD', ref);
  const changed = lines(git('-c', 'core.quotepath=false', 'diff', '--name-only', base, ref));
  const gen = changed.filter(isGen), src = changed.filter(f => f.startsWith('src/') && !isGen(f));
  if (gen.length && !src.length && fs.existsSync(path.join(ROOT, 'src', 'parts.json')))
    throw new Stop('改到建置產物了', gen.map(f => `- \`${f}\``).join('\n'), '這些檔案是從 `src/` 接出來的，直接改會被蓋掉。請改 `src/` 對應的檔案（看 `src/MAP.md`）。');
  const r = tryGit('merge', '--no-ff', '--no-commit', ref);
  if (!r.ok) {
    const bad = lines(git('-c', 'core.quotepath=false', 'diff', '--name-only', '--diff-filter=U'));
    if (!bad.length) { tryGit('merge', '--abort'); throw new Stop('合併失敗', '```\n' + tail(r.out) + '\n```', ''); }
    const real = bad.filter(f => !isGen(f));
    if (real.length) { tryGit('merge', '--abort'); throw new Stop('跟整合分支衝突', real.map(f => `- \`${f}\``).join('\n'), `在這個分支執行 \`git fetch origin && git merge origin/${cfg.base}\`，兩邊的改動都留下來，再推一次。`); }
    for (const f of bad) { if (!tryGit('checkout', '--ours', '--', f).ok) tryGit('rm', '-q', '--cached', '--', f); else git('add', '--', f); }
  }
  build(); check();
  for (const f of cfg.generated) if (fs.existsSync(path.join(ROOT, f))) tryGit('add', '--', f);
  git('commit', '-q', '-m', msg);
  return true;
}

/* ---------- GitHub Actions ----------
   不開 PR、不留言、不開 issue：每一樣都會寄信給 Wei。結果只寫在那次執行的摘要；沒過就讓那次執行顯示失敗。 */
const bot = () => { git('config', 'user.name', 'github-actions[bot]'); git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'); };
const say = body => { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY || '/dev/null', body + '\n'); console.log(body); };
const report = e => `**❌ ${e.kind}**\n\n${e.detail || ''}\n\n${e.fix || ''}`;
const guard = f => { try { f(); } catch (e) { if (!(e instanceof Stop)) throw e; say(report(e)); process.exit(1); } };

function branch() {
  const { BRANCH, MESSAGE } = process.env, base = cfg.base;
  const title = (MESSAGE || BRANCH).split('\n')[0].replaceAll('[收工]', '').trim() || BRANCH;
  bot(); setup();
  for (let i = 1; ; i++) {
    git('fetch', '-q', 'origin', `+refs/heads/${base}:refs/remotes/origin/${base}`, `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`);
    git('reset', '-q', '--hard', `origin/${base}`);
    if (!merge(`origin/${BRANCH}`, `整合：${title}`)) { say('沒有新的內容要整合。'); break; }
    const p = tryGit('push', 'origin', `HEAD:refs/heads/${base}`);
    if (p.ok) { say(`**✅ 檢查通過，已經整合進 \`${base}\`**${cfg.publish ? '\n\n這是公開專案，還沒有上線。Wei 說「可以發佈」之後才會合併到 `main`。' : ''}`); break; }
    if (i === 4) throw new Stop('推不上去', '```\n' + tail(p.out) + '\n```', '可能同時有很多分支在整合，重新執行這次檢查就好。');
    console.log('整合分支剛好有別人推了新的，重來一次');
  }
  // 收掉用完的分支；剛好又推了新的，就留著
  if (tryGit('rev-parse', `origin/${BRANCH}`).out === tryGit('ls-remote', 'origin', `refs/heads/${BRANCH}`).out.split('\t')[0]) tryGit('push', 'origin', '--delete', BRANCH);
}

function base() {
  bot(); setup(); build();
  const stale = lines(git('-c', 'core.quotepath=false', 'diff', '--name-only')).filter(isGen);
  check();
  if (stale.length) { git('add', '--', ...stale); git('commit', '-q', '-m', '自動重建產物'); tryGit('push', 'origin', `HEAD:refs/heads/${cfg.base}`); say(`產物不是最新的，已自動重建：${stale.join('、')}`); }
  say(`**✅ \`${cfg.base}\` 檢查通過**`);
}

try {
  if (args[0] === '--branch') guard(branch);
  else if (args[0] === '--base') guard(base);
  else if (args[0] === '--check') { build(); check(); console.log('✓ 可以收工了'); }
  else if (args.length) for (const b of args) console.log(merge(b, `整合：${b}`) ? `✓ ${b} 已合併` : `－ ${b} 沒有新的內容`);
  else console.log('用法：--check，或接要合併的分支名稱');
} catch (e) { if (!(e instanceof Stop)) throw e; console.error(`✗ ${e.kind}\n${e.detail || ''}\n${e.fix || ''}`); process.exit(1); }
