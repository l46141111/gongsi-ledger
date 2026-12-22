/* ============ 雲端自動備份：存到 Wei 自己的 GitHub 私人 repo ============
   上傳前用「雲端密碼」加密（PBKDF2 → AES-GCM），GitHub 上只看得到亂碼。
   金鑰、密碼產生的加密鑰匙只存在這支手機的 IndexedDB（cloud:*），不會進備份檔或 public repo。
   記帳改動後約 30 秒上傳一次；App 切到背景時馬上上傳。每次上傳是一個 commit，GitHub 會留著每個版本。 */
const CLOUD_FILE = 'ledger.json', CLOUD_ITER = 310000;
const CLOUD = { cfg: null, key: null, timer: null, busy: false, ready: false };
const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
async function cloudDeriveKey(pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function zipBytes(u8, unzip) {
  const Cls = unzip ? window.DecompressionStream : window.CompressionStream;
  if (!Cls) return null;
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new Cls('gzip'))).arrayBuffer());
}
async function cloudSeal(key, salt, iter, obj) {
  let bytes = new TextEncoder().encode(JSON.stringify(obj)), gz = false;
  try { const z = await zipBytes(bytes); if (z) { bytes = z; gz = true; } } catch (_) { /* 沒有壓縮也可以 */ }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return JSON.stringify({ app: 'gongsi-ledger', kind: 'cloud', v: 1, at: new Date().toISOString(), kdf: { name: 'PBKDF2-SHA256', iter, salt: b64e(salt) }, enc: 'AES-GCM', gz, iv: b64e(iv), data: b64e(ct) });
}
async function cloudOpen(text, pass, key) {
  const f = JSON.parse(text);
  if (!f || f.kind !== 'cloud' || !f.data) throw new Error('這不是公私分明的雲端備份');
  const k = key || await cloudDeriveKey(pass, b64d(f.kdf.salt), f.kdf.iter);
  let bytes;
  try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(f.iv) }, k, b64d(f.data))); }
  catch (_) { const e = new Error('雲端密碼不對'); e.badPass = true; throw e; }
  if (f.gz) bytes = await zipBytes(bytes, true);
  return { obj: JSON.parse(new TextDecoder().decode(bytes)), file: f, key: k };
}
async function cloudSealBlob(key, blob) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array(await blob.arrayBuffer())));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function cloudOpenBlob(key, u8) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, key, u8.subarray(12));
  return new Blob([pt], { type: 'image/jpeg' });
}
async function gh(cfg, method, path, body, accept, bin) {
  const r = await fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`, {
    method, cache: 'no-store',
    headers: Object.assign({ Authorization: `Bearer ${cfg.token}`, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined });
  if (accept && accept.includes('raw') && r.ok) return bin ? new Uint8Array(await r.arrayBuffer()) : r.text();
  const j = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(ghError(r.status, j)); e.status = r.status; throw e; }
  return j;
}
function ghError(status, j) {
  if (status === 401) return 'GitHub 金鑰失效或過期，請建一組新的';
  if (status === 403) return 'GitHub 金鑰沒有寫入這個 repo 的權限（Contents 要選 Read and write）';
  if (status === 404) return '找不到這個 repo，或金鑰沒有開放這個 repo';
  if (status === 409 || status === 422) return '雲端的檔案被別的裝置改過';
  return (j && j.message) || `GitHub 回應 ${status}`;
}
async function cloudSaveCfg() { if (CLOUD.cfg) await idbSet('cloud:cfg', CLOUD.cfg).catch(e => console.warn(e)); }
async function cloudLoad() {
  try { CLOUD.cfg = await idbGet('cloud:cfg') || null; CLOUD.key = await idbGet('cloud:key') || null; } catch (_) { CLOUD.cfg = null; }
  CLOUD.ready = true;
  if (cloudOn() && (S.savedAt || 0) > (CLOUD.cfg.lastSaved || 0)) cloudSchedule(5000);   // 上次關掉前還沒上傳的
}
const cloudOn = () => !!(CLOUD.cfg && CLOUD.cfg.on && CLOUD.key && CLOUD.cfg.token && !CLOUD.cfg.conflict);
function cloudSchedule(ms = 30000) {
  if (!cloudOn() || readOnly) return;
  clearTimeout(CLOUD.timer);
  const gap = Math.max(ms, 60000 - (Date.now() - (CLOUD.cfg.lastTry || 0)));   // 最快一分鐘一次
  CLOUD.timer = setTimeout(() => cloudUpload(), gap);
}
async function cloudUpload(o = {}) {
  const cfg = CLOUD.cfg;
  if (!cfg || !CLOUD.key || CLOUD.busy || readOnly || !S) return false;
  if (!o.force && (!cloudOn() || (S.savedAt || 0) <= (cfg.lastSaved || 0))) return false;
  if (navigator.onLine === false) { cfg.lastErr = '沒有網路，連上後會自動上傳'; return false; }
  CLOUD.busy = true; clearTimeout(CLOUD.timer); cfg.lastTry = Date.now();
  try {
    await flush();
    const savedAt = S.savedAt;
    const text = await cloudSeal(CLOUD.key, b64d(cfg.salt), cfg.iter, { state: S });
    const body = { message: `備份 ${new Date().toLocaleString('zh-TW', { hour12: false })}`, content: b64e(new TextEncoder().encode(text)) };
    if (cfg.lastSha) body.sha = cfg.lastSha;
    let r;
    try { r = await gh(cfg, 'PUT', '/contents/' + CLOUD_FILE, body); }
    catch (e) {
      if (e.status === 409 || e.status === 422) { cfg.conflict = true; cfg.lastErr = '雲端的備份被別支手機改過，自動上傳先暫停'; await cloudSaveCfg(); return false; }
      throw e;
    }
    cfg.lastSha = r.content.sha; cfg.lastAt = Date.now(); cfg.lastSaved = savedAt; cfg.lastErr = null; cfg.lastBytes = text.length;
    await cloudSaveCfg();
    await cloudPhotos();
    if (o.manual) toast('已上傳到雲端');
    if (U.page === 'backup' || (U.tab === 'settings' && !U.page)) render({ keep: true });
    return true;
  } catch (e) {
    cfg.lastErr = e.message || String(e); await cloudSaveCfg();
    if (o.manual || !cfg.errShown) { cfg.errShown = true; toast('雲端備份失敗：' + cfg.lastErr); }
    return false;
  } finally { CLOUD.busy = false; if (cloudOn() && (S.savedAt || 0) > (cfg.lastSaved || 0)) cloudSchedule(); }
}
/* 照片另外存成 photos/<id>.bin（加密），每張只傳一次 */
async function cloudPhotos() {
  const cfg = CLOUD.cfg; cfg.sent = cfg.sent || {};
  const ids = [...new Set(S.txns.flatMap(t => t.photos || []))].filter(id => !cfg.sent[id]).slice(0, 15);
  for (const id of ids) {
    const b = await idbGet('img:' + id).catch(() => null); if (!b) continue;
    const u8 = await cloudSealBlob(CLOUD.key, b);
    try { await gh(cfg, 'PUT', `/contents/photos/${encodeURIComponent(id)}.bin`, { message: '憑證照片', content: b64e(u8) }); }
    catch (e) { if (e.status !== 422) throw e; }   // 422：已經傳過了
    cfg.sent[id] = 1; await cloudSaveCfg();
  }
}
async function cloudDownload(cfg) {
  const meta = await gh(cfg, 'GET', '/contents/' + CLOUD_FILE).catch(e => { if (e.status === 404) return null; throw e; });
  if (!meta) return null;
  const text = await gh(cfg, 'GET', '/contents/' + CLOUD_FILE, null, 'application/vnd.github.raw+json');
  return { text, sha: meta.sha };
}
async function cloudRestore(pass) {
  const cfg = CLOUD.cfg;
  const got = await cloudDownload(cfg);
  if (!got) throw new Error('雲端還沒有備份');
  const { obj, file, key } = await cloudOpen(got.text, pass, pass ? null : CLOUD.key);
  const st = obj.state;
  if (!st || !Array.isArray(st.txns) || !Array.isArray(st.accounts)) throw new Error('雲端備份的內容讀不懂');
  if (!confirm(`雲端備份是 ${new Date(file.at).toLocaleString('zh-TW')} 的，有 ${st.txns.length} 筆記錄。還原會取代這支手機上的 ${S.txns.length} 筆（目前的會先存一份快照），確定？`)) return false;
  await snapshot('雲端還原前');
  let miss = 0;
  for (const id of new Set(st.txns.flatMap(t => t.photos || []))) {
    if (await idbGet('img:' + id).catch(() => null)) continue;
    try {
      const u8 = await gh(cfg, 'GET', `/contents/photos/${encodeURIComponent(id)}.bin`, null, 'application/vnd.github.raw+json', true);
      await idbSet('img:' + id, await cloudOpenBlob(key, u8)); cfg.sent = cfg.sent || {}; cfg.sent[id] = 1;
    } catch (_) { miss++; }
  }
  CLOUD.key = key; await idbSet('cloud:key', key);
  cfg.salt = file.kdf.salt; cfg.iter = file.kdf.iter; cfg.lastSha = got.sha; cfg.conflict = false; cfg.lastErr = null;
  S = keepLock(migrate(st)); reindex(); await flush(); cfg.lastSaved = S.savedAt; cfg.lastAt = Date.now(); await cloudSaveCfg();
  photoURLs.clear(); render(); toast(miss ? `已從雲端還原，${miss} 張照片沒抓到` : '已從雲端還原');
  return true;
}
function cloudStatusText() {
  const c = CLOUD.cfg;
  if (!c || !c.token) return '還沒設定，改動後自動加密存到你的 GitHub';
  if (c.conflict) return '⚠️ 暫停：雲端被別支手機改過';
  if (!c.on) return '已暫停';
  if (!CLOUD.key) return '⚠️ 要重新輸入雲端密碼';
  if (c.lastErr) return '⚠️ ' + c.lastErr;
  if (c.expires && c.expires <= addDays(todayStr(), 14)) return `⚠️ GitHub 金鑰 ${c.expires} 到期，請換新的`;
  return c.lastAt ? `已開啟，上次上傳 ${new Date(c.lastAt).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : '已開啟，還沒上傳過';
}
function editCloud() {
  const c = CLOUD.cfg || {};
  const inp = (val, ph, type) => h('input', { type: type || 'text', value: val || '', placeholder: ph || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const owner = inp(c.owner, '你的 GitHub 帳號，例如 l46141111');
  const repo = inp(c.repo || 'gongsi-ledger-backup', 'gongsi-ledger-backup');
  const token = inp(c.token ? '••••••••' : '', 'github_pat_ 開頭的金鑰', 'password');
  const exp = inp(c.expires || addDays(todayStr(), 365), '', 'date');
  const pass1 = inp('', '至少 8 個字，自己記得住', 'password'), pass2 = inp('', '再輸入一次', 'password');
  const msg = h('div', { class: 'small', style: { marginTop: '6px' } });
  const steps = h('details', { class: 'note small', open: c.token ? null : true },
    h('summary', { text: '第一次設定：在 GitHub 要做的兩件事' }),
    h('ol', { style: { paddingLeft: '18px', margin: '6px 0' } },
      h('li', { text: '建一個私人 repo：GitHub 右上角「＋」→ New repository，名稱填 gongsi-ledger-backup，選 Private，按 Create repository。' }),
      h('li', { text: '建一組只能寫這個 repo 的金鑰：頭像 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token。Expiration 選 1 年；Repository access 選 Only select repositories，挑 gongsi-ledger-backup；Permissions 加 Contents，選 Read and write。產生後複製 github_pat_ 開頭的金鑰貼到下面。' }),
      h('li', { text: '雲端密碼是你自己設的，用來加密；換手機還原時要用。忘記就打不開雲端備份，請記在安全的地方。' })));
  const on = h('input', { type: 'checkbox', checked: c.on !== false });
  const body = h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: '記帳改動後大約 30 秒，自動把加密過的資料存到你自己的 GitHub 私人 repo（含憑證照片），每個版本都留著。GitHub 上只看得到亂碼。' }),
    steps,
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: 'GitHub 帳號' }), owner), h('label', { class: 'field' }, h('span', { text: 'repo 名稱' }), repo)),
    h('label', { class: 'field' }, h('span', { text: 'GitHub 金鑰' }), token),
    h('label', { class: 'field' }, h('span', { text: '金鑰到期日（快到期會提醒）' }), exp),
    CLOUD.key && c.token ? null : h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '雲端密碼' }), pass1), h('label', { class: 'field' }, h('span', { text: '再輸入一次' }), pass2)),
    c.token ? h('label', { class: 'li', style: { padding: '8px 0' } }, on, h('span', { class: 'grow', text: '自動上傳' })) : null,
    msg,
    h('div', { class: 'row-btns', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: async e => {
        const btn = e.currentTarget; btn.disabled = true; msg.textContent = '連線到 GitHub…';
        try { await cloudSetup({ owner: owner.value.trim(), repo: repo.value.trim(), token: token.value.trim() === '••••••••' ? c.token : token.value.trim(), expires: exp.value || null, on: on.checked, pass1: pass1.value, pass2: pass2.value }, msg); }
        catch (err) { msg.textContent = '⚠️ ' + err.message; }
        finally { btn.disabled = false; }
      }, text: c.token ? '儲存' : '開啟雲端備份' }),
      c.token ? h('button', { class: 'btn', onclick: () => cloudUpload({ force: true, manual: true }), text: '現在上傳' }) : null),
    c.token ? h('div', { class: 'row-btns', style: { marginTop: '8px' } },
      h('button', { class: 'btn', onclick: async () => {
        let pass = null;
        if (!CLOUD.key) { pass = prompt('輸入雲端密碼'); if (!pass) return; }
        try { if (await cloudRestore(pass)) closeSheet(); } catch (err) { toast('還原失敗：' + err.message); }
      }, text: '從雲端還原' }),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm('關閉雲端備份並從這支手機刪掉金鑰？GitHub 上已經存的備份不會刪。')) return;
        await idbDel('cloud:cfg').catch(() => {}); await idbDel('cloud:key').catch(() => {}); CLOUD.cfg = null; CLOUD.key = null; closeSheet(); render({ keep: true }); toast('已關閉雲端備份');
      }, text: '關閉並刪除金鑰' })) : null,
    c.conflict ? h('div', { class: 'card', style: { marginTop: '10px' } },
      h('p', { class: 'note small alert', style: { marginTop: 0 }, text: '雲端的備份在別的地方被改過（可能是另一支手機）。選一個：' }),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn', onclick: async () => { let pass = null; if (!CLOUD.key) { pass = prompt('輸入雲端密碼'); if (!pass) return; } try { if (await cloudRestore(pass)) closeSheet(); } catch (err) { toast(err.message); } }, text: '用雲端的取代這支手機' }),
        h('button', { class: 'btn', onclick: async () => { const got = await cloudDownload(c).catch(() => null); c.lastSha = got ? got.sha : null; c.conflict = false; await cloudSaveCfg(); await cloudUpload({ force: true, manual: true }); closeSheet(); render({ keep: true }); }, text: '用這支手機的蓋過去' })),
      h('p', { class: 'note small', style: { marginBottom: 0 }, text: '蓋過去時 GitHub 還是會留著舊版本，需要時可以找回。' })) : null,
    c.lastAt ? h('p', { class: 'note small', text: cloudStatusText() + (c.lastBytes ? `（${(c.lastBytes / 1048576).toFixed(2)} MB）` : '') }) : null);
  openSheet('雲端自動備份', body, { tall: true });
}
async function cloudSetup(x, msg) {
  if (!/^[A-Za-z0-9-]{1,39}$/.test(x.owner)) throw new Error('GitHub 帳號格式不對');
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(x.repo)) throw new Error('repo 名稱格式不對');
  if (!x.token || x.token.length < 20) throw new Error('請貼上 GitHub 金鑰');
  const needPass = !(CLOUD.key && CLOUD.cfg && CLOUD.cfg.token);
  if (needPass) { if (x.pass1.length < 8) throw new Error('雲端密碼至少 8 個字'); if (x.pass1 !== x.pass2) throw new Error('兩次雲端密碼不一樣'); }
  const cfg = Object.assign({}, CLOUD.cfg || {}, { owner: x.owner, repo: x.repo, token: x.token, expires: x.expires, on: x.on !== false });
  const info = await gh(cfg, 'GET', '');
  if (!info.private) throw new Error('這個 repo 是公開的，請改成 Private 再設定');
  if (info.permissions && info.permissions.push === false) throw new Error('這個帳號不能寫入這個 repo');
  const changedRepo = !CLOUD.cfg || CLOUD.cfg.owner !== x.owner || CLOUD.cfg.repo !== x.repo;
  if (changedRepo) { cfg.lastSha = null; cfg.sent = {}; cfg.conflict = false; }
  let key = needPass || changedRepo ? null : CLOUD.key;
  if (!key) {
    if (!x.pass1) throw new Error('換了 repo，請輸入雲端密碼');
    msg.textContent = '檢查雲端有沒有舊的備份…';
    const got = await cloudDownload(cfg);
    if (got) {   // 已經有備份（換手機、重裝）：用同一組密碼，並問要用哪一份
      const r = await cloudOpen(got.text, x.pass1).catch(e => { if (e.badPass) throw new Error('雲端已經有備份，但雲端密碼跟它的不同'); throw e; });
      key = r.key; cfg.salt = r.file.kdf.salt; cfg.iter = r.file.kdf.iter; cfg.lastSha = got.sha;
      CLOUD.cfg = cfg; CLOUD.key = key; await idbSet('cloud:key', key); await cloudSaveCfg();
      const n = (r.obj.state && r.obj.state.txns || []).length;
      if (confirm(`雲端已經有 ${new Date(r.file.at).toLocaleString('zh-TW')} 的備份（${n} 筆）。\n按「確定」用雲端的還原這支手機；按「取消」用這支手機的資料蓋過去（GitHub 會留著舊版本）。`)) {
        closeSheet(); await cloudRestore(x.pass1); return;
      }
    } else {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      key = await cloudDeriveKey(x.pass1, salt, CLOUD_ITER); cfg.salt = b64e(salt); cfg.iter = CLOUD_ITER;
    }
  }
  CLOUD.cfg = cfg; CLOUD.key = key; cfg.lastErr = null; cfg.errShown = false;
  await idbSet('cloud:key', key); await cloudSaveCfg();
  msg.textContent = '上傳中…';
  const ok = await cloudUpload({ force: true });
  if (!ok) throw new Error(cfg.lastErr || '上傳失敗');
  closeSheet(); render({ keep: true }); toast('雲端備份已開啟，之後改動會自動上傳');
}

/* ============ boot ============ */
$('#fab').addEventListener('click', () => openEditor(null));
$('#fab').replaceChildren(icon('plus'), h('span', { text: '記一筆' }));
async function boot() {
  let fromIdb = null, idbFailed = false, fromLs = null;
  try { fromIdb = await idbGet('state'); } catch (e) { console.warn(e); idbFailed = true; }
  try { fromLs = localStorage.getItem('gongsi-state'); } catch (_) {}
  const parse = r => { try { return r ? JSON.parse(r) : null; } catch (_) { return null; } };
  const a = parse(fromIdb), b = parse(fromLs);
  const pick = a && b ? ((b.savedAt || 0) > (a.savedAt || 0) ? b : a) : (a || b);
  if (!pick && idbFailed) {
    // 讀不到資料但不確定是不是空的：不要用空白資料蓋掉，先唯讀
    readOnly = true; S = defaultState();
    setTimeout(() => toast('資料讀取失敗，請把 App 滑掉再打開；在那之前記的不會存'), 400);
  } else {
    try { S = pick ? migrate(pick) : defaultState(); } catch (e) { console.error(e); readOnly = true; S = defaultState(); setTimeout(() => toast('資料讀取失敗，請把 App 滑掉再打開'), 400); }
  }
  if (!readOnly && pick && (pick.txns || []).length) {
    const raw = pick === a ? fromIdb : fromLs;   // 還沒被新版改過的原始資料
    idbGet('app:ver').then(async v => { if (v !== APP_VERSION && await snapshot(`更新到 v${APP_VERSION} 前`, false, raw)) await idbSet('app:ver', APP_VERSION); }).catch(e => console.warn(e));
  }
  if (!readOnly && pick && pick === b && a !== b) save();   // localStorage 的比較新：補寫回 IndexedDB
  reindex();
  const f0 = fiscalOf(todayStr()); U.period.y = f0.y; U.period.m = f0.m; U.year = f0.y;
  const pre = readOnly ? null : JSON.stringify(S);   // 打開 App 時自動記帳、補算之前的樣子，存成當天的快照
  const usN = () => S.txns.filter(t => t.dcaEst && t.dcaEst.us).length, us0 = usN();
  runRecurring();
  runAnnual();
  if (settleDCA()) save();
  if (!readOnly && usN() > us0) snapshot('美股定期定額補算前', false, pre);
  autoSettleZero();
  render();
  autoQuotes(0);
  setTimeout(checkUpdate, 1500);
  if (!readOnly) { cloudLoad().then(() => { if (U.tab === 'settings') render({ keep: true }); }); setTimeout(() => dailySnapshot(pre), 3000); }
  if (S.settings.lock) showLock();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('有新版本，關掉再打開 App 就會更新'); });
      });
    }).catch(e => console.warn('SW', e));
  }
}
window.__gongsi = { get S() { return S; }, U, render, CLOUD, cloudSetup, cloudUpload, cloudRestore, cloudLoad, snapshot, snapList, restoreSnapshot, dcaStrays, linkDCASheet, idbGet, idbSet, editCloud, viewBackup, dailySnapshot, cardOwed: a => { reindex(); return cardOwed(a); }, annualNext, evalExpr, parseCSV, parseDateStr, flush, applyVenture: a => { reindex(); applyVenture(a); }, ventureStats: a => { reindex(); return ventureStats(a); }, settlement: () => { reindex(); return settlement(); }, cashFlow: r => { reindex(); return cashFlow(r); }, forecast: d => { reindex(); return forecast(d); }, runAnnual: () => { reindex(); return runAnnual(); }, holdingStats: x => { reindex(); return holdingStats(x); }, applyDCA, refreshQuotes, runRecurring, settleDCA, dcaLabel, migrate, openEditor, editHolding, openTaxReport, taxData: y => { reindex(); return taxData(y); }, instPlan, printReport, taxReportEl, editOrder, openPayout, orderRefund, orderPayDate, orderState, dcaUSCalc, dcaUSRule, parseEinv, einvMatch };
boot();
})();
