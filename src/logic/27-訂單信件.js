/* ============ 訂單信件：卡拍拍、賣貨便寄來的信，自動變成訂單 ============
   Wei 2026/12/25 要的：兩家有單都會寄信，不想手動回報。信由 mail-reader/（Google Apps Script，在 Wei 自己的帳號、唯讀）讀出來給 App，帳不會送出去。
   - 看得懂信的規則都在這裡；平台改版只要更新 App。
   - 卡拍拍的信沒有訂單編號，但「查看訂單」連結裡的 e 每張單固定，拿它當鑰匙。
   - 卡拍拍會把同一個買家的兩張單併成一張：新的那張金額變成兩張加起來，舊的那張不會再有信。
   - 信看不出有沒有寄出。確定的只有：印出貨單的信裡少了某張（已出貨）、買家沒來取貨（已到店）、完成。
   - 已經手動記的訂單和收入不改金額、不刪、不重複記。設定在 S.settings.mail，備份會一起帶著，換手機不用重連。 */
const ML_GAP = 10 * 60e3, ML_FIRST = 30 * 864e5, ML_KEEP = 60 * 864e5, ML_NAG = 3;
let mlBusy = null, mlLast = 0, mlErr = null;
const ML = () => (S.settings.mail && S.settings.mail.url ? S.settings.mail : null);
const mlDay = at => new Date(at + 8 * 36e5).toISOString().slice(0, 10);   // 平台都用台灣時間算日期
const mlNum = v => +String(v || '').replace(/,/g, '') || 0;

/* 一封信 → 一件事；看不懂的回 null */
function mailEvent(m) {
  const s = m.subject || '', t = m.text || '', e = { id: m.id, at: m.at, day: mlDay(m.at) };
  if (/kapaipai/.test(m.from)) {
    e.plat = '卡拍拍';
    if (/驗證碼/.test(s)) return Object.assign(e, { kind: 'otp' });
    if (/出貨單列印/.test(s)) {
      const list = [...t.matchAll(/訂單\s*(\d{5,})\s*\n+\s*買家\s+\d+\s+(.*?)\s*商品總額\s*([\d,]+)\s*元/g)].map(x => ({ no: x[1], buyer: x[2].trim(), total: mlNum(x[3]) }));
      return list.length ? Object.assign(e, { kind: 'print', list }) : null;
    }
    e.kind = /取消/.test(s) ? 'cancel' : /已完成訂單/.test(s) ? 'done' : /等待付款/.test(s) ? 'unpaid' : /等待您出貨/.test(s) ? 'new' : null;
    if (!e.kind) return null;
    const a = (m.links || []).find(l => /查看訂單/.test(l[0]));
    try { e.key = a && new URL(a[1]).searchParams.get('e'); } catch (_) { /* 連結壞了就當看不懂 */ }
    const tot = t.match(/總價[:：]\s*([\d,]+)/);
    if (!e.key || !tot) return null;
    e.total = mlNum(tot[1]);
    const items = [...t.matchAll(/^(.+)\n(?:.+\n)?([\d,]+)元\s*x\s*(\d+)$/gm)].map(x => [x[1].trim(), +x[3]]), n = items.reduce((k, x) => k + x[1], 0);
    e.item = items.length ? items[0][0] + (n > 1 ? ` 等 ${n} 張` : '') : '';
    return e;
  }
  if (!/sp88\.com/.test(m.from)) return null;
  e.plat = '賣貨便';
  if (/匯款成功/.test(s)) {
    const r = t.match(/對帳單編號[:：]\s*(\w+)[\s\S]*?統計期間[:：]\s*([\d-]{10})\s*~\s*([\d-]{10})[\s\S]*?匯款日期[:：]\s*([\d-]{10})/);
    return r ? Object.assign(e, { kind: 'paid', stmt: r[1], from: r[2], to: r[3], pay: r[4] }) : null;
  }
  const no = t.match(/訂單編號[:：]?\s*(CM\d{8,})/);
  if (!no) return null;
  e.key = no[1];
  e.kind = /訂單成立/.test(s) ? 'new' : /完成取貨/.test(s) ? 'got' : /未於.*取貨/.test(s) ? 'late' : /取消/.test(s) ? 'cancel' : null;
  if (e.kind === 'new') {
    const amt = k => mlNum((t.match(new RegExp(k + '[:：]\\s*NT\\$\\s*([\\d,]+)')) || [])[1]);
    e.total = amt('訂單總額'); e.ship = amt('運費');
    if (!e.total) return null;
    e.buyer = ((t.match(/收件者資訊[:：]\s*\n?\s*(\S+)/) || [])[1] || '').slice(0, 20);
    const rows = [...t.matchAll(/^(.+)\n\$[\d,]+\n(\d+)\n\$[\d,]+$/gm)].map(x => [x[1].trim(), +x[2]]), n = rows.reduce((k, x) => k + x[1], 0);
    e.item = rows.length ? rows[0][0] + (n > 1 ? ` 等 ${n} 件` : '') : '';
    e.shop = (t.match(/賣場名稱[:：]\s*\n?\s*(.+)/) || [])[1] || '';
  }
  return e.kind ? e : null;
}

const mlOpen = o => ['todo', 'sent', 'got'].includes(orderState(o));
/* 收款帳戶：跟「登記撥款」同一套 */
function payAccDefault(cat) {
  const accs = liveAccounts().filter(a => a.type !== 'credit' && a.type !== 'venture' && a.type !== 'stock'), r = (S.settings.payAcc || {})[cat];
  return r && accs.some(a => a.id === r) ? r : (accs.find(a => /中信|中國信託/.test(a.name) && catName(cat) === '賣貨便') || accs.find(a => a.owner === 'biz') || accs[0] || {}).id;
}
/* 把事情照時間套到訂單上。first：第一次連，過去已經結束的不帶進來（可能早就記過了） */
function applyMails(mails, first) {
  const cfg = S.settings.mail, seen = cfg.seen = cfg.seen || {}, sum = { add: 0, upd: 0, paid: 0, amt: 0, skip: 0 }, fresh = new Set();
  const evs = mails.filter(m => !seen[m.id]).map(m => { seen[m.id] = m.at; return mailEvent(m); }).filter(Boolean).sort((a, b) => a.at - b.at);
  const byKey = k => S.orders.find(o => o.mail && (o.mail.key === k || (o.mail.old || []).includes(k)));
  const setSt = (o, st, day) => { o.status = st; if (!o.sentAt) o.sentAt = day; if (st === 'got' && !o.gotAt) o.gotAt = day; };
  const setTotal = (o, v) => { if (v && o.price === o.mail.price) o.price = v; if (v) o.mail.price = v; };   // 她自己改過金額就不動
  const merge = (o, gone, total) => {   // gone 併進 o
    gone.cancelFrom = gone.status; gone.status = 'cancel'; gone.cancelAt = todayStr(); gone.mail.into = o.id;
    if (gone.buyer && !o.buyer) o.buyer = gone.buyer;
    setTotal(o, total);
  };
  const lineOf = e => { const p = S.lines.find(l => /plakoro/i.test(l.name)), c = S.lines.find(l => l.id === 'cards') || S.lines[0]; return ((/plakoro/i.test(`${e.item} ${e.shop || ''}`) && p) || c || {}).id; };
  for (const e of evs) {
    const cat = catIdByName(e.plat); if (!cat) continue;
    let o = e.key ? byKey(e.key) : null;
    if (e.kind === 'new' || e.kind === 'unpaid') {
      if (!o) {
        o = S.orders.find(x => !x.mail && x.cat === cat && mlOpen(x) && (x.price === e.total || (e.ship && x.price === r2(e.total - e.ship))) && Math.abs(new Date(x.date) - new Date(e.day)) <= 2 * 864e5);   // 她已經自己記了這張：接上去，不多一張
        if (o) { o.mail = { key: e.key, price: null, at: e.at }; sum.upd++; }
        else {
          o = { id: uid(), cat, buyer: e.buyer || '', item: e.item, price: e.total, ship: e.ship || 0, fee: 0, date: e.day, status: 'todo', line: lineOf(e), created: Date.now(), mail: { key: e.key, price: e.total, at: e.at, auto: true } };
          S.orders.push(o); fresh.add(o.id); sum.add++;
        }
      } else if (mlOpen(o)) setTotal(o, e.total);
      if (e.kind === 'unpaid') o.mail.unpaid = true; else delete o.mail.unpaid;
    } else if (e.kind === 'print') {
      const left = [], open = () => S.orders.filter(x => x.cat === cat && orderState(x) === 'todo' && !(x.mail && x.mail.unpaid));
      const hit = (x, en) => { x.mail = x.mail || { price: null, at: e.at }; x.mail.no = en.no; x.mail.printed = e.day; if (!x.buyer) x.buyer = en.buyer; };
      for (const en of e.list) {
        const x = S.orders.find(x => x.mail && x.mail.no === en.no);
        if (x) { if (mlOpen(x)) { setTotal(x, en.total); hit(x, en); } } else left.push(en);
      }
      const nos = new Set(e.list.map(x => x.no));
      for (const en of left) {
        const c = open().filter(x => !(x.mail && x.mail.no) && x.price === en.total);
        if (c.length) { hit(c.find(x => !x.buyer || x.buyer === en.buyer) || c[0], en); sum.upd++; continue; }
        const pairs = open().filter(x => x.mail && x.mail.auto && !x.mail.no).flatMap(a => open().filter(b => b !== a && b.mail && b.mail.auto && b.mail.no && !nos.has(b.mail.no) && b.buyer === en.buyer && r2(a.price + b.price) === en.total).map(b => [a, b]));
        if (pairs.length === 1) { merge(pairs[0][0], pairs[0][1], en.total); hit(pairs[0][0], en); sum.upd++; }
      }
      for (const x of open()) if (x.mail && x.mail.no && x.mail.printed && x.mail.printed <= e.day && !nos.has(x.mail.no)) { setSt(x, 'sent', x.mail.printed); sum.upd++; }   // 上次還在「尚未出貨」，這次不在了
    } else if (e.kind === 'paid') {
      if (!first) mlPaid(e, cat, sum);
      else for (const x of S.orders) if (fresh.has(x.id) && x.cat === cat && orderState(x) === 'got' && x.gotAt >= e.from && x.gotAt <= e.to) x.settled = true;
    } else if (e.kind === 'otp') cfg.otp = e.at;
    else if (!o) sum.skip++;   // 太早以前成立的單，不知道金額，不亂猜
    else if (!mlOpen(o)) continue;
    else if (e.kind === 'cancel') { o.cancelFrom = orderState(o); if (o.cancelFrom !== 'todo' && o.ship > 0 && isMyship(o)) o.shipLost = true; o.status = 'cancel'; o.cancelAt = e.day; sum.upd++; }
    else if (e.kind === 'late') { if (orderState(o) === 'todo') setSt(o, 'sent', e.day); o.mail.late = e.day; sum.upd++; }
    else {
      const diff = e.total ? r2(e.total - (o.mail.price == null ? o.price : o.mail.price)) : 0;
      const gone = diff > 0 && o.mail.auto ? S.orders.filter(x => x !== o && x.cat === cat && x.mail && x.mail.auto && mlOpen(x) && orderState(x) !== 'got' && x.price === diff && x.mail.at < o.mail.at) : [];
      if (gone.length === 1) merge(o, gone[0], e.total); else if (e.total && o.mail.price != null) setTotal(o, e.total);
      setSt(o, 'got', e.day); o.mail.doneAt = e.at; delete o.mail.late; delete o.mail.unpaid; sum.upd++;
    }
  }
  if (first) {   // 已經結束的，和卡拍拍已經進餘額的（不知道提領了沒），不帶進來
    const drop = S.orders.filter(o => fresh.has(o.id) && (!mlOpen(o) || (orderState(o) === 'got' && !isMyship(o))));
    S.orders = S.orders.filter(o => !drop.includes(o)); sum.add -= drop.length; sum.old = drop.length;
  }
  const old = Date.now() - ML_KEEP;
  for (const k of Object.keys(seen)) if (seen[k] < old) delete seen[k];
  cfg.last = Math.max(cfg.last || 0, ...mails.map(m => m.at));
  return sum;
}
/* 賣貨便匯款成功：這段期間取貨的訂單就是這次撥的，自動記成收入。不同事業線分開記 */
function mlPaid(e, cat, sum) {
  if (S.txns.some(t => t.mail === e.stmt)) return;
  const list = S.orders.filter(o => o.cat === cat && orderState(o) === 'got' && o.gotAt >= e.from && o.gotAt <= e.to);
  if (!list.length) return;
  const net = r2(list.reduce((s, o) => s + orderNet(o), 0));
  if (S.txns.some(t => t.type === 'income' && t.cat === cat && !t.orders && !t.mail && t.date >= addDays(e.pay, -1) && t.date <= addDays(e.pay, 5) && Math.abs(t.amount - net) <= Math.max(10, net * 0.05))) {   // 她已經自己記了這筆收入
    for (const o of list) o.settled = true; sum.upd += list.length; return;
  }
  const acc = payAccDefault(cat); if (!acc || !(net > 0)) return;
  const by = new Map(); for (const o of list) { const k = o.line && lineIdx.has(o.line) ? o.line : ''; by.set(k, (by.get(k) || []).concat(o)); }
  let lost = S.orders.filter(o => o.cat === cat && o.shipLost && !(o.shipLostPaid && (o.shipLostPaid === 'settled' || S.txns.some(t => t.id === o.shipLostPaid))));   // 沒取貨的運費，跟「登記撥款」一樣從這次扣
  for (const [line, os] of by) {
    const gross = r2(os.reduce((s, o) => s + orderNet(o), 0)), cut = r2(lost.reduce((s, o) => s + (+o.ship || 0), 0)), v = gross > cut ? r2(gross - cut) : gross; if (!(v > 0)) continue;
    const t = { id: uid(), type: 'income', amount: v, acc, to: null, cat, note: `賣貨便撥款 ${os.length} 張（自動）`, date: e.pay, created: Date.now(), batch: null, rec: null, orders: os.map(o => o.id), mail: e.stmt };
    if (line) t.line = line;
    S.txns.push(t); for (const o of os) o.paidTxn = t.id;
    if (gross > cut) { for (const o of lost) o.shipLostPaid = t.id; lost = []; }
    sum.paid += os.length; sum.amt = r2(sum.amt + v);
  }
}

async function mlCall(cfg, since, skip) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 90e3);
  let j;
  try {   // 不能加自訂標頭：Apps Script 不回應瀏覽器的預先檢查
    const r = await fetch(cfg.url, { method: 'POST', body: JSON.stringify({ key: cfg.key, since, skip }), redirect: 'follow', credentials: 'omit', signal: ctl.signal });
    j = JSON.parse(await r.text());
  } catch (_) { throw new Error(navigator.onLine === false ? '沒有網路' : '讀不到信'); } finally { clearTimeout(tm); }
  if (j && j.error === 'auth') throw new Error('這個網址已經連了別支手機。要換成這支，到小程式上面選 reset 按「執行」，再連一次');
  if (j && j.error) throw new Error('Google 那邊出錯：' + (j.msg || j.error));
  if (!j || j.app !== 'gongsi-mail' || !Array.isArray(j.mails)) throw new Error('這個網址不是讀信小程式');
  return j;
}
/* 讀信並套用。設定時傳 cfg（還沒存起來的），成功才存 */
function mailSync(manual, cfg = ML()) {
  if (!cfg || readOnly || !S) return Promise.resolve(null);
  if (mlBusy) return mlBusy;
  if (!manual && (navigator.onLine === false || Date.now() - mlLast < ML_GAP)) return Promise.resolve(null);
  mlLast = Date.now();
  return mlBusy = mlRun(cfg).then(r => { mlErr = null; return r; }, e => { console.warn('讀信', e); mlErr = e.message; if (manual) throw e; return null; })
    .finally(() => { mlBusy = null; const el = $('#ml-status'); if (el) { el.textContent = mlStatus(); el.classList.toggle('alert', !!mlErr); } });
}
async function mlRun(cfg) {
  const got = [], ign = []; let j;
  const first = !cfg.last, since = first ? Date.now() - ML_FIRST : cfg.last - 3 * 864e5;
  do { j = await mlCall(cfg, since, Object.keys(cfg.seen || {}).concat(got.map(m => m.id), ign)); got.push(...j.mails); ign.push(...(j.ignore || [])); } while (j.more && j.mails.length + (j.ignore || []).length);
  const setup = cfg !== ML();
  if (!setup) for (let i = 0; sheetClose && i < 60; i++) await abWait(5000);   // 正在記帳或改訂單，等關掉再套用，免得互相蓋掉
  if (!setup && ML() !== cfg) return null;   // 等的時候關掉了，或還原了別份備份
  if (!setup && sheetClose) return null;
  if (first) { await snapshot('第一次讀訂單信前'); if (!setup && ML() !== cfg) return null; }
  if (setup) S.settings.mail = cfg;
  reindex();
  const changed = got.some(m => !(cfg.seen || {})[m.id]), sum = applyMails(got, first);
  if (first && !cfg.last) cfg.last = Date.now();
  cfg.ok = Date.now(); for (const id of ign) cfg.seen[id] = Date.now();
  if (changed || first || ign.length || Date.now() - (cfg.okSaved || 0) > 864e5) { cfg.okSaved = cfg.ok; reindex(); save(); render({ keep: true }); }
  if (!first && (sum.add || sum.paid)) toast([sum.add ? `新訂單 ${sum.add} 張` : '', sum.paid ? `賣貨便撥款 ${money(sum.amt)} 已記好` : ''].filter(Boolean).join('，'));
  return sum;
}
function mlStatus() {
  const cfg = ML(); if (!cfg) return '';
  if (mlBusy) return '正在讀信…';
  const at = cfg.ok ? `上次讀信：${abWhen(cfg.ok)}` : '還沒讀過信';
  return mlErr ? `${mlErr}，等一下會再試。${at}` : at;
}
/* 還原備份時：備份裡沒有連線設定，就沿用這支手機的（重新讀一次信，不會重複） */
const keepMail = next => { const m = S && S.settings.mail; if (S && S.settings.mailKey && !next.settings.mailKey) next.settings.mailKey = S.settings.mailKey; if (m && m.url && !(next.settings.mail && next.settings.mail.url)) next.settings.mail = { url: m.url, key: m.key }; return next; };

/* 卡拍拍已經進餘額、還沒提領的 */
const kppBalance = () => S.orders.filter(o => o.cat === catIdByName('卡拍拍') && orderState(o) === 'got');
/* 自動進來的單只提醒前幾天；印了出貨單、還沒付款的不用催 */
const mlQuiet = o => !!(o.mail && o.mail.auto && (o.mail.unpaid || o.mail.printed || addDays(o.date, ML_NAG) < todayStr()));
const mlNote = o => !o.mail ? '' : orderState(o) === 'cancel' && o.mail.into ? '跟同一個買家的另一張併單' : orderState(o) === 'todo' ? (o.mail.unpaid ? '等買家付款' : o.mail.printed ? `${md(o.mail.printed)} 印了出貨單` : '') : orderState(o) === 'sent' && o.mail.late ? '到店三天還沒取' : '';
function mailReminders(add) {
  const cfg = ML(); if (!cfg) return;
  for (const t of S.txns) if (t.mail && t.date >= addDays(todayStr(), -14)) { const key = `mailpaid|${t.id}`; add({ key, icon: '🏪', title: '賣貨便撥款記好了', sub: `${(t.orders || []).length} 張，跟存摺不同就點這裡改`, amt: t.amount, tap: () => openEditor(t), label: '知道了', done: () => remHide(key, '好，這筆留在記錄裡') }); }
  const list = kppBalance().filter(o => o.mail && o.mail.doneAt < (cfg.otp || 0));
  if (list.length) { const key = `mailotp|${cfg.otp}`, go = () => openPayout(list[0].cat, list.map(o => o.id)); add({ key, icon: '🃏', title: `卡拍拍提領 ${list.length} 張`, sub: `${md(mlDay(cfg.otp))} 好像提領了，錢進來再按`, amt: list.reduce((s, o) => s + orderNet(o), 0), tap: go, label: '已入帳', done: go }); }
  if (cfg.ok && Date.now() - cfg.ok > 3 * 864e5 && mlErr) { const key = `mailerr|${mlDay(cfg.ok)}`; add({ key, icon: '📬', title: '好幾天讀不到訂單信', sub: mlErr, tap: () => { U.page = 'orders'; render(); }, label: '知道了', done: () => remHide(key, '先收起來') }); }
}

const ML_SRC = 'https://github.com/l46141111/gongsi-ledger/tree/main/mail-reader';
function mailCard() {
  const cfg = ML();
  if (!cfg) return h('section', { class: 'card' }, h('h2', { text: '自動記訂單' }),
    h('p', { class: 'note', text: '卡拍拍、賣貨便寄信來，訂單就自己進來，取貨、完成、取消也會自己改。設定一次就好，建議用電腦。' }),
    h('button', { class: 'btn primary block', onclick: () => mailSetup(), text: '📬 開始設定' }));
  return h('section', { class: 'card' }, h('h2', { text: '自動記訂單：開著' }),
    h('p', { id: 'ml-status', class: 'note' + (mlErr ? ' alert' : ''), role: 'status', text: mlStatus() }),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn', onclick: async e => { const b = e.currentTarget; b.disabled = true; const p = mailSync(true); $('#ml-status').textContent = mlStatus(); try { const r = await p; toast(r && (r.add || r.upd || r.paid) ? `新訂單 ${r.add} 張，更新 ${r.upd + r.paid} 張` : '沒有新的訂單信'); } catch (err) { toast(err.message); } b.disabled = false; }, text: '現在讀信' }),
      h('button', { class: 'btn', onclick: mailOptions, text: '設定' })));
}
function mailAccSelect() {
  const cat = catIdByName('賣貨便'), accs = liveAccounts().filter(a => a.type !== 'credit' && a.type !== 'venture' && a.type !== 'stock'), def = payAccDefault(cat);
  return h('select', { 'aria-label': '賣貨便的錢進哪個帳戶', onchange: e => { if (!ML()) return; S.settings.payAcc = Object.assign({}, S.settings.payAcc, { [cat]: e.target.value }); save(); } }, accs.map(a => h('option', { value: a.id, selected: a.id === def ? true : null, text: `${ACC_EMOJI[a.type]} ${a.name}` })));
}
function mailOptions() {
  openSheet('自動記訂單', h('div', {},
    h('label', { class: 'field' }, h('span', { text: '賣貨便的錢進哪個帳戶' }), mailAccSelect()),
    h('p', { class: 'note small', style: { marginTop: 0 }, text: '賣貨便寄「匯款成功」來，會自動記成收入。金額是訂單扣掉運費算的，買家刷卡的手續費信裡沒寫，跟存摺不同就點進去改。卡拍拍要你提領完按一下。' }),
    h('button', { class: 'btn danger block', onclick: () => { if (!confirm('關掉自動記訂單？已經進來的訂單會留著。')) return; delete S.settings.mail; mlErr = null; save(); closeSheet(); render({ keep: true }); toast('已關掉'); }, text: '關掉自動記訂單' })));
}
function mailSetup() {
  const msg = h('p', { class: 'small', role: 'status', style: { minHeight: '1.6em', margin: '10px 0 0' } });
  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('alert', !!bad); };
  const input = h('input', { type: 'url', inputmode: 'url', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://script.google.com/…/exec' }), acc = mailAccSelect();
  const go = h('button', { class: 'btn primary block', text: '連上' });
  go.addEventListener('click', async () => {
    go.disabled = true;
    try {
      let u; try { u = new URL(input.value.trim()); } catch (_) { throw new Error('先貼上網址'); }
      if (!/\/exec$/.test(u.pathname)) throw new Error('網址結尾要是 /exec，再複製一次');
      if (u.hostname !== 'script.google.com' && u.hostname !== '127.0.0.1') throw new Error('網址要是 script.google.com 開頭');
      const key = S.settings.mailKey = S.settings.mailKey || b64e(crypto.getRandomValues(new Uint8Array(36))); await flush();   // 小程式只認第一把鑰匙：先存好，斷線或關掉再開都用同一把
      say('正在讀最近 30 天的信，大約一分鐘…');
      const r = await mailSync(true, { url: u.origin + u.pathname, key });
      if (!ML()) throw new Error('沒有連上，再試一次');
      const cat = catIdByName('賣貨便'); if (cat && acc.value) S.settings.payAcc = Object.assign({}, S.settings.payAcc, { [cat]: acc.value }); save();
      if (msg.isConnected) closeSheet(); render({ keep: true });
      toast(`連上了，${r && r.add ? `帶進 ${r.add} 張進行中的訂單` : '現在沒有進行中的訂單'}`);
    } catch (e) { say(e.message === '讀不到信' ? '連不上。檢查部署時「誰可以存取」選的是不是「所有人」，也要按過允許' : e.message, true); }
    go.disabled = false;
  });
  openSheet('設定自動記訂單', h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: '在你自己的 Google 帳號放一個小程式，只能讀這兩家的信，不能刪也不能寄。免費，不用信用卡。用收訂單信的那個 Google 帳號做。' }),
    h('ol', { class: 'steps' },
      h('li', {}, '打開', h('a', { class: 'link', href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener', text: 'Google Apps Script 新專案' }), '，左邊齒輪「專案設定」勾「在編輯器中顯示 appsscript.json」。'),
      h('li', {}, '回左邊「編輯器」，把', h('a', { class: 'link', href: ML_SRC, target: '_blank', rel: 'noopener', text: '這兩個檔案' }), '的內容各自整個貼上蓋掉，存檔：Code.gs 貼到「程式碼.gs」，appsscript.json 貼到同名的那個。'),
      h('li', { text: '右上「部署 → 新增部署作業」，類型選「網頁應用程式」，誰可以存取選「所有人」（不是「已登入 Google 帳戶的所有人」），按「部署」。' }),
      h('li', { text: '按「授予存取權」選你的帳號。看到「Google 尚未驗證」，按「進階」再按「前往」，然後允許。這是你自己的程式，所以沒有驗證。' }),
      h('li', { text: '複製「網頁應用程式」的網址，貼到下面。' })),
    h('label', { class: 'field' }, h('span', { text: '小程式的網址' }), input),
    h('label', { class: 'field' }, h('span', { text: '賣貨便的錢進哪個帳戶' }), acc), go, msg), { tall: true });
}
document.addEventListener('visibilitychange', () => { if (S && document.visibilityState === 'visible') mailSync(); });
window.addEventListener('online', () => { if (S) mailSync(); });
