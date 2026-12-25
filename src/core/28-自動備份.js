/* ============ 自動備份：連網就把加密過的帳存到 Wei 自己的備份空間 ============
   Wei 2026/12/25 要的：不想手按、不要 GitHub、不要花錢。空間的程式在 backup-space/。
   - 加密跟上鎖備份檔同一套（cloudSeal），密碼只留在手機；送出去的東西沒有密碼打不開。
   - 設定放在 IndexedDB 的 ab:cfg，不放進 S，也就不會跟著備份檔出去。
   - iPhone 不讓網頁 App 在背景跑：打開、記完帳、切走、恢復連線的時候備份。 */
const AB_KEY = 'ab:cfg', AB_WAIT = 15e3, AB_GAP = 60e3, AB_DAY = 864e5, AB_LATE = 3 * AB_DAY;
const AB_DEPLOY = 'https://deploy.workers.cloudflare.com/?url=https://github.com/l46141111/gongsi-ledger/tree/main/backup-space';
let AB = null, abReady = false, abTimer = null, abBusy = null, abBusyCfg = null, abBad = false, abMiss = false;   // abBad：設定讀不到；abMiss：這次打開後還沒備份成功過
const abErr = (code, msg) => Object.assign(new Error(msg), { code });
/* 所有連線都走這裡 */
async function abCall(cfg, method, path, body, meta) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 60e3);
  try {
    let r;
    try {
      r = await fetch(cfg.url + path, { method, body, signal: ctl.signal, cache: 'no-store', credentials: 'omit', headers: Object.assign({}, cfg.auth ? { Authorization: 'Bearer ' + cfg.auth } : {}, meta ? { 'X-Meta': JSON.stringify(meta) } : {}) });
    } catch (_) { throw abErr('net', '連不上備份空間，有網路時會再試'); }
    if (r.status === 401) throw abErr('auth', '備份密碼不對');
    if (r.status === 409) throw abErr('unclaimed', '備份空間是空的，要重新設定一次');
    if (r.status === 404) throw abErr('none', '備份空間裡找不到這個檔案');
    if (r.status === 413) throw abErr('big', '資料太大，備份空間放不下');
    if (r.status === 507) throw abErr('space', '備份空間滿了（免費 1GB），不會收費。先按「備份到 iPhone」存一份');
    if (r.status === 429) throw abErr('full', '今天的免費次數用完了，不會收費，明天會再試');
    if (!r.ok) throw abErr('server', `備份空間出錯（${r.status}）`);
    try { return new Uint8Array(await r.arrayBuffer()); } catch (_) { throw abErr('net', '連線斷了，有網路時會再試'); }
  } finally { clearTimeout(tm); }
}
const abJSON = async (...a) => { const u8 = await abCall(...a); try { return JSON.parse(new TextDecoder().decode(u8)); } catch (_) { throw abErr('server', '這個網址不是備份空間'); } };
const abHex = async u8 => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].map(b => b.toString(16).padStart(2, '0')).join('');
const abWait = ms => new Promise(r => setTimeout(r, ms));
async function abSave(cfg) { if (AB === cfg) await idbSet(AB_KEY, cfg); }   // 清除資料後，還在跑的備份不能把設定寫回來
async function abLoad() {
  for (const ms of [0, 2000, 8000]) {   // iOS 有時會一時讀不到，讀不到不等於沒設定過
    await abWait(ms);
    try { AB = (await idbGet(AB_KEY)) || null; abBad = false; break; } catch (e) { console.warn(e); abBad = true; }
  }
  abReady = true;
  if (U.tab === 'home' && !U.page && (AB || S.txns.length)) render({ keep: true });   // 提醒要等讀完設定才知道該不該出現
  if (AB) abBackup();
}
/* 加密用的鑰匙和進門用的通行碼用不同的鹽算出來，知道通行碼也推不出鑰匙 */
async function abKeys(pass, salt) {
  const s2 = new Uint8Array(salt.length + 4); s2.set(salt); s2.set([97, 117, 116, 104], salt.length);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: s2, iterations: CLOUD_ITER, hash: 'SHA-256' }, base, 256);
  return { key: await cloudDeriveKey(pass, salt, CLOUD_ITER), auth: b64e(new Uint8Array(bits)) };
}
function abNewPass() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', out = [];
  while (out.length < 16) for (const x of crypto.getRandomValues(new Uint8Array(24))) if (x < 248 && out.length < 16) out.push(abc[x % 31]);
  return out.join('').replace(/(.{4})(?=.)/g, '$1-');
}
function abURL(s) {
  s = String(s || '').trim(); if (!s) throw new Error('先貼上備份空間的網址');
  let u; try { u = new URL(/^https?:/i.test(s) ? s : 'https://' + s); } catch (_) { throw new Error('網址不對，再複製一次'); }
  if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1') throw new Error('網址要是 https 開頭');
  return u.origin;
}
async function abSealPhoto(cfg, blob) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cfg.key, await blob.arrayBuffer()));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function abOpenPhoto(cfg, u8) {
  return new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, cfg.key, u8.subarray(12))], { type: 'image/jpeg' });
}
async function abPut(cfg, path, bytes, meta) {
  const r = await abJSON(cfg, 'PUT', path, bytes, meta);
  if (r.sha !== await abHex(bytes)) throw abErr('server', '備份檢查沒有通過，會再試一次');
}
const abPhotoIds = () => [...new Set(S.txns.flatMap(t => t.photos || []))];
const abPhotosLeft = () => { const done = new Set(AB.photos); return abPhotoIds().filter(id => !done.has(id)).length; };
const abDirty = () => !!saveT || (S.savedAt || 0) !== AB.saved;
function abSoon() {   // 存檔之後呼叫：停手一下再備份，不要每按一次就傳一次
  if (!AB) return;
  clearTimeout(abTimer); abTimer = setTimeout(() => abBackup(), Math.max(AB_WAIT, AB.at + AB_GAP - Date.now()));
}
/* 還原或大改之後另存新的一份，不蓋掉今天稍早的備份 */
function abNewSlot() { if (AB) { AB.fresh = true; AB.pend = null; abSave(AB).catch(() => {}); } }
function abBackup(manual) {
  if (!AB || readOnly || !S || !S.txns.length) return Promise.resolve(false);   // 空的帳不上傳，免得蓋掉好的
  if (abBusy) return abBusyCfg === AB ? abBusy : abBusy.then(() => abBackup(manual));   // 剛換了空間：等舊的停下來再備份到新的
  if (!manual && navigator.onLine === false) { abMiss = true; return Promise.resolve(false); }
  clearTimeout(abTimer); abTimer = null;
  const cfg = abBusyCfg = AB;
  return abBusy = abRun(cfg, manual).then(() => { cfg.err = null; return true; }, e => { console.warn('自動備份', e); cfg.err = e.code ? e.message : '備份沒有成功，會再試'; return false; })
    .then(async ok => {
      abBusy = null;
      await abSave(cfg).catch(e => console.warn(e));
      if (AB === cfg) { if (ok ? abDirty() : navigator.onLine !== false) { clearTimeout(abTimer); abTimer = setTimeout(() => abBackup(), ok ? AB_GAP : 5 * 60e3); } const was = abLate(); abMiss = !ok; if (was !== abLate() && U.tab === 'home' && !U.page) render({ keep: true }); abRefresh(); }
      return ok;
    });
}
async function abRun(cfg, manual) {
  if (manual || abDirty() || Date.now() - cfg.at > AB_DAY) {
    if (saveT || !S.savedAt) await flush();
    if (AB !== cfg) return;
    const td = todayStr(), n = S.txns.length, saved = S.savedAt, at = Date.now();
    const sealing = cloudSeal(cfg.key, b64d(cfg.salt), CLOUD_ITER, { state: S });   // 馬上取下現在的樣子，跟上面的 n、saved 是同一刻
    let slot = cfg.slot;
    const fresh = !!(cfg.fresh || cfg.pend || !slot || !slot.startsWith(td) || n < cfg.n * 0.8);   // 筆數突然少很多：另存一份，舊的留著
    if (fresh) {   // 名字先記下來，斷線重試時用同一個，不會一直多出新的一份把舊的擠掉
      if (cfg.fresh || !cfg.pend || !cfg.pend.startsWith(td) || n < cfg.pendN * 0.8) cfg.pend = `${td}-${new Date(at).toTimeString().slice(0, 8).replace(/:/g, '')}`;
      slot = cfg.pend; cfg.pendN = n; cfg.fresh = false; await abSave(cfg);
    }
    const text = await sealing;
    await abPut(cfg, `/state/${slot}${fresh ? '?new' : ''}`, new TextEncoder().encode(text), { at, n });
    Object.assign(cfg, { slot, n, saved, at, pend: null }); await abSave(cfg);
  }
  const done = new Set(cfg.photos); let k = 0; cfg.lost = 0;
  for (const id of abPhotoIds()) {
    if (done.has(id)) continue;
    if (AB !== cfg) return;
    try {
      const b = await idbGet('img:' + id);
      if (!b) { cfg.lost++; continue; }   // 手機上本來就沒有這張
      await abPut(cfg, '/photo/' + encodeURIComponent(id), await abSealPhoto(cfg, b), { at: Date.now() });
    } catch (e) { if (e.code && e.code !== 'big') throw e; console.warn('照片', id, e); cfg.lost++; continue; }   // 這張壞了就跳過，後面的照樣備份
    done.add(id); cfg.photos.push(id); if (++k % 5 === 0) await abSave(cfg);
  }
}
async function abList(cfg, kind) {
  const all = []; let cur = null;
  do { const r = await abJSON(cfg, 'GET', `/list/${kind}${cur ? '?cursor=' + encodeURIComponent(cur) : ''}`); all.push(...r.items); cur = r.cursor; } while (cur);
  return all;
}
/* 連上空間：新的就認領，用過的就核對密碼。成功才存設定 */
async function abConnect(url, hello, pass, say, newSalt) {
  const salt = hello.claimed ? b64d(hello.salt) : newSalt;
  const cfg = { url, pass, salt: b64e(salt), ...await abKeys(pass, salt), at: 0, saved: 0, n: 0, slot: null, photos: [], lost: 0, err: null };
  await abCall(cfg, 'POST', '/claim', JSON.stringify({ salt: cfg.salt }));
  let list;
  for (let i = 0; ; i++) {   // 剛認領的空間，最多一分多鐘才會生效
    try { list = await abList(cfg, 'state'); break; }
    catch (e) { if (e.code !== 'unclaimed' || i >= 18) throw e; say('備份空間正在準備，大約一分鐘，先不要關掉…'); await abWait(5000); }
  }
  cfg.photos = (await abList(cfg, 'photo')).map(x => x.id);
  cfg.n = Math.max(0, ...list.map(x => x.n || 0));
  AB = cfg; await abSave(cfg);
  return list;
}
/* 抓一份回來解開，確定真的還原得回來 */
async function abFetch(slot) {
  const text = new TextDecoder().decode(await abCall(AB, 'GET', '/state/' + slot));
  return (await cloudOpen(text, null, AB.key)).obj.state;
}
function abForget() { AB = null; clearTimeout(abTimer); return idbDel(AB_KEY); }
const abWhen = at => new Date(at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
/* 一句話說現在的狀況；bad＝要他注意 */
function abStatus() {
  if (abBusy) return { text: '備份中…' };
  if (!S.txns.length) return { text: '還沒有帳，記了第一筆就會備份' };
  if (!AB.at) return { text: AB.err || '還沒備份過', bad: !!AB.err };
  if (AB.err) return { text: `${AB.err}。上次成功：${abWhen(AB.at)}`, bad: true };
  const lost = AB.lost || 0, left = abPhotosLeft() - lost;
  return { text: `上次備份：${abWhen(AB.at)}，${AB.n} 筆${left > 0 ? `，還有 ${left} 張照片等著傳` : ''}${lost ? `，${lost} 張照片在手機上讀不到，沒有備份` : ''}` };
}
function abRefresh() { const el = $('#ab-status'); if (el) { const s = abStatus(); el.textContent = s.text; el.classList.toggle('alert', !!s.bad); } }
const abLate = () => !!AB && abMiss && S.txns.length > 0 && Date.now() - AB.at > AB_LATE;
function abCard() {
  if (!AB && (abBad || !abReady)) return h('section', { class: 'card' }, h('h2', { text: '自動備份' }), h('p', { class: 'note', style: { marginBottom: 0 }, text: abBad ? '暫時讀不到自動備份的設定，不用重新設定。把 App 滑掉再打開就好。' : '正在讀取…' }));
  if (!AB) return h('section', { class: 'card' },
    h('h2', { text: '自動備份' }),
    h('p', { class: 'note', text: '設定一次，之後打開 App、記完帳，有網路就自己備份，不用按。帳會先加密再傳到只有你能用的空間。' }),
    h('button', { class: 'btn primary block', onclick: abSetup, text: '☁️ 開始設定' }),
    h('p', { class: 'note small', style: { marginBottom: 0 }, text: '換新手機、要把帳拿回來，也是按這裡，貼上同一個網址、輸入同一個密碼。' }));
  const s = abStatus();
  return h('section', { class: 'card' },
    h('h2', { text: '自動備份：開著' }),
    h('p', { id: 'ab-status', class: 'note' + (s.bad ? ' alert' : ''), role: 'status', text: s.text }),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn', onclick: async () => { const p = abBackup(true); abRefresh(); toast(await p ? '備份好了' : S.txns.length ? '這次沒有成功' : '還沒有帳可以備份'); }, text: '現在備份' }),
      h('button', { class: 'btn', onclick: () => abRestoreSheet(), text: '把帳拿回來' })),
    h('div', { class: 'row-btns', style: { marginTop: '8px' } },
      h('button', { class: 'btn', onclick: abShowPass, text: '看網址和密碼' }),
      h('button', { class: 'btn', onclick: async () => { if (!confirm('關掉自動備份？已經存上去的備份不會刪掉，之後用同一個網址和密碼可以再接回來。請先確定密碼有存好。')) return; await abForget(); render({ keep: true }); toast('已關掉自動備份'); }, text: '關掉' })),
    h('p', { class: 'note small', style: { marginBottom: 0 }, text: 'App 關著的時候不會備份，下次打開會補上。最近 30 份都留著，更早的每個月留一份。' }));
}
const abCopy = text => h('button', { class: 'btn block', onclick: () => navigator.clipboard.writeText(text).then(() => toast('複製好了'), () => toast('沒複製成功，長按文字複製')), text: '複製網址和密碼' });
const abSecret = (url, pass) => h('div', { class: 'ab-secret' }, h('div', { class: 'small muted', text: '網址' }), h('div', { text: url }), h('div', { class: 'small muted', style: { marginTop: '8px' }, text: '密碼' }), h('b', { text: pass }));
function abShowPass() {
  openSheet('備份網址和密碼', h('div', {}, h('p', { class: 'note', style: { marginTop: 0 }, text: '換手機時兩個都要。不要只存在這支手機的記帳 App 裡。' }), abSecret(AB.url, AB.pass), abCopy(`記帳備份\n網址：${AB.url}\n密碼：${AB.pass}`)));
}
function abSetup() {
  const box = h('div'), msg = h('p', { class: 'small', role: 'status', style: { minHeight: '1.6em', margin: '10px 0 0' } });
  const say = (t, bad) => { msg.textContent = t || ''; msg.classList.toggle('alert', !!bad); };
  const input = h('input', { type: 'url', inputmode: 'url', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://…workers.dev' });
  const busy = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (e) { say(e.message || '沒有成功，再試一次', true); } btn.disabled = false; };
  const next = h('button', { class: 'btn primary block', text: '下一步' });
  next.addEventListener('click', busy(next, async () => {
    const url = abURL(input.value); say('正在連線…');
    let hello;
    try { hello = await abJSON({ url }, 'GET', '/hello'); } catch (e) { throw e.code === 'none' ? new Error('這個網址不是備份空間') : e.code === 'net' ? new Error('連不上，檢查網址和網路。剛建好的空間要等一兩分鐘') : e; }
    if (!hello || hello.app !== 'gongsi-backup') throw new Error('這個網址不是備份空間');
    say(''); step2(url, hello);
  }));
  const step1 = () => box.replaceChildren(
    h('p', { class: 'note', style: { marginTop: 0 }, text: '第一次要先建立空間，用的是 Cloudflare 的免費方案。看到要你填信用卡或付錢，就停下來，不要填。' }),
    h('ol', { class: 'steps' },
      h('li', {}, h('a', { class: 'link', href: AB_DEPLOY, target: '_blank', rel: 'noopener', text: '按這裡建立備份空間' }), '，用 Email 註冊或登入 Cloudflare。'),
      h('li', { text: '它會要你連 GitHub，那裡只放空間的程式，不會放你的帳。' }),
      h('li', { text: '其他都照預設，按最下面的部署（Deploy），等它跑完。' }),
      h('li', { text: '打開它給的網址（結尾是 workers.dev），按「複製網址」。' }),
      h('li', { text: '回到這裡貼上。' })),
    h('label', { class: 'field' }, h('span', { text: '備份空間的網址' }), input), next, msg);
  const step2 = (url, hello) => {
    const old = hello.claimed, gen = abNewPass(), newSalt = crypto.getRandomValues(new Uint8Array(16));   // 斷線再按一次時用同一個鹽，才認得出是同一個人
    const pass = h('input', { type: 'text', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false', value: old ? '' : gen });
    const kept = h('input', { type: 'checkbox' });
    const go = h('button', { class: 'btn primary block', text: old ? '連上' : '打開自動備份' });
    go.addEventListener('click', busy(go, async () => {
      const p = pass.value.trim();
      if (!old && p.length < 10) throw new Error('密碼至少 10 個字');
      if (!p) throw new Error('輸入備份密碼');
      if (!old && !kept.checked) throw new Error('先把密碼存好，再打勾');
      say('正在連上…');
      const open = () => box.isConnected;   // 等的時候可能已經關掉、去記帳了，不能關到別的畫面
      if (!(AB && AB.url === url && AB.pass === p)) {
        const list = await abConnect(url, old ? hello : await abJSON({ url }, 'GET', '/hello'), p, say, newSalt);
        if (list.length) { const show = open(); if (show) closeSheet(); render({ keep: true }); toast('連上了'); abBackup(); return show ? abRestoreSheet(list) : null; }
      }
      if (S.txns.length) {
        say('正在備份第一次，照片多的話要等一下…');
        if (!await abBackup(true)) throw new Error('已經連上，但第一次備份沒成功：' + (AB && AB.err || '等一下會再試'));
        say('正在確認備份打得開…');
        if ((await abFetch(AB.slot)).txns.length !== AB.n) throw new Error('備份檢查沒有通過，請再試一次');
      }
      if (open()) closeSheet(); render({ keep: true }); toast(S.txns.length ? `自動備份開好了（${AB.n} 筆，確認過打得開）` : '自動備份開好了');
    }));
    box.replaceChildren(...[
      h('p', { class: 'note', style: { marginTop: 0 }, text: old ? '這個空間已經有備份。輸入當時的密碼。' : '這是幫你產生的密碼，也可以改成自己的。換手機時要用，忘記的話，誰都打不開備份。' }),
      h('label', { class: 'field' }, h('span', { text: '備份密碼' }), pass),
      old ? null : h('button', { class: 'btn block', style: { marginBottom: '10px' }, onclick: () => navigator.clipboard.writeText(`記帳備份\n網址：${url}\n密碼：${pass.value.trim()}`).then(() => toast('複製好了，貼到「備忘錄」或「密碼」存起來'), () => toast('沒複製成功，長按密碼複製')), text: '複製網址和密碼' }),
      old ? null : h('label', { class: 'li', style: { padding: '8px 0' } }, kept, h('span', { class: 'grow', text: '我把網址和密碼存在別的地方了' })),
      go, msg].filter(Boolean));
  };
  step1();
  openSheet('設定自動備份', box);
}
async function abRestoreSheet(list) {
  const box = h('div', {}, h('p', { class: 'note', style: { marginTop: 0 }, text: '正在讀取…' }));
  openSheet('把帳拿回來', box);
  try {
    list = (list || await abList(AB, 'state')).slice().sort((a, b) => (b.at || 0) - (a.at || 0));
    if (!list.length) return box.replaceChildren(h('p', { class: 'note', text: '備份空間裡還沒有備份。' }));
    box.replaceChildren(
      h('p', { class: 'note', style: { marginTop: 0 }, text: `選一份，會換成那時候的帳。這支手機現在有 ${S.txns.length} 筆，會先留一份快照。` }),
      h('div', { class: 'list' }, list.map(x => h('div', { class: 'li' },
        h('span', { class: 'grow' }, h('div', { text: abWhen(x.at) }), h('div', { class: 'small muted', text: `${x.n} 筆記錄` })),
        h('button', { class: 'btn sm', onclick: async e => {
          const b = e.currentTarget; b.disabled = true; b.textContent = '讀取中…';
          try { if (await abRestore(x) && box.isConnected) closeSheet(); } catch (err) { toast('還原失敗：' + err.message); }
          b.disabled = false; b.textContent = '還原';
        }, text: '還原' })))));
  } catch (e) { box.replaceChildren(h('p', { class: 'note alert', text: e.message })); }
}
async function abRestore(x) {
  const cfg = AB, state = await abFetch(x.id);
  return restoreFrom({ state, exported: ds(new Date(x.at)), getPhotos: async ids => {
    const have = new Set((await idbKeys()).map(String)), need = ids.filter(id => !have.has('img:' + id));
    for (let i = 0; i < need.length; i++) {
      toast(`正在拿回照片 ${i + 1}/${need.length}`);
      try { await idbSet('img:' + need[i], await abOpenPhoto(cfg, await abCall(cfg, 'GET', '/photo/' + encodeURIComponent(need[i])))); } catch (e) { console.warn(e); }
    }
  } });
}
document.addEventListener('visibilitychange', () => { if (AB && S && (document.visibilityState === 'visible' || abDirty())) abBackup(); });
window.addEventListener('online', () => { if (S) abBackup(); });
