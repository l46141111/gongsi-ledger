/* ============ indexes & math ============ */
let catMap = new Map(), accMap = new Map();
let lineIdx = new Map();
function reindex() { catMap = new Map(S.categories.map(c => [c.id, c])); accMap = new Map(S.accounts.map(a => [a.id, a])); lineIdx = new Map((S.lines || []).map(l => [l.id, l])); }
const lineOf = t => (t.line && lineIdx.has(t.line)) ? t.line : (S.lines[0] ? S.lines[0].id : '');
const lineName = id => { const l = lineIdx.get(id); return l ? l.name : ''; };
const multiLine = () => S.lines.length > 1;
const scopeOf = t => { const c = catMap.get(t.cat); return c ? c.scope : 'per'; };
const catName = id => { const c = catMap.get(id); return c ? c.name : '（已刪除類別）'; };
const accName = id => { const a = accMap.get(id); return a ? a.name : '（已刪除帳戶）'; };
const sortedCats = (scope, kind, withArchived) => S.categories.filter(c => c.scope === scope && c.kind === kind && (withArchived || !c.archived)).sort((a, b) => a.order - b.order);
const liveAccounts = () => S.accounts.filter(a => !a.archived).sort((a, b) => a.order - b.order);

/* 投資項目（例如入股別人的店）是另外一包錢：別人給的資金、轉進去的錢、還款和利息都「另計」，
   不算進收入、支出、結餘、圖表、預算和淨資產，只在投資項目卡片看 */
const isVenAcc = id => { const a = accMap.get(id); return !!a && a.type === 'venture'; };
const sepOf = t => (t.ven && accMap.has(t.ven) ? t.ven : null) || (isVenAcc(t.acc) ? t.acc : null) || (t.type === 'transfer' && isVenAcc(t.to) ? t.to : null);
/* 投資類別（ETF 定期定額這類）：錢真的花出去，但不算個人或工作室的支出 */
const isInvest = t => t.type === 'expense' && !!(catMap.get(t.cat) || {}).invest;
function summarize(list) {
  const mk = () => ({ inc: 0, exp: 0, ci: new Map(), ce: new Map(), n: 0, byLine: new Map() });
  const r = { biz: mk(), per: mk(), tr: 0, sepInc: 0, sepExp: 0, invest: 0 };
  for (const t of list) {
    if (t.type === 'transfer') { r.tr += t.amount; continue; }
    if (sepOf(t)) { if (t.type === 'income') r.sepInc += t.amount; else r.sepExp += t.amount; continue; }
    if (isInvest(t)) { r.invest += t.amount; continue; }
    const s = r[scopeOf(t)]; s.n++;
    if (s === r.biz) { const ln = lineOf(t); const v = s.byLine.get(ln) || { inc: 0, exp: 0 }; if (t.type === 'income') v.inc += t.amount; else v.exp += t.amount; s.byLine.set(ln, v); }
    if (t.type === 'income') { s.inc += t.amount; s.ci.set(t.cat, (s.ci.get(t.cat) || 0) + t.amount); }
    else { s.exp += t.amount; s.ce.set(t.cat, (s.ce.get(t.cat) || 0) + t.amount); }
  }
  return r;
}
function balances(upto) {
  const m = new Map(S.accounts.map(a => [a.id, +a.initial || 0]));
  const add = (id, v) => { if (m.has(id)) m.set(id, m.get(id) + v); };
  for (const t of S.txns) {
    if (upto && t.date > upto) continue;
    if (t.type === 'expense') add(t.acc, -t.amount);
    else if (t.type === 'income') add(t.acc, t.amount);
    else { add(t.acc, -t.amount); add(t.to, t.amount); }
  }
  return m;
}
const netWorth = bal => S.accounts.filter(a => !a.exclude && !a.archived && a.type !== 'venture').reduce((s, a) => s + (bal.get(a.id) || 0), 0);
/* periods: a "month" can start on any day (自訂財務月起始日) */
const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return ds(new Date(y, m - 1, d + n)); };
function monthRange(y, m) {
  const s = S.settings.monthStart || 1;
  if (s <= 1) return [`${ym(y, m)}-01`, `${ym(y, m)}-${pad(lastDay(y, m))}`];
  return [clampDate(y, m - 1, s), addDays(clampDate(y, m, s), -1)];
}
const yearRange = y => [monthRange(y, 1)[0], monthRange(y, 12)[1]];
const periodRange = p => p.mode === 'year' ? yearRange(p.y) : monthRange(p.y, p.m);
const inRange = ([a, b]) => S.txns.filter(t => t.date >= a && t.date <= b);
function fiscalOf(date) {
  const [y, m, d] = date.split('-').map(Number); const s = S.settings.monthStart || 1;
  if (s > 1 && d >= s) return m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
  return { y, m };
}
const rangeLabel = ([a, b]) => `${+a.slice(5, 7)}/${+a.slice(8)} – ${+b.slice(5, 7)}/${+b.slice(8)}`;
function customSpent(cb, list) {
  const set = new Set(cb.cats || []);
  return list.reduce((s, t) => {
    if (t.type !== 'expense' || scopeOf(t) !== cb.scope || sepOf(t) || isInvest(t)) return s;
    const hit = set.has(t.cat);
    return (cb.mode === 'exclude' ? !hit : hit) ? s + t.amount : s;
  }, 0);
}
const sortTx = list => list.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));

function money(n, o = {}) {
  if (S.settings.hide) return '••••';
  n = r2(n);
  const s = Math.abs(n).toLocaleString('zh-TW', { maximumFractionDigits: 2 });
  return (n < 0 ? '−' : (o.sign && n > 0 ? '+' : '')) + '$' + s;
}
function compact(n) {
  if (S.settings.hide) return '•••';
  const a = Math.abs(n); let s;
  if (a >= 1e8) s = (Math.round(a / 1e7) / 10) + '億';
  else if (a >= 1e4) s = (Math.round(a / 1e3) / 10) + '萬';
  else s = Math.round(a).toLocaleString('zh-TW');
  return (n < 0 ? '−' : '') + s;
}
function niceMax(v) {
  if (v <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/* ============ recurring ============ */
function nextDate(date, freq, day) {
  const [y, m, d] = date.split('-').map(Number);
  if (freq === 'weekly') return ds(new Date(y, m - 1, d + 7));
  if (freq === 'monthly') return clampDate(y, m + 1, day || d);
  if (freq === 'yearly') return clampDate(y + 1, m, day || d);
  return null;
}
/* 只提醒的固定收支：到期前後出現在提醒，記了一筆（或過期一週）就換到下一期 */
function remindMatch(r) {
  const lo = addDays(r.next, -7), hi = addDays(r.next, 7), key = (r.note || '').toLowerCase().replace(/\s|月費|費/g, '');
  const only = S.recurring.filter(x => x.cat === r.cat && x.remind).length === 1;
  return S.txns.find(t => t.id !== r.lastMatch && !(r.doneAt && t.date <= r.doneAt) && t.type === r.type && t.cat === r.cat && t.date >= lo && t.date <= hi && (t.remindOf === r.id ||
    (Math.abs(t.amount - r.amount) <= Math.max(10, r.amount * 0.15) && (!key || r.type === 'income' || (t.note || '').toLowerCase().replace(/\s/g, '').includes(key) || (!t.note && only))))) || null;
}
function advanceReminders() {
  const today = todayStr(); let moved = 0;
  for (const r of S.recurring) {
    if (!r.active || !r.remind || !r.next) continue;
    let g = 0;
    let m = null;
    while (r.next && g++ < 60 && (r.next < addDays(today, -7) || (r.next <= addDays(today, 7) && (m = remindMatch(r))))) {
      if (m) { r.lastMatch = m.id; m = null; }
      r.next = nextDate(r.next, r.freq, r.day); moved++;
      if (r.end && r.next > r.end) { r.active = false; break; }
    }
  }
  if (moved) save();
  return moved;
}
const instNote = (b, k, n) => `${b ? b + ' ' : ''}分期 ${k}/${n}`;
/* 分期付款：第一期放零頭，其他每期一樣；之後每期到期日自動記到同一張卡 */
function instPlan(total, n) { const per = Math.floor(total / n); return per > 0 ? { per, first: r2(total - per * (n - 1)) } : null; }
function runRecurring() {
  const today = todayStr(); let n = 0;
  advanceReminders();
  for (const r of S.recurring) {
    if (!r.active || !r.next || r.remind) continue;
    let guard = 0;
    while (r.next <= today && guard++ < 400) {
      if (r.end && r.next > r.end) { r.active = false; break; }
      const t = { id: uid(), type: r.type, amount: r.amount, acc: r.acc, to: r.to || null, cat: r.cat || null, note: r.note || '', date: r.next, created: Date.now() + n, batch: null, rec: r.id };
      if (r.ven) t.ven = r.ven;
      if (r.noSettle && t.type === 'transfer') t.noSettle = true;
      if (r.line && t.type !== 'transfer') t.line = r.line;
      if (r.inst) { const k = r.inst.k || 1; t.inst = { id: r.inst.id, k, n: r.inst.n, total: r.inst.total }; t.note = instNote(r.note, k, r.inst.n); r.inst.k = k + 1; }
      if (r.dca) { const hd = S.holdings.find(x => x.id === r.dca); if (hd) { t.hold = hd.id; t.dcaPlan = r.amount; const q = S.quotes[qKey(hd)]; if (q && Date.now() - (q.at || 0) < 4 * 864e5) t.sh = estShares(hd, r.amount);
        const f = S.quotes.FX_USDTWD; if (hd.mkt === 'us' && f && f.p > 0 && Date.now() - (f.at || 0) < 4 * 864e5) t.fx = f.p; } }
      S.txns.push(t);
      n++; r.next = nextDate(r.next, r.freq, r.day);
    }
  }
  if (n) { settleDCA(); save(); setTimeout(() => toast(`已自動記入 ${n} 筆固定收支`), 300); }
  return n;
}

/* ============ UI primitives ============ */
let toastT;
function toast(msg) { const t = $('#toast'); t.classList.remove('act'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
function toastAction(msg, label, fn, ms = 5000) {
  const t = $('#toast'); t.replaceChildren(h('span', { text: msg }), h('button', { class: 'toast-act', type: 'button', onclick: () => { clearTimeout(toastT); t.classList.remove('show', 'act'); fn(); }, text: label }));
  t.classList.add('show', 'act'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show', 'act'), ms);
}
let sheetClose = null;
function openSheet(title, body, o = {}) {
  const root = $('#sheet-root');
  const close = () => { root.replaceChildren(); sheetClose = null; document.body.style.overflow = ''; if (o.onClose) o.onClose(); };
  sheetClose = close;
  const sheet = h('div', { class: 'sheet' + (o.tall ? ' tall' : '') + (o.full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' },
      h('button', { class: 'icon-btn', 'aria-label': '關閉', onclick: close, text: '✕' }),
      h('h3', { text: title }),
      o.headRight || h('span', { style: { width: '36px' } })),
    o.raw ? body : h('div', { class: 'sheet-body' }, body));
  root.replaceChildren(h('div', { class: 'backdrop', onclick: close }), sheet);
  document.body.style.overflow = 'hidden';
  return close;
}
const closeSheet = () => { if (sheetClose) sheetClose(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
function seg(options, value, onChange, cls = '') {
  return h('div', { class: 'seg ' + cls, role: 'tablist' }, options.map(([v, label, extra]) =>
    h('button', { class: (v === value ? 'on ' : '') + (extra || ''), role: 'tab', 'aria-selected': v === value ? 'true' : 'false', onclick: () => onChange(v), text: label })));
}
const scopeTag = s => h('span', { class: 'tag' }, h('span', { class: 'dot ' + s }), SCOPE[s]);
const kpi = (k, v, cls) => h('div', { class: 'kpi' }, h('div', { class: 'k', text: k }), h('div', { class: 'v ' + (v === '$0' || v === '+$0' ? '' : cls || ''), text: v }));
function progress(label, val, total, scope) {
  const pct = total > 0 ? Math.min(100, val / total * 100) : 0;
  const over = val > total;
  return h('div', { class: 'progress' },
    h('div', { class: 'top' }, h('span', { text: label }),
      h('span', { class: over ? 'over' : '', text: `${money(val)} / ${money(total)}${over ? '（超過 ' + money(val - total) + '）' : ''}` })),
    h('div', { class: 'ptrack' }, h('div', { class: 'pfill', style: { width: pct + '%', background: over ? 'var(--alert-bar)' : `var(--${scope})` } })));
}
function goList(f) { U.tab = 'home'; U.page = null; U.f = Object.assign({ scope: 'all', cat: null, acc: null, q: '', day: null, line: null }, f); U.select = null; render(); }

