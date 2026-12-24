#!/usr/bin/env node
// 專案進度：算出一個專案現在的狀況和「在等 Wei 的事」，並自動回報給總部的大地圖。原檔在 dev-hub/studio/shared/，不要在專案裡改。
//   總部的 dashboard.mjs 用 projectReport()／hubReport() 算全部專案
//   每個專案的 Claude Code 用 hook 跑它（不用排程）：
//     --start  開工時記下現在的樣子
//     --stop   每一輪做完時比一次；有變才請 Claude 把報告檔寫進大地圖的資料庫，沒變就安靜結束
//     --now    收工（/wrap）時用：不管有沒有變都做一份報告檔，印出要寫到哪裡。Projects 和部分雲端對話不跑 hooks，靠的是這個；跑過之後 --stop 不會再重複回報
// 只讀檔案和 git 紀錄，不改專案。報告檔由工具直接上傳，內容不經過對話，幾乎不花額度。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const STATUSES = ['沒做', '做了・等你玩', '待決定', '驗過', '決定不做'];

// ---------- 讀 markdown 表格 ----------
export function tables(md) {
  const out = []; let cur = null; let section = '';
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^#{1,6}\s/.test(line)) section = line.replace(/^#+\s*/, '');
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (!cur) cur = { section, header: cells, rows: [] };
      else if (cells.every(c => /^:?-{2,}:?$/.test(c) || c === '')) continue;
      else cur.rows.push(cells);
    } else if (cur) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out;
}
const col = (header, re) => header.findIndex(h => re.test(h));
const normStatus = s => {
  const t = (s || '').replace(/\s/g, '');
  if (/做了一部分/.test(t)) return '沒做';
  if (/等你[驗玩]|做了/.test(t)) return '做了・等你玩';
  if (/待決定/.test(t)) return '待決定';
  if (/決定不做/.test(t)) return '決定不做';
  if (/驗過/.test(t)) return '驗過';
  if (/改方向/.test(t)) return '決定不做';
  if (/沒做|還要改/.test(t)) return '沒做';
  return '';
};
export const clip = (s, n = 70) => { s = (s || '').replace(/\*\*/g, '').replace(/`/g, ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// 沒有「部門」欄的清單（遠古水族箱）用段落標題分部門
const deptOf = s => /玩法|收入|晶洞|閘門/.test(s) ? '企劃' : /美術/.test(s) ? '美術' : /文字|介面|劇情/.test(s) ? '文字' : /真實|考據/.test(s) ? '考據' : /技術|存檔/.test(s) ? '技術' : /發布|上架/.test(s) ? '發布' : '未分類';

// G：6 個大組；own：這個專案自己的部門。清單裡寫大組名稱的，算進這個專案負責那一塊的部門
function readFeedback(md, G, own) {
  const names = new Set([...own.map(d => d.id), ...G]), home = n => (own.find(d => d.id === n) || own.find(d => d.group === n) || { id: n }).id;
  const res = { exists: md !== null, items: [], gates: [], unclear: [] };
  if (!res.exists) return res;
  for (const t of tables(md)) {
    const iS = col(t.header, /狀態/), iW = col(t.header, /Wei|說的|回饋|內容/), iD = col(t.header, /部門|類別/), iDate = col(t.header, /日期|版本/);
    const iSys = col(t.header, /系統/), iGate = col(t.header, /關卡|關/);
    if (iS >= 0 && iW >= 0) {
      for (const r of t.rows) {
        const status = normStatus(r[iS]);
        if (!status || !r[iW] || /^（.*建立/.test(r[iDate] || '')) continue;
        res.items.push({ date: r[iDate] || '', text: r[iW], status, dept: home((iD >= 0 && names.has(r[iD])) ? r[iD] : deptOf(t.section)), how: r[col(t.header, /處理/)] || '' });
      }
    } else if (iSys >= 0 && iGate >= 0) {
      for (const r of t.rows) if (r[iSys] && !/待填/.test(r[iSys])) res.gates.push({ system: r[iSys], gate: r[iGate] || '', note: r[col(t.header, /備註/)] || '' });
    }
  }
  // 「待決定」段落用條列寫的題目（退潮之城）
  const q = md.match(/##[^\n]*待決定[^\n]*\n([\s\S]*?)(\n## |\s*$)/);
  if (q) for (const l of q[1].split(/\r?\n/)) if (/^\s*(-|\d+\.)\s+\*\*/.test(l)) res.items.push({ date: '', text: l.replace(/^\s*(-|\d+\.)\s+/, ''), status: '待決定', dept: home('企劃'), how: '' });
  // 「狀態不明」段落：搬家時留下、還沒跟 Wei 對過的項目
  const m = md.match(/##[^\n]*狀態不明[^\n]*\n([\s\S]*?)(\n## |\s*$)/);
  if (m) res.unclear = m[1].split(/\r?\n/).filter(l => /^\s*-\s+/.test(l)).map(l => l.replace(/^\s*-\s+/, ''));
  return res;
}

function git(dir, ...a) { try { return execFileSync('git', ['-C', dir, '-c', 'core.quotepath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } }

function biggestFile(dir) {
  let best = { file: '', bytes: 0 };
  const skip = new Set(['.git', 'node_modules', 'src', 'dist', 'artifact-build', 'fonts', 'icons', 'assets']);
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js|mjs|css)$/.test(e.name)) { const b = fs.statSync(p).size; if (b > best.bytes) best = { file: path.relative(dir, p), bytes: b }; }
    }
  };
  walk(dir); return best;
}

/* FEEDBACK.md 的內容。merged：把這個分支和 GitHub 上最新的整合分支合起來看，免得兩個分支同時做時，舊的蓋掉新的 */
function feedback(dir, base, merged) {
  const f = path.join(dir, 'FEEDBACK.md'); if (!fs.existsSync(f)) return null;
  if (merged && !git(dir, 'status', '--porcelain', '--', 'FEEDBACK.md')) {
    let tree = ''; try { tree = execFileSync('git', ['-C', dir, 'merge-tree', '--write-tree', `origin/${base}`, 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { tree = String(e.stdout || ''); }   // 有衝突時結果一樣讀得到
    const md = /^[0-9a-f]{40}/.test(tree) && git(dir, 'show', `${tree.slice(0, 40)}:FEEDBACK.md`);
    if (md) return md.replace(/^(<{7}|={7}|>{7}).*\n/gm, '');
  }
  return fs.readFileSync(f, 'utf8');
}

const key = (...a) => createHash('sha1').update(a.join('|')).digest('hex').slice(0, 12);
const PLAY = ['都沒問題', '有地方要改'], CHECK = ['有做到', '還沒做到', '不要了', '不確定，請 Claude 去查'];
const MORE = /要改|寫在下面|疊住|糊掉|給截圖/;                               // 選了這種，會再問一句補充
function quiz(i) {
  const all = `${i.text} ${i.how}`, m = all.match(/^(.*?)(?:問：(.+?))?\s*選項：(.+)$/s);
  if (!m) return { text: i.text, ctx: i.how, options: [] };
  const dup = m[2] && i.text.includes(m[2].trim()) ? m[1].replace(i.text, '') : m[1], own = clip(dup.replace(/\s+/g, ' ').trim(), 400);   // 問題跟原話一樣就不重複寫
  return { text: m[2] ? m[2].trim() : i.text, ctx: own, options: m[3].split('｜').map(o => o.trim().replace(/。$/, '')).filter(Boolean).map(o => ({ t: o.replace(/（建議）/, ''), best: /（建議）/.test(o), more: MORE.test(o) })) };
}
const asker = (p, list) => (kind, text, extra = {}) => list.push({ key: key(p.id, kind, text), id: p.id, project: p.name, kind, text, ...extra });

/* 一個專案：回傳 { project, need } */
export function projectReport(p, dir, { owner, departments, merged = false }) {
  const G = departments, own = p.departments || [], groupOf = d => (own.find(o => o.id === d) || { group: d }).group, today = new Date(), needWei = [], ask0 = asker(p, needWei), ask = (_, ...a) => ask0(...a);
  const r = { ...p, found: fs.existsSync(dir), flags: [] };
  if (!r.found) { r.flags.push({ level: 'warn', text: `電腦上找不到資料夾 ${p.id}：先跑 sync-all.ps1` }); return { project: r, need: [] }; }
  const fb = readFeedback(feedback(dir, p.base, merged), G, own);
  r.feedback = fb;
  r.counts = Object.fromEntries(STATUSES.map(s => [s, fb.items.filter(i => i.status === s).length]));
  r.counts['待對'] = fb.unclear.length;
  // byDept：這個專案自己的部門；byGroup：換算成 6 個大組，大地圖把全部專案加總時用
  const count = (keys, of) => Object.fromEntries([...new Set(keys)].map(k => [k, Object.fromEntries(['沒做', '做了・等你玩', '待決定'].map(s => [s, fb.items.filter(i => of(i.dept) === k && i.status === s).length]))]));
  r.byDept = count([...(own.length ? own.map(d => d.id) : G), ...fb.items.map(i => i.dept), '未分類'], d => d);
  r.byGroup = count([...G, '未分類'], groupOf);
  // git
  const last = git(dir, 'log', '-1', '--format=%ad|%s', '--date=short');
  if (last) { const [d, ...s] = last.split('|'); r.lastCommit = { date: d, subject: s.join('|') }; r.daysSince = Math.round((today - new Date(d)) / 86400000); }
  r.commits14 = Number(git(dir, 'rev-list', '--count', '--since=14.days', 'HEAD') || 0);
  r.branch = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD') || '';
  const dirty = git(dir, 'status', '--porcelain'); r.uncommitted = dirty ? dirty.split('\n').filter(Boolean).length : 0;
  const ahead = git(dir, 'rev-list', '--count', 'HEAD', '--not', '--remotes=origin'); r.unpushed = ahead ? Number(ahead) : 0;
  // 整合狀況
  const base = `origin/${p.base || 'main'}`;
  const wait = (git(dir, 'for-each-ref', `--no-merged=${base}`, '--sort=committerdate', '--format=%(refname:lstrip=3)|%(committerdate:short)', 'refs/remotes/origin/claude/') || '').split('\n').filter(Boolean).map(l => l.split('|'));
  for (const [b, d] of wait) { const n = Math.round((today - new Date(d)) / 86400000); r.flags.push({ level: n >= 2 ? 'warn' : 'info', text: `部門分支 ${b} 還沒整合${n >= 2 ? `，停了 ${n} 天` : ''}` }); }
  if (p.publish) {   // 只算玩家看得到的改動；說明檔、流程檔不算
    const files = (git(dir, 'diff', '--name-only', 'origin/main', base) || '').split('\n').filter(f => f && !/^(\.claude|\.github|src|tools|scripts)\/|\.md$|^\.git/.test(f));
    r.pending = files.length;
  }
  const gh = q => { try { return JSON.parse(execFileSync('gh', ['api', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 })); } catch { return []; } };
  if (gh(`repos/${owner}/${p.id}/actions/workflows/studio.yml/runs?branch=${p.base || 'main'}&status=completed&per_page=1`).workflow_runs?.[0]?.conclusion === 'failure') r.flags.push({ level: 'danger', text: `${p.base || 'main'} 檢查沒過` });
  // 結構
  r.split = fs.existsSync(path.join(dir, 'src', 'parts.json'));
  r.big = biggestFile(dir);
  if (r.split) {  // 拆過的專案：看 src/ 裡最大的程式檔（不算 assets 裡的內嵌字型）
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'src', 'parts.json'), 'utf8'));
    r.big = m.parts.filter(f => !f.startsWith('assets/')).map(f => ({ file: 'src/' + f, bytes: fs.statSync(path.join(dir, 'src', f)).size })).sort((a, b) => b.bytes - a.bytes)[0] || r.big;
    r.parts = m.parts.length;
  }
  const cm = path.join(dir, 'CLAUDE.md'); r.claudeLines = fs.existsSync(cm) ? fs.readFileSync(cm, 'utf8').split('\n').length : 0;
  const cmText = fs.existsSync(cm) ? fs.readFileSync(cm, 'utf8') : '';
  // 警示（由重到輕）
  if (/原始碼還沒進來/.test(cmText) && !fs.existsSync(path.join(dir, 'src'))) r.flags.push({ level: 'danger', text: '原始碼不在 repo：只有建置後的壓縮檔，舊雲端工作區過期就找不回來' });
  if (r.uncommitted) r.flags.push({ level: 'warn', text: `${r.uncommitted} 個檔案改了還沒 commit（換電腦前要處理）` });
  if (r.unpushed) r.flags.push({ level: 'warn', text: `${r.unpushed} 個 commit 還沒推上 GitHub` });
  if (!r.split && r.big.bytes > 150 * 1024) r.flags.push({ level: 'info', text: `${r.big.file} 有 ${(r.big.bytes / 1024).toFixed(0)} KB，還沒拆模組：每次改都要讀很大的檔` });
  if (r.claudeLines > 200) r.flags.push({ level: 'info', text: `CLAUDE.md ${r.claudeLines} 行，超過建議的 200 行` });
  if (!p.deploy) r.flags.push({ level: 'info', text: '還沒有放置地點，手機上不能用' });
  if (fb.unclear.length) r.flags.push({ level: 'info', text: `${fb.unclear.length} 項搬家時狀態不明，要跟你對一次` });
  if (fb.items.some(i => i.dept === '未分類')) r.flags.push({ level: 'info', text: 'FEEDBACK.md 有幾列沒寫是哪個部門' });
  p = r;
  for (const f of p.flags.filter(f => f.level === 'danger')) ask(p, '緊急', f.text, { options: [{ t: '請 Claude 去修', best: true }, { t: '先不管' }] });
  if (p.pending) ask(p, '可以發佈', '有做好、還沒上線的改動，要發佈嗎？', { ctx: '先玩過或用過再決定。發佈之後，所有人看到的就是新版。', options: [{ t: '可以發佈' }, { t: '先不要' }] });
  for (const i of p.feedback.items.filter(i => i.status === '待決定')) { const q = quiz(i); ask(p, '待決定', q.text, { dept: i.dept, group: groupOf(i.dept), ctx: q.ctx, options: q.options }); }
  const made = p.feedback.items.filter(i => i.status === '做了・等你玩');
  if (made.length) ask(p, '等你玩', `做好了 ${made.length} 件，${p.type === 'game' ? '玩' : '用'}起來怎麼樣？`, { list: made.map(i => clip(i.text, 120)), options: PLAY.map(t => ({ t, more: MORE.test(t) })) });
  for (const u of p.feedback.unclear) ask(p, '待對', u, { ctx: '搬家時不確定做到了沒有。', options: CHECK.map(t => ({ t })) });
  return { project: r, need: needWei };
}

/* 總部自己：PROJECTS.md 的點子池，和「現在在等什麼」的編號清單 */
export function hubReport(hub, dir) {
  const f = path.join(dir, 'PROJECTS.md'), md = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '', need = [], ask = asker(hub, need); let ideas = [];
  for (const t of tables(md)) if (/點子/.test(t.section)) ideas = t.rows.filter(r => r.some(c => c)).map(r => ({ date: r[0], idea: r[1], note: r[2] || '' }));
  for (const l of ((md.match(/## 現在在等什麼\s*\n([\s\S]*?)\n## /) || [])[1] || '').split(/\r?\n/)) {
    const m = l.match(/^\d+\.\s+\*\*(.+?)\*\*[：:]?\s*(.*)$/); if (!m) continue;
    const q = quiz({ text: m[1], how: m[2] }), link = (m[2].match(/https:\/\/[\w./-]+/) || [])[0] || '';
    ask('要你動手', m[1], { ctx: q.ctx.replace(m[1], '').replace(/（?https:\/\/[\w./-]+）?/g, '').trim(), link, options: q.options.map(o => ({ ...o, done: /^(做好|修好)了$/.test(o.t), more: /卡住/.test(o.t) })) });
  }
  return { ideas, need };
}

/* 大地圖只需要數字和題目，整份清單不用傳 */
export const slim = ({ ci, feedback, setup, visibility, goal, branch, uncommitted, unpushed, director, helpers, example, ...p }) => ({ ...p, flags: p.flags.filter(f => !/還沒 commit|還沒推上/.test(f.text) && !(f.level === 'info' && /部門分支/.test(f.text))), feedback: { gates: feedback?.gates || [] } });   // 只跟這台電腦有關的不報

/* ---------- 自動回報（hook） ---------- */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const HERE = path.dirname(fileURLToPath(import.meta.url)), dir = path.resolve(HERE, '..', '..'), mode = process.argv[2];
  try { main(HERE, dir, mode); } catch (e) { if (mode === '--print') throw e; }        // 回報失敗不能擋到正在做的事
}
function main(HERE, dir, mode) {
  let input = {}; if (mode === '--stop') { try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { /* 沒有輸入 */ } if (input.stop_hook_active) return; }
  const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8')), me = cfg.me, mark = path.join(HERE, '.reported.json'), file = path.join(HERE, 'hub-report.json');
  let last = {}; try { last = JSON.parse(fs.readFileSync(mark, 'utf8')); } catch { /* 第一次 */ }
  if (mode === '--start' && last.hash) return;                                          // 上次收工後才整合的，留到這次第一輪一起回報
  const fb = path.join(dir, me.type === 'hub' ? 'PROJECTS.md' : 'FEEDBACK.md'), quick = () => [git(dir, 'rev-parse', 'HEAD', `origin/${cfg.base}`), fs.existsSync(fb) ? fs.statSync(fb).mtimeMs : 0].join('|');
  if (mode === '--stop' && last.quick === quick()) return;                              // 什麼都沒動：不連網，馬上結束
  if (mode === '--stop' || mode === '--now') { try { execFileSync('git', ['-C', dir, 'fetch', '-q', 'origin', cfg.base], { stdio: 'ignore', timeout: 15000 }); } catch { /* 沒網路就用手上的 */ } }
  const at = new Date().toISOString();
  const doc = me.type === 'hub' ? { id: me.id, name: me.name, at, ...hubReport(me, dir) } : (({ project, need }) => ({ id: me.id, name: me.name, at, project: slim(project), need }))(projectReport({ ...me, base: cfg.base, publish: cfg.publish }, dir, { owner: cfg.owner, departments: cfg.groups, merged: true }));
  const { at: _, ...same } = doc; if (same.project) same.project = { ...same.project, daysSince: 0, commits14: 0 };
  const now = createHash('sha1').update(JSON.stringify(same)).digest('hex');
  if (mode === '--print') { console.log(JSON.stringify(doc, null, 1)); return; }
  fs.writeFileSync(mark, JSON.stringify({ hash: now, quick: quick(), at }));
  if (mode !== '--now' && (mode === '--start' || last.hash === now)) return;
  fs.writeFileSync(file, JSON.stringify(doc));
  const id = `${me.id}.${Date.now().toString(36)}`;
  const how = `用 Artifact 工具：action "write_db"、db_op "set"、url "${cfg.map}"、collection "reports"、doc_id "${id}"、file_path "${file.split(path.sep).join('/')}"。
沒有 Artifact 工具就用 claude-artifacts 的 db_write_files：slug "${cfg.map}"，files [{op:"set", path:"reports/${id}", file_path 同上}]。兩個都沒有，或寫入失敗，就跳過，不要重試，也不要改用別的方法。`;
  console.log(mode === '--now' ? how : JSON.stringify({ decision: 'block', reason: `【自動回報總部】這個專案的進度有變，把報告寫進大地圖一次就好，寫完直接結束，不用跟 Wei 說。\n${how}` }));
}
