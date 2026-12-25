/* ============ 備份檔加密 ============
   忘記密碼時存的「上鎖備份檔」用密碼加密（PBKDF2 → AES-GCM）。
   自動備份（28-自動備份.js）也用這一套。2.14 起沒有 GitHub 雲端備份了（Wei 2026/12/25 說不要）；以前存在 GitHub 的 ledger.json 還是可以用「從備份檔還原」讀回來。 */
const CLOUD_ITER = 310000;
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
  if (!f || f.kind !== 'cloud' || !f.data) throw new Error('這不是公私分明的備份檔');
  const k = key || await cloudDeriveKey(pass, b64d(f.kdf.salt), f.kdf.iter);
  let bytes;
  try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(f.iv) }, k, b64d(f.data))); }
  catch (_) { const e = new Error('密碼不對'); e.badPass = true; throw e; }
  if (f.gz) bytes = await zipBytes(bytes, true);
  return { obj: JSON.parse(new TextDecoder().decode(bytes)), file: f, key: k };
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
  if (readOnly) abReady = true; else { abLoad(); setTimeout(() => mailSync(), 1200); }
  autoQuotes(0);
  setTimeout(checkUpdate, 1500);
  if (!readOnly) { for (const k of ['cloud:cfg', 'cloud:key']) idbDel(k).catch(() => {}); setTimeout(() => dailySnapshot(pre), 3000); }   // 舊版雲端備份留下的 GitHub 金鑰，不留在手機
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
window.__gongsi = { get S() { return S; }, get AB() { return AB; }, abBackup, abRestore, abFetch, U, render, cloudSeal, cloudDeriveKey, reminders: () => { reindex(); return reminders(); }, orderGain, snapshot, snapList, restoreSnapshot, dcaStrays, linkDCASheet, idbGet, idbSet, viewBackup, dailySnapshot, cardOwed: a => { reindex(); return cardOwed(a); }, annualNext, evalExpr, parseCSV, parseDateStr, flush, applyVenture: a => { reindex(); applyVenture(a); }, ventureStats: a => { reindex(); return ventureStats(a); }, settlement: () => { reindex(); return settlement(); }, cashFlow: r => { reindex(); return cashFlow(r); }, forecast: d => { reindex(); return forecast(d); }, runAnnual: () => { reindex(); return runAnnual(); }, holdingStats: x => { reindex(); return holdingStats(x); }, applyDCA, refreshQuotes, runRecurring, settleDCA, dcaLabel, migrate, openEditor, editHolding, openTaxReport, taxData: y => { reindex(); return taxData(y); }, instPlan, printReport, taxReportEl, editOrder, openPayout, orderRefund, orderPayDate, orderState, dcaUSCalc, dcaUSRule, parseEinv, einvMatch, mailEvent, applyMails, mailSync };
boot();
})();
