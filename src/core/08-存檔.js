/* ============ persistence (IndexedDB, stays on this device) ============ */
let dbp = null;
function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('此瀏覽器不支援 IndexedDB'));
    const q = indexedDB.open('gongsi-ledger', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  return dbp;
}
/* iOS 有時會在 App 進背景後切斷 IndexedDB 連線：失敗、中斷或卡住都當成失敗，重新連線再試一次 */
function idbOnce(fn, ms = 6000) {
  return openDB().then(db => new Promise((res, rej) => {
    const tm = setTimeout(() => rej(new Error('IndexedDB 沒有回應')), ms);
    try { fn(db, v => { clearTimeout(tm); res(v); }, e => { clearTimeout(tm); rej(e || new Error('IndexedDB 失敗')); }); }
    catch (e) { clearTimeout(tm); rej(e); }
  }));
}
async function idbRetry(fn) {
  try { return await idbOnce(fn); }
  catch (e) { try { (await dbp).close(); } catch (_) {} dbp = null; return idbOnce(fn); }
}
function idbGet(k) {
  return idbRetry((db, ok, bad) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
}
function idbSet(k, v) {
  return idbRetry((db, ok, bad) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => ok(); tx.onerror = () => bad(tx.error); tx.onabort = () => bad(tx.error || new Error('寫入被中斷')); });
}
async function idbDel(k) {
  const db = await openDB();
  return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
async function idbClear() {
  const db = await openDB();
  return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').clear(); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
/* receipt photos live in IndexedDB as Blobs under img:<id> */
const delPhotos = ids => Promise.all((ids || []).map(id => idbDel('img:' + id).catch(() => {})));
const photoURLs = new Map();
async function photoURL(id) {
  if (photoURLs.has(id)) return photoURLs.get(id);
  const b = await idbGet('img:' + id).catch(() => null);
  if (!b) return null;
  const u = URL.createObjectURL(b); photoURLs.set(id, u); return u;
}
async function compressImage(file) {
  let img;
  try { img = await createImageBitmap(file); }
  catch (_) { img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); }); }
  const max = 1600, w0 = img.width, h0 = img.height, k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.75));
}
function viewPhoto(id) {
  const box = h('div', { class: 'photo-view', onclick: () => box.remove() }, h('button', { class: 'icon-btn', style: { position: 'absolute', top: 'calc(var(--safe-t) + 10px)', right: '12px', color: '#fff' }, 'aria-label': '關閉', text: '✕' }));
  photoURL(id).then(u => { if (u) box.append(h('img', { src: u, alt: '憑證（點一下放大）', onclick: e => { e.stopPropagation(); box.classList.toggle('zoomed'); } })); });
  document.body.append(box);
}
let saveT = null, chain = Promise.resolve(), readOnly = false;
function save() { if (readOnly) return; clearTimeout(saveT); saveT = setTimeout(flush, 150); if (CLOUD.ready) cloudSchedule(); }
/* 每次存檔都先同步寫一份到 localStorage（App 被滑掉也來得及），再寫 IndexedDB；打開時用比較新的那份 */
function flush() {
  clearTimeout(saveT); saveT = null;
  if (readOnly || !S) return chain;
  S.savedAt = Date.now();
  const snap = JSON.stringify(S);
  let mirrored = false;
  try { localStorage.setItem('gongsi-state', snap); mirrored = true; } catch (_) { try { localStorage.removeItem('gongsi-state'); } catch (__) {} }
  chain = chain.then(() => idbSet('state', snap)).catch(e => {
    console.error(e); if (!mirrored) toast('儲存失敗：' + (e && e.message || e) + '，請先匯出備份');
  });
  return chain;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && saveT) flush();
  if (document.visibilityState === 'hidden' && CLOUD.ready && cloudOn() && (S.savedAt || 0) > (CLOUD.cfg.lastSaved || 0)) cloudUpload();   // 切到背景：馬上上傳
  if (document.visibilityState === 'visible' && S) { reindex(); if (runRecurring() + runAnnual()) render({ keep: true }); autoQuotes(5); checkUpdate(); }
});
/* 有新版本時在畫面上方出現「更新」按鈕（不用把 App 整個關掉） */
let lastUpdCheck = 0;
async function checkUpdate(manual) {
  if (!location.protocol.startsWith('http') || (!manual && Date.now() - lastUpdCheck < 60e3)) return;
  lastUpdCheck = Date.now();
  try {
    const r = await fetch('sw.js?nocache=' + Date.now(), { cache: 'no-store' });
    const m = (await r.text()).match(/VERSION = 'gongsi-v([\d.]+)'/);
    if (m && m[1] !== APP_VERSION) showUpdate(m[1]); else if (manual) toast(`已經是最新版 v${APP_VERSION}`);
  } catch (e) { if (manual) toast('連不上網路，等一下再試'); }
}
function showUpdate(v) {
  if ($('#upd')) return;
  document.body.append(h('button', { id: 'upd', type: 'button', onclick: async () => {
    $('#upd').textContent = '更新中…';
    try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (_) {}
    location.reload();
  } }, `有新版本 v${v}，點這裡更新`));
}
/* 打開 App（或切回來）就更新股價；太頻繁的不重抓 */
function autoQuotes(minutes) {
  if (!S || !S.holdings.length || navigator.onLine === false || U.quoting) return;
  if (Date.now() - (S.settings.quoteAt || 0) > minutes * 60e3) setTimeout(() => refreshQuotes(false), 400);
}
window.addEventListener('pagehide', () => { if (saveT) flush(); });
let persistAsked = false;
function requestPersist() {
  if (persistAsked || !navigator.storage || !navigator.storage.persist) return;
  persistAsked = true;
  navigator.storage.persisted().then(p => { if (!p) navigator.storage.persist(); }).catch(() => {});
}

