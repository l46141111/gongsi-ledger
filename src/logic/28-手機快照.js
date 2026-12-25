/* ============ 手機裡的自動快照 ============
   每天第一次打開、還原、套用修正檔、補算、清除之前，先把整份資料存一份在這支手機（IndexedDB 的 snap:*）。
   照片不另外複製：快照還原後，已經刪掉的照片不會回來。 */
const SNAP_KEEP = { daily: 7, other: 8 };
async function snapList() { const x = await idbGet('snap:index').catch(() => null); return Array.isArray(x) ? x : []; }
let snapQ = Promise.resolve();   // 一份一份存：同時存兩份會互相蓋掉清單
function snapshot(reason, daily, pre) {
  if (readOnly || !S) return Promise.resolve(null);
  const json = pre || JSON.stringify(S), n = pre ? JSON.parse(pre).txns.length : S.txns.length, at = Date.now(), key = 'snap:' + at + '-' + uid();   // 先同步存下現在的樣子：呼叫的地方接著就會改資料
  return snapQ = snapQ.then(() => snapWrite(key, json, { key, at, reason, n, daily: !!daily }));
}
async function snapWrite(key, json, item) {
  try {
    await idbSet(key, json);
    const idx = [item, ...(await snapList())];
    const keep = [], drop = []; let d = 0, o = 0;
    for (const x of idx) ((x.daily ? ++d <= SNAP_KEEP.daily : ++o <= SNAP_KEEP.other) ? keep : drop).push(x);
    await idbSet('snap:index', keep);
    for (const x of drop) await idbDel(x.key).catch(() => {});
    return key;
  } catch (e) { console.warn('snapshot', e); return null; }
}
async function dailySnapshot(pre) {
  if (readOnly || !S || !S.txns.length) return;
  const td = todayStr(), idx = await snapList();
  if (!idx.some(x => x.daily && ds(new Date(x.at)) === td)) await snapshot('每天自動', true, pre);
}
const keepLock = next => { next.settings.lock = (S && S.settings.lock) || null; return next; };   // App 鎖跟著這支手機走：還原舊資料不會把舊密碼帶回來（不然忘記密碼的人還原後又被鎖住）
async function restoreSnapshot(x) {
  const raw = await idbGet(x.key).catch(() => null);
  if (!raw) return toast('這份快照讀不到了');
  const st = JSON.parse(raw);
  if (!confirm(`還原成 ${new Date(x.at).toLocaleString('zh-TW')} 的快照（${st.txns.length} 筆記錄）？目前的資料會先另存一份快照，之後還可以改回來。`)) return;
  await snapshot('還原快照前');
  abNewSlot();
  S = keepMail(keepLock(migrate(st))); reindex(); await flush(); render(); toast('已還原快照');
}
async function snapCard() {
  const idx = await snapList();
  const box = h('section', { class: 'card' },
    h('h2', { text: '手機裡的自動快照' }),
    h('p', { class: 'note', text: '每天第一次打開 App，以及還原、套用修正檔、補算、清除資料之前，會自動在這支手機留一份快照。手機壞掉或 App 被刪掉時快照也會不見，所以還是要記得備份。' }));
  if (!idx.length) box.append(h('div', { class: 'small muted', text: '還沒有快照。' }));
  else box.append(h('div', { class: 'list' }, idx.map(x => h('div', { class: 'li' },
    h('span', { class: 'grow' }, h('div', { text: new Date(x.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '　' + x.reason }), h('div', { class: 'small muted', text: `${x.n} 筆記錄` })),
    h('button', { class: 'btn sm', onclick: () => restoreSnapshot(x), text: '還原' }),
    h('button', { class: 'btn sm danger', 'aria-label': '刪除這份快照', onclick: async () => {
      if (!confirm('刪除這份快照？')) return;
      await idbDel(x.key).catch(() => {}); await idbSet('snap:index', (await snapList()).filter(y => y.key !== x.key)); render({ keep: true });
    }, text: '刪除' })))));
  return box;
}
/* 列出 IndexedDB 的 key；清除資料時用來保留快照 */
function idbKeys() {
  return idbRetry((db, ok, bad) => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => ok(q.result || []); q.onerror = () => bad(q.error); });
}
async function idbClearExcept(keepPrefixes) {
  const keys = await idbKeys();
  for (const k of keys) if (!keepPrefixes.some(p => String(k).startsWith(p))) await idbDel(k);
}

