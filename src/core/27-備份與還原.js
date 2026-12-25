/* ----- backup ----- */
async function shareOrDownload(blob, name) {
  try {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name });
      return true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return false;
    if (e && e.name === 'NotAllowedError' && !$('#lock')) return shareAgain(blob, name);   // 照片多、準備太久，iPhone 要再按一次才肯打開分享
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
const shareAgain = (blob, name) => new Promise(res => {
  let done = false; const end = v => { if (!done) { done = true; res(v); } };
  openSheet('檔案準備好了', h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: '按下面的按鈕，選「儲存到檔案」。' }),
    h('button', { class: 'btn primary block', onclick: async () => {
      try { await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: name }); end(true); closeSheet(); } catch (e) { if (!e || e.name !== 'AbortError') toast('沒有存成功，再按一次'); }
    }, text: '存檔案' })), { onClose: () => end(false) });
});
const blobToDataURL = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
/* 整份資料加照片，備份檔的內容 */
async function backupObj() {
  await flush();
  const images = {};
  for (const t of S.txns) for (const id of t.photos || []) {
    const b = await idbGet('img:' + id).catch(() => null);
    if (b) images[id] = await blobToDataURL(b);
  }
  return { app: 'gongsi-ledger', v: 1, exported: new Date().toISOString(), state: S, images };
}
/* 上鎖的備份檔（忘記密碼、要清空之前用）：用 App 鎖的密碼加密，撿到手機的人打不開。
   手機裡只存了密碼的雜湊，所以拿雜湊去產生鑰匙；還原時輸入密碼會算出同一個雜湊。 */
async function lockedBackup(L) {
  const obj = await backupObj(), n = obj.state.txns.length;
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = await cloudDeriveKey(L.hash, salt, CLOUD_ITER);
  const text = await cloudSeal(key, salt, CLOUD_ITER, obj);
  if ((await cloudOpen(text, null, key)).obj.state.txns.length !== n) throw new Error('備份檔檢查沒有通過');   // 先確定打得開，才讓人清空
  return { text: JSON.stringify({ ...JSON.parse(text), kind: 'locked', pinSalt: L.salt }), n };
}
async function openLocked(f, pin) {
  try { return (await cloudOpen(JSON.stringify({ ...f, kind: 'cloud' }), await sha(f.pinSalt + pin))).obj; }
  catch (e) { throw e.badPass ? new Error('密碼不對，資料沒有變動') : e; }
}
async function exportBackup() {
  const data = JSON.stringify(await backupObj());
  const ok = await shareOrDownload(new Blob([data], { type: 'application/json' }), `公私分明備份-${todayStr().replace(/-/g, '')}.json`);
  if (ok) { S.settings.lastBackup = Date.now(); save(); render({ keep: true }); toast(`備份好了（${S.txns.length} 筆記錄）`); }
}
const csvCell = v => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function exportTxCSV(list, name) {
  const rows = [['日期', '類型', '公私', '類別', '金額', '帳戶', '轉入帳戶', '備註', '憑證張數']];
  for (const t of (list || sortTx(S.txns.slice())).slice().reverse()) rows.push([t.date, KIND[t.type], t.type === 'transfer' ? '' : SCOPE[scopeOf(t)], t.type === 'transfer' ? '' : catName(t.cat), t.amount, accName(t.acc), t.to ? accName(t.to) : '', t.note, t.photos ? t.photos.length : 0]);
  shareOrDownload(new Blob(['\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }), name || `公私分明明細-${todayStr().replace(/-/g, '')}.csv`);
}
/* 報稅用年度報表：一律用 1/1–12/31（跟財務月份設定無關），工作室收入、成本，個人收入，可列舉扣除的參考 */
const DEDUCT_RE = /醫療|醫藥|看診|保險|保費|捐|奉獻|房租|租金/;
function taxData(y) {
  const list = inRange([`${y}-01-01`, `${y}-12-31`]);
  const sum = summarize(list);
  const months = [...Array(12)].map((_, i) => summarize(list.filter(t => +t.date.slice(5, 7) === i + 1)));
  const counted = list.filter(t => t.type !== 'transfer' && !sepOf(t) && !isInvest(t));
  const rows = (scope, kind, filt) => {
    const m = new Map();
    for (const t of counted) if (t.type === kind && scopeOf(t) === scope && (!filt || filt(t))) { const e = m.get(t.cat) || { cat: t.cat, amt: 0, n: 0 }; e.amt += t.amount; e.n++; m.set(t.cat, e); }
    return [...m.values()].filter(e => Math.abs(e.amt) > 0.005).sort((a, b) => b.amt - a.amt);
  };
  const deduct = rows('per', 'expense', t => DEDUCT_RE.test(catName(t.cat)));
  const noPhoto = counted.filter(t => scopeOf(t) === 'biz' && t.type === 'expense' && !(t.photos && t.photos.length)).length;
  return { y, list, counted, sum, months, bizInc: rows('biz', 'income'), bizExp: rows('biz', 'expense'), perInc: rows('per', 'income'), deduct, noPhoto };
}
function taxReportEl(d) {
  const b = d.sum.biz, pr = b.inc - b.exp;
  const tbl = (head, rows, foot) => h('div', { class: 'tbl-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map(x => h('th', { text: x })))), h('tbody', {}, rows, foot || null)));
  const catRows = (list, total) => list.map(e => h('tr', {}, h('td', { text: catName(e.cat) }), h('td', { text: String(e.n) }), h('td', { text: money(e.amt) }), h('td', { text: total ? Math.round(e.amt / total * 1000) / 10 + '%' : '—' })));
  const totRow = (label, v) => h('tr', { class: 'total' }, h('td', { text: label }), h('td'), h('td', { text: money(v) }), h('td'));
  const sec = (title, ...kids) => h('section', { class: 'card tax-sec' }, h('div', { class: 'sec-title', style: { marginTop: 0 }, text: title }), ...kids);
  const empty = h('div', { class: 'muted small', text: '沒有記錄' });
  const lines = [...b.byLine.entries()].filter(([, v]) => v.inc || v.exp);
  return h('div', { class: 'stack tax-report' },
    h('div', { class: 'tax-head' }, h('b', { text: `${d.y} 年度收支報表` }), h('div', { class: 'small muted', text: `期間 ${d.y}/1/1 – ${d.y}/12/31，印出日期 ${todayStr().replace(/-/g, '/')}` })),
    h('div', { class: 'kpis' }, kpi('工作室收入', money(b.inc), 'inc'), kpi('工作室成本', money(b.exp), 'exp'), kpi('工作室淨利', money(pr, { sign: true }), pr < 0 ? 'neg' : 'pos')),
    sec('工作室收入（依管道）', d.bizInc.length ? tbl(['管道', '筆數', '金額', '占比'], catRows(d.bizInc, b.inc), totRow('合計', b.inc)) : empty),
    sec('工作室成本（依類別）', d.bizExp.length ? tbl(['類別', '筆數', '金額', '占比'], catRows(d.bizExp, b.exp), totRow('合計', b.exp)) : empty,
      d.noPhoto ? h('p', { class: 'note small', style: { margin: '6px 0 0' }, text: `有 ${d.noPhoto} 筆工作室成本沒有附憑證照片。` }) : null),
    lines.length > 1 ? sec('各事業線', tbl(['事業線', '收入', '成本', '淨利'], lines.map(([id, v]) => h('tr', {}, h('td', { text: lineName(id) || '—' }), h('td', { text: money(v.inc) }), h('td', { text: money(v.exp) }), h('td', { text: money(v.inc - v.exp, { sign: true }) }))))) : null,
    sec('工作室每月', tbl(['月份', '收入', '成本', '淨利'], d.months.map((m, i) => h('tr', {}, h('td', { text: `${i + 1} 月` }), h('td', { text: money(m.biz.inc) }), h('td', { text: money(m.biz.exp) }), h('td', { text: money(m.biz.inc - m.biz.exp, { sign: true }) }))),
      h('tr', { class: 'total' }, h('td', { text: '全年' }), h('td', { text: money(b.inc) }), h('td', { text: money(b.exp) }), h('td', { text: money(pr, { sign: true }) })))),
    sec('個人收入（依類別）', d.perInc.length ? tbl(['類別', '筆數', '金額', '占比'], catRows(d.perInc, d.sum.per.inc), totRow('合計', d.sum.per.inc)) : empty),
    sec('可能用得到的扣除額參考', d.deduct.length ? tbl(['類別', '筆數', '金額', '占比'], catRows(d.deduct, d.deduct.reduce((s, e) => s + e.amt, 0))) : h('div', { class: 'muted small', text: '沒有醫療、保險、捐贈、房租這類類別的支出。' }),
      h('p', { class: 'note small', style: { margin: '6px 0 0' }, text: '只列名字有醫療、保險、捐贈、房租的類別。能不能扣、要哪些收據，以國稅局的規定為準。' })),
    h('p', { class: 'note small', text: '這是從記帳整理出來的數字，不是報稅建議。轉帳、投資項目（另計）和股票定期定額不算在收支裡。' }));
}
function openTaxReport(y) {
  const box = h('div');
  const draw = () => {
    const d = taxData(y), report = taxReportEl(d);
    box.replaceChildren(
      h('div', { class: 'yr-nav', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', marginBottom: '10px' } },
        h('button', { class: 'icon-btn', 'aria-label': '前一年', onclick: () => { y--; draw(); }, text: '‹' }), h('b', { text: `${y} 年` }),
        h('button', { class: 'icon-btn', 'aria-label': '下一年', disabled: y >= new Date().getFullYear() ? true : null, onclick: () => { y++; draw(); }, text: '›' })),
      h('div', { class: 'row-btns', style: { marginBottom: '10px' } },
        h('button', { class: 'btn primary', onclick: () => printReport(taxReportEl(d)), text: '列印／存成 PDF' }),
        h('button', { class: 'btn', onclick: () => exportTaxCSV(d), text: '下載明細 CSV' })),
      report);
  };
  draw();
  openSheet('報稅用年度報表', box, { tall: true });
}
function printReport(el) {
  if (S.settings.hide) return toast('先關掉「隱藏金額」再列印');
  let root = $('#print-root'); if (!root) { root = h('div', { id: 'print-root' }); document.body.append(root); }
  root.replaceChildren(el);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.replaceChildren(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => { try { window.print(); } catch (e) { done(); toast('這個畫面不能列印，請用 Safari 開 App 再試'); } }, 50);
  setTimeout(() => { if (document.body.classList.contains('printing') && !window.matchMedia('print').matches) done(); }, 60000);
}
function exportTaxCSV(d) {
  const rows = [['日期', '收入或成本', '事業線', '類別', '金額', '帳戶', '備註', '憑證張數']];
  for (const t of sortTx(d.counted.filter(t => scopeOf(t) === 'biz')).slice().reverse()) rows.push([t.date, t.type === 'income' ? '收入' : '成本', lineName(lineOf(t)), catName(t.cat), t.amount, accName(t.acc), t.note, t.photos ? t.photos.length : 0]);
  rows.push([], ['工作室收入', '', '', '', r2(d.sum.biz.inc)], ['工作室成本', '', '', '', r2(d.sum.biz.exp)], ['工作室淨利', '', '', '', r2(d.sum.biz.inc - d.sum.biz.exp)]);
  shareOrDownload(new Blob(['\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }), `公私分明-${d.y}年度工作室明細.csv`);
}
const taxYearDefault = () => { const n = new Date(); return n.getMonth() < 6 ? n.getFullYear() - 1 : n.getFullYear(); };
function exportYearCSV(y, months) {
  const rows = [['月份', '工作室收入', '工作室成本', '工作室損益', '個人支出', '個人收入']];
  months.forEach((s, i) => rows.push([`${y}-${pad(i + 1)}`, r2(s.biz.inc), r2(s.biz.exp), r2(s.biz.inc - s.biz.exp), r2(s.per.exp), r2(s.per.inc)]));
  shareOrDownload(new Blob(['\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }), `公私分明-${y}年度總帳.csv`);
}
/* 用備份檔的內容取代目前的資料 */
async function restoreFrom(j) {
  const st = j && j.state ? j.state : j;
  if (!st || !Array.isArray(st.txns) || !Array.isArray(st.accounts)) throw new Error('這不是備份檔，資料沒有變動');
  if (!confirm(`備份檔有 ${st.txns.length} 筆記錄（${j.exported ? j.exported.slice(0, 10) : '日期不明'}）。還原會取代目前這支手機上的 ${S.txns.length} 筆，確定？`)) return false;
  const next = keepMail(keepLock(migrate(JSON.parse(JSON.stringify(st)))));   // 先確定讀得懂，才動目前的資料
  if (j.getPhotos) await j.getPhotos(next.txns.flatMap(t => t.photos || []));   // 下載照片要一陣子，這段時間還能記帳，所以先抓完再留快照
  await snapshot('還原備份檔前');   // 目前的資料先留一份快照，照片也不刪，還原錯了可以改回來
  let miss = 0;
  for (const [id, url] of Object.entries(j.images || {})) { try { await idbSet('img:' + id, await (await fetch(url)).blob()); } catch (e) { console.warn(e); } }
  photoURLs.clear();
  const have = new Set((await idbKeys()).map(String));
  miss = new Set(next.txns.flatMap(t => t.photos || []).filter(id => !have.has('img:' + id))).size;
  abNewSlot();
  S = next; reindex(); autoSettleZero(); await flush(); render(); toast(miss ? `已還原，有 ${miss} 張憑證照片不在備份裡` : '已還原（之前的資料留在「手機裡的自動快照」）');
  return true;
}
function viewBackup() {
  const restore = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j && j.kind === 'fix') return importFix(j);          // 選到修正檔或加入項目的檔案：直接用對的方式讀，不動現有資料
      if (j && j.kind === 'add') return importAdditions(j);
      if (j && j.kind === 'cloud') {   // 舊版存在 GitHub 的加密備份
        const pass = prompt('這是以前的雲端備份，輸入當時設的雲端密碼'); if (!pass) return;
        const got = await cloudOpen(JSON.stringify(j), pass); return await restoreFrom({ state: got.obj.state, exported: j.at });
      }
      if (j && j.kind === 'locked') return askPin('輸入這份備份的密碼', async pin => { try { await restoreFrom(await openLocked(j, pin)); } catch (err) { toast('還原失敗：' + err.message); } });
      await restoreFrom(j);
    } catch (err) { toast('還原失敗：' + err.message); }
  } });
  const addIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j && j.kind === 'fix') importFix(j); else importAdditions(j); } catch (err) { toast('讀取失敗：' + err.message); }
  } });
  const snapBox = h('div');
  snapCard().then(c => snapBox.replaceChildren(c)).catch(() => {});
  return h('div', { class: 'stack' },
    abCard(),
    h('section', { class: 'card' },
      h('h2', { text: AB ? '自己另外存一份' : '自己按的備份' }),
      h('p', { class: 'note', text: S.settings.lastBackup ? `上次備份：${new Date(S.settings.lastBackup).toLocaleDateString('zh-TW')}` : '還沒有備份過。' }),
      h('button', { class: 'btn primary block', onclick: exportBackup, text: '💾 備份到 iPhone' }),
      h('ol', { class: 'steps' },
        h('li', { text: '按上面的按鈕，選「儲存到檔案」。' }),
        h('li', { text: '選 iCloud 雲碟，按「儲存」。手機壞了或換手機，檔案都還在。' })),
      h('p', { class: 'note small', style: { marginBottom: 0 }, text: '全部記錄和憑證照片都在裡面。' + (AB ? '有自動備份了，這個想存再存。' : '隔 14 天沒備份，記帳本會提醒你。') + '檔案沒有上鎖，不要傳給別人。' })),
    h('section', { class: 'card' },
      h('h2', { text: '換手機、把帳拿回來' }),
      h('p', { class: 'note', text: '選之前存的備份檔。會換成備份檔裡的帳，現在的帳會先留一份快照。' }),
      h('button', { class: 'btn block', onclick: () => restore.click(), text: '📂 從備份檔還原' }), restore),
    snapBox,
    h('section', { class: 'card' },
      h('h2', { text: '加入項目' }),
      h('p', { class: 'note', text: '從檔案加入年度固定支出這類設定，或匯入修正檔（例如把賣貨便撥款改成正確的類別和事業線）。匯入前都會先列出來讓你確認。' }),
      h('button', { class: 'btn block', onclick: () => addIn.click(), text: '➕ 從檔案加入項目或修正' }), addIn,
      S.settings.lastFix ? h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: undoFix, text: `↩︎ 復原上次修正（${S.settings.lastFix.title}）` }) : null),
    h('section', { class: 'card' },
      h('h2', { text: '匯出明細' }),
      h('p', { class: 'note', text: '匯出全部記錄成 CSV（可用 Excel、Google 試算表開），含公私欄位。' }),
      h('button', { class: 'btn block', onclick: () => exportTxCSV(), text: '📄 匯出 CSV' })),
    h('section', { class: 'card' },
      h('h2', { text: '清除資料' }),
      h('button', { class: 'btn block danger', onclick: async () => {
        if (!confirm('會刪除這支手機上的全部記錄、帳戶和設定。清除前會在「手機裡的自動快照」留一份，要連快照一起刪，到快照清單按刪除。' + (AB ? '自動備份也會關掉；已經存上去的不會刪，但要有備份網址和密碼才拿得回來，先確定有存好。' : '') + '確定？')) return;
        if (!confirm('再確認一次：真的要全部清除？')) return;
        await snapshot('清除全部資料前');
        await abForget(); await idbClearExcept(['snap:']); photoURLs.clear();
        S = defaultState(); await flush(); U.page = null; U.tab = 'home'; render(); toast('已清除');
      }, text: '清除全部資料' })));
}

/* 修正檔：找到現有的記錄（同日期附近、同金額）改類別／事業線，或拆成幾筆；找不到的可以新增 */
function importFix(j) {
  if (!j || j.kind !== 'fix' || !(Array.isArray(j.items) || Array.isArray(j.accounts))) throw new Error('這不是修正檔');
  j.items = j.items || [];
  const tag = String(j.id || j.title || 'fix');
  const lineId = x => { const l = (S.lines || []).find(l => l.id === x || l.name === x || l.name.toLowerCase() === String(x || '').toLowerCase()); return l ? l.id : null; };
  const findAcc = name => (S.accounts.find(a => !a.archived && a.name === name) || S.accounts.find(a => !a.archived && name && (a.name.includes(name) || name.includes(a.name))) || {}).id || null;
  const used = new Set();
  const plans = j.items.map(it => {
    const f = it.find || {}, days = f.days != null ? +f.days : 2;
    const near = t => t.type === (f.type || 'income') && Math.abs(t.amount - f.amount) < 0.005 && Math.abs((new Date(t.date) - new Date(f.date)) / 864e5) <= days;
    const done = S.txns.some(t => t.fix === tag && t.date === f.date && it.into.some(x => Math.abs(x.amount - t.amount) < 0.005)) || S.txns.some(t => t.fix === tag && it.into.length === 1 && near(t));
    const cands = S.txns.filter(t => !used.has(t.id) && t.fix !== tag && near(t)).sort((a, b) => (a.date === f.date ? 0 : 1) - (b.date === f.date ? 0 : 1) || (scopeOf(b) === 'biz') - (scopeOf(a) === 'biz'));
    const hit = done ? null : cands[0] || null;
    if (hit) used.add(hit.id);
    const mode = done ? 'done' : hit ? (it.into.length > 1 ? 'split' : 'edit') : it.ifMissing === 'add' ? 'add' : 'skip';
    return { it, hit, mode, acc: hit ? hit.acc : findAcc(it.acc) };
  });
  const desc = p => {
    const parts = p.it.into.map(x => `${x.cat}・${lineName(lineId(x.line)) || (x.scope === 'biz' ? '工作室' : '個人')} ${money(x.amount)}`).join('＋');
    if (p.mode === 'done') return '已經改過了';
    if (p.mode === 'skip') return `App 裡找不到 ${money(p.it.find.amount)}，先略過${p.it.why ? '（' + p.it.why + '）' : ''}`;
    if (p.mode === 'add') return `找不到，新增到${accName(p.acc)}：${parts}`;
    const c = catMap.get(p.hit.cat);
    return `${+p.hit.date.slice(5, 7)}/${+p.hit.date.slice(8)} ${accName(p.hit.acc)} ${money(p.hit.amount)}（${c ? c.name : ''}）→ ${p.mode === 'split' ? '拆成 ' : ''}${parts}`;
  };
  // 帳戶設定（例如信用卡結帳日）
  const FIELD = { closeDay: '結帳日', payDay: '繳款日' };
  for (const x of j.accounts || []) {
    const a = S.accounts.find(a => a.name === x.name) || S.accounts.find(a => x.name && (a.name.includes(x.name) || x.name.includes(a.name)));
    const keys = Object.keys(FIELD).filter(k => x[k] != null);
    const same = a && keys.every(k => +a[k] === +x[k]);
    plans.push({ acct: true, it: { label: `${x.name} ${keys.map(k => `${FIELD[k]} ${x[k]} 號`).join('、')}` }, a, x, keys,
      mode: !a ? 'skip' : same ? 'done' : 'acct' });
  }
  const descAcct = p => !p.a ? `App 裡找不到「${p.x.name}」這個帳戶` : p.mode === 'done' ? '已經是這樣了' : p.keys.map(k => `${FIELD[k]}：${p.a[k] ? p.a[k] + ' 號' : '沒設定'} → ${p.x[k]} 號`).join('，');
  const checks = plans.map(p => h('input', { type: 'checkbox', checked: p.mode !== 'done' && p.mode !== 'skip', disabled: p.mode === 'done' || p.mode === 'skip' ? true : null }));
  openSheet(j.title || '匯入修正', h('div', {},
    j.note ? h('p', { class: 'note', style: { marginTop: 0 }, text: j.note }) : null,
    h('div', { class: 'list' }, plans.map((p, i) => h('label', { class: 'li', style: { alignItems: 'flex-start' } }, checks[i],
      h('span', { class: 'grow' }, h('div', { style: { fontWeight: 600 }, text: p.it.label }), h('div', { class: 'small muted', text: p.acct ? descAcct(p) : desc(p) }))))),
    h('button', { class: 'btn primary block', style: { marginTop: '12px' }, onclick: () => {
      snapshot('套用修正檔前');
      const undo = { title: j.title || '修正', at: Date.now(), before: [], added: [], accts: [] };
      let n = 0;
      plans.forEach((p, i) => {
        if (p.acct && checks[i].checked && p.mode === 'acct') {
          undo.accts.push({ id: p.a.id, ...Object.fromEntries(p.keys.map(k => [k, p.a[k] == null ? null : p.a[k]])) });
          p.keys.forEach(k => { p.a[k] = Math.max(1, Math.min(31, +p.x[k])); }); n++;
          return;
        }
        if (!checks[i].checked || !(p.mode === 'edit' || p.mode === 'split' || p.mode === 'add')) return;
        const mk = (x, base) => {
          const scope = x.scope === 'per' ? 'per' : 'biz', type = (p.it.find && p.it.find.type) || 'income';
          const t = Object.assign(base || { id: uid(), type, acc: p.acc, to: null, date: p.it.find.date, created: Date.now() + n, batch: null, rec: null }, {
            amount: r2(x.amount), cat: ensureCat(scope, type, x.cat, x.emoji || guessEmoji(x.cat, scope, type)), note: x.note != null ? x.note : (base ? base.note : ''), fix: tag });
          if (scope === 'biz' && lineId(x.line)) t.line = lineId(x.line); else delete t.line;
          return t;
        };
        if (p.hit) {
          undo.before.push(JSON.parse(JSON.stringify(p.hit)));
          mk(p.it.into[0], p.hit);
          for (const x of p.it.into.slice(1)) { const t = mk(x, null); t.acc = p.hit.acc; t.date = p.hit.date; S.txns.push(t); undo.added.push(t.id); }
        } else for (const x of p.it.into) { const t = mk(x, null); S.txns.push(t); undo.added.push(t.id); }
        n++;
      });
      if (n) S.settings.lastFix = undo;
      reindex(); save(); closeSheet(); render({ keep: true }); toast(n ? `已修正 ${n} 項` : '沒有勾選任何項目');
    }, text: '套用勾選的修正' })));
}
function importRecurring(j) {
  const findAcc = name => (S.accounts.find(a => !a.archived && a.name === name) || S.accounts.find(a => !a.archived && name && (a.name.includes(name) || name.includes(a.name))) || liveAccounts().find(a => LIQUID.includes(a.type) && a.owner !== 'biz') || {}).id || null;
  const items = j.recurring.map(x => {
    const type = x.type === 'income' ? 'income' : 'expense', scope = x.scope === 'biz' ? 'biz' : 'per';
    const c = S.categories.find(c => c.scope === scope && c.kind === type && c.name === x.cat);
    const dup = S.recurring.some(r => r.type === type && (r.note || '') === (x.note || '') && Math.abs(r.amount - x.amount) < 0.005 && r.freq === (x.freq || 'monthly'));
    return { ...x, type, scope, catId: c ? c.id : null, dup };
  });
  const checks = items.map(x => h('input', { type: 'checkbox', checked: !x.dup }));
  openSheet(j.title || '加入固定收支', h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: '勾選要加入的固定收支。已經有同名同金額的，預設不勾。' }),
    h('div', { class: 'list' }, items.map((x, i) => h('label', { class: 'li' }, checks[i],
      h('span', { class: 'grow' }, h('div', { text: x.note }),
        h('div', { class: 'small muted', text: `${FREQ[x.freq || 'monthly']} ${x.day} 號，下次 ${+x.next.slice(5, 7)}/${+x.next.slice(8)}，${x.acc || '預設帳戶'}，${x.remind ? '只提醒' : '自動記帳'}${x.dup ? '（已經有了）' : ''}` })),
      h('span', { class: 'acc-bal ' + (x.type === 'income' ? 'inc' : 'exp'), text: money(x.amount) })))),
    h('button', { class: 'btn primary block', style: { marginTop: '12px' }, onclick: () => {
      let n = 0;
      items.forEach((x, i) => {
        if (!checks[i].checked) return;
        const cat = x.catId || ensureCat(x.scope, x.type, x.cat, x.emoji || guessEmoji(x.cat, x.scope, x.type));
        S.recurring.push(Object.assign({ id: uid(), type: x.type, amount: r2(x.amount), acc: findAcc(x.acc), to: null, cat, note: x.note || '', freq: x.freq || 'monthly', day: +x.day, next: x.next, end: null, active: true }, x.remind ? { remind: true } : {}));
        n++;
      });
      save(); closeSheet(); if (n) runRecurring(); U.page = 'recurring'; render(); toast(n ? `已加入 ${n} 項` : '沒有勾選任何項目');
    }, text: '加入勾選的項目' })));
}
function undoFix() {
  const u = S.settings.lastFix; if (!u) return;
  if (!confirm(`復原「${u.title}」？會改回修正前的樣子。`)) return;
  const back = new Map(u.before.map(t => [t.id, t])), gone = new Set(u.added);
  S.txns = S.txns.filter(t => !gone.has(t.id)).map(t => back.get(t.id) || t);
  for (const x of u.accts || []) { const a = S.accounts.find(a => a.id === x.id); if (a) for (const [k, v] of Object.entries(x)) if (k !== 'id') a[k] = v; }
  delete S.settings.lastFix; save(); render({ keep: true }); toast('已復原');
}
function importAdditions(j) {
  if (j && j.kind === 'add' && Array.isArray(j.recurring) && !Array.isArray(j.annual)) return importRecurring(j);
  if (!j || j.kind !== 'add' || !Array.isArray(j.annual)) throw new Error('這不是「加入項目」的檔案');
  const findAcc = name => (S.accounts.find(a => !a.archived && a.name === name) || S.accounts.find(a => !a.archived && name && (a.name.includes(name) || name.includes(a.name))) || liveAccounts().find(a => LIQUID.includes(a.type) && a.owner !== 'biz') || {}).id || null;
  const items = j.annual.map(x => ({ ...x, every: Math.max(1, +x.every || 1), dup: S.annual.some(a => a.name === x.name && a.month === +x.month && a.day === +x.day) }));
  const checks = items.map(x => h('input', { type: 'checkbox', checked: !x.dup }));
  openSheet('加入年度固定支出', h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: '勾選要加入的項目。已經有同名同日期的，預設不勾。' }),
    h('div', { class: 'list' }, items.map((x, i) => h('label', { class: 'li' }, checks[i],
      h('span', { class: 'grow' }, h('div', { text: x.name }),
        h('div', { class: 'small muted', text: `${x.every > 1 ? `每 ${x.every} 年` : '每年'} ${x.month}/${x.day}，${x.acc || '預設帳戶'}，${x.auto ? '自動記帳' : '只提醒'}${x.dup ? '（已經有了）' : ''}` })),
      h('span', { class: 'acc-bal exp', text: money(x.amount) })))),
    h('button', { class: 'btn primary block', style: { marginTop: '12px' }, onclick: () => {
      let n = 0;
      items.forEach((x, i) => {
        if (!checks[i].checked) return;
        const scope = x.scope === 'biz' ? 'biz' : 'per';
        const cat = ensureCat(scope, 'expense', x.cat || '其他', x.emoji || guessEmoji(x.cat || '', scope, 'expense'));
        S.annual.push({ id: uid(), name: x.name, amount: r2(x.amount), month: +x.month, day: +x.day, every: x.every, cat, acc: findAcc(x.acc), auto: !!x.auto, active: true, lastYear: +x.lastYear || null });
        n++;
      });
      save(); closeSheet(); if (n) runAnnual(); U.page = 'annual'; render(); toast(n ? `已加入 ${n} 項` : '沒有勾選任何項目');
    }, text: '加入勾選的項目' })));
}

