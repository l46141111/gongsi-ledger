/* ============ state ============ */
let S = null;
const now0 = new Date();
const U = {
  tab: 'home', page: null,
  period: { mode: 'month', y: now0.getFullYear(), m: now0.getMonth() + 1 },
  year: now0.getFullYear(),
  f: { scope: 'per', cat: null, acc: null, q: '', day: null, line: null },
  listMode: 'list', select: null, catTab: 'biz-expense', showSearch: false
};

function rule(o) { return Object.assign({ id: uid(), kind: '', cat: '', before: '', noteHas: '', noteEmpty: false, amounts: '', member: '', scope: 'biz', line: '', target: '' }, o); }
function defaultRules() {
  return [
    rule({ noteHas: 'plakoro', kind: 'expense', scope: 'biz', line: 'plakoro', target: '樣品研究' }),
    rule({ noteHas: 'plakoro', kind: 'income', scope: 'biz', line: 'plakoro', target: '' }),
    rule({ cat: '卡牌牌', before: '2026-05-01', scope: 'per', target: '收藏' }),
    rule({ cat: '娛樂', scope: 'per' }),
    rule({ noteHas: '戰術牌組', scope: 'per', target: '收藏' }),
    rule({ cat: '卡牌牌', noteEmpty: true, amounts: '60, 120', line: 'cards', target: '運費' }),
    rule({ cat: '卡牌牌', line: 'cards', target: '進貨' }),
    rule({ cat: '副業', line: 'cards', target: '進貨' }),
    rule({ cat: '卡拍拍', line: 'cards', target: '卡拍拍' }),
    rule({ noteHas: 'clove, jtcc, dopa', line: 'cards', target: '進貨' }),
    rule({ cat: '賣貨便', scope: 'per', target: '二手出售' })
  ];
}
const DEFAULT_LINES = () => [{ id: 'cards', name: '卡牌', emoji: '🃏' }, { id: 'plakoro', name: 'PLAKORO', emoji: '🎲' }];
const BIZ_EXTRA = [['expense', '🖨️', '3D列印耗材'], ['expense', '🛠️', '設備工具'], ['expense', '🔍', '樣品研究'], ['income', '🏪', '賣貨便']];
const CHANNEL_ICON = { '卡拍拍': 'kpp', '轉交': 'handoff', '面交': 'meet', '賣貨便': 'myship', '匯款後店到店': 'c2c' };
function defaultState() {
  let o = 0;
  const acc = (name, type) => ({ id: uid(), name, type, initial: 0, order: o++, archived: false, closeDay: null, exclude: false, owner: 'per' });
  const accounts = [acc('現金', 'cash'), acc('元大銀行', 'bank'), acc('信用卡', 'credit'), acc('股票', 'stock')];
  const categories = [];
  const add = (scope, kind, list) => list.forEach(([emoji, name], i) => categories.push({ id: uid(), scope, kind, emoji, name, order: i, archived: false }));
  add('biz', 'expense', [['📦', '進貨'], ['🚚', '運費'], ['🧾', '手續費'], ['🛍️', '包材耗材'], ['🖨️', '3D列印耗材'], ['🛠️', '設備工具'], ['🔍', '樣品研究'], ['✈️', '補貨旅費'], ['🧩', '其他成本']]);
  add('biz', 'income', [['🃏', '卡拍拍'], ['🤲', '轉交'], ['🤝', '面交'], ['🏪', '賣貨便'], ['🏬', '匯款後店到店'], ['💰', '其他收入']]);
  categories.forEach(c => { if (c.scope === 'biz' && c.kind === 'income') c.icon = CHANNEL_ICON[c.name]; });
  add('per', 'expense', [['🍱', '餐飲'], ['🚌', '交通'], ['🧴', '日用品'], ['🎮', '娛樂'], ['🎴', '收藏'], ['🏠', '居住'], ['📱', '電信網路'], ['👕', '服飾'], ['📚', '學業'], ['💊', '醫療'], ['🎁', '人情'], ['🧩', '其他']]);
  add('per', 'income', [['💼', '薪資'], ['🎓', '獎助學金'], ['📈', '投資收益'], ['🧧', '其他收入']]);
  return {
    v: 2, accounts, categories, txns: [], recurring: [], annual: [], imports: [], rules: defaultRules(), goals: [], lines: DEFAULT_LINES(), holdings: [], quotes: {}, templates: [], orders: [], einv: null,
    budgets: { perTotal: 0, bizGoal: 0, cat: {}, custom: [] },
    settings: { hide: false, lastBackup: null, last: {}, lastScope: 'per', onboarded: false, monthStart: 1, weekStart: 0, lock: null, remindDays: 5, settleFrom: `${new Date().getFullYear()}-01-01` }
  };
}
function migrate(s) {
  const d = defaultState();
  for (const k of Object.keys(d)) if (s[k] == null) s[k] = d[k];
  s.budgets = Object.assign({ perTotal: 0, bizGoal: 0, cat: {}, custom: [] }, s.budgets);
  if (!Array.isArray(s.budgets.custom)) s.budgets.custom = [];
  if (!Array.isArray(s.goals)) s.goals = [];
  if (!Array.isArray(s.annual)) s.annual = [];
  if (!Array.isArray(s.templates)) s.templates = [];
  if (!Array.isArray(s.orders)) s.orders = [];
  if (s.einv && !Array.isArray(s.einv.skip)) s.einv.skip = [];
  s.settings = Object.assign({}, d.settings, s.settings);
  s.accounts.forEach(a => { if (a.exclude == null) a.exclude = false; if (a.initial == null) a.initial = 0; if (!a.owner) a.owner = 'per'; });
  if (!Array.isArray(s.lines) || !s.lines.length) s.lines = DEFAULT_LINES();
  if ((s.v || 1) < 2) {
    // v2: PLAKORO becomes a studio business line; past PLAKORO spending counts as studio cost
    for (const [kind, emoji, name] of BIZ_EXTRA) if (!s.categories.some(c => c.scope === 'biz' && c.kind === kind && c.name === name)) s.categories.push({ id: uid(), scope: 'biz', kind, emoji, name, order: s.categories.filter(c => c.scope === 'biz' && c.kind === kind).length, archived: false });
    s.rules = (s.rules || []).map(r => {
      if (r.noteHas && /plakoro/i.test(r.noteHas)) { const rest = splitList(r.noteHas).filter(k => !/plakoro/i.test(k)).join(', '); return rest ? Object.assign({}, r, { noteHas: rest }) : null; }
      return r;
    }).filter(Boolean).map(r => r.scope === 'biz' && !r.line ? Object.assign({}, r, { line: 'cards' }) : r);
    s.rules.unshift(rule({ noteHas: 'plakoro', kind: 'expense', scope: 'biz', line: 'plakoro', target: '樣品研究' }), rule({ noteHas: 'plakoro', kind: 'income', scope: 'biz', line: 'plakoro', target: '' }));
    if (!s.rules.some(r => r.cat === '副業')) s.rules.push(rule({ cat: '副業', line: 'cards', target: '進貨' }));
    if (!s.rules.some(r => r.cat === '賣貨便')) s.rules.push(rule({ cat: '賣貨便', scope: 'per', target: '二手出售' }));
    const cat = (kind, name) => s.categories.find(c => c.scope === 'biz' && c.kind === kind && c.name === name);
    const cm = new Map(s.categories.map(c => [c.id, c]));
    for (const t of s.txns) {
      if (t.type === 'transfer' || !/plakoro/i.test(t.note || '')) continue;
      const c = cm.get(t.cat);
      if (c && c.scope === 'biz') t.line = 'plakoro';
      else if (t.type === 'expense') { t.cat = cat('expense', '樣品研究').id; t.line = 'plakoro'; }
    }
    s.v = 2;
  }
  if (s.settings && !s.settings.dcaFee0) {
    for (const hd of s.holdings || []) if (hd.dca && hd.dca.fee === 1) hd.dca.fee = 0;
    for (const hd of s.holdings || []) if (hd.dca) delete hd.dca.px;
    s.settings.dcaFee0 = true;
  }
  if (s.settings && !s.settings.dcaUS212) {   // 2.12：照 VOO 成交通知，股數算到小數點後 5 位
    for (const hd of s.holdings || []) if (hd.mkt === 'us' && hd.dca && (hd.dca.dp == null || +hd.dca.dp === 4)) hd.dca.dp = 5;
    s.settings.dcaUS212 = true;
  }
  if (s.settings && !s.settings.inv1) {
    const hc = new Set((s.holdings || []).map(h => h.cat).filter(Boolean));
    for (const c of s.categories || []) if (c.kind === 'expense' && (hc.has(c.id) || c.name === 'ETF')) c.invest = true;
    s.settings.inv1 = true;
  }
  if (s.settings && !s.settings.chan2) {   // 賣貨管道：卡拍拍、轉交、面交、賣貨便、匯款後店到店（沒有露天）
    const inc = () => (s.categories || []).filter(c => c.scope === 'biz' && c.kind === 'income');
    const used = id => (s.txns || []).some(t => t.cat === id) || (s.recurring || []).some(r => r.cat === id);
    for (const c of inc()) if (c.name === '露天' && !used(c.id)) c.archived = true;
    for (const [name, emoji] of [['轉交', '🤲'], ['匯款後店到店', '🏬']])
      if (!inc().some(c => c.name === name)) s.categories.push({ id: uid(), scope: 'biz', kind: 'income', emoji, name, order: 0, archived: false });
    const want = ['卡拍拍', '轉交', '面交', '賣貨便', '匯款後店到店'];
    const list = inc().sort((a, b) => (want.indexOf(a.name) + 1 || 99) - (want.indexOf(b.name) + 1 || 99) || a.order - b.order);
    list.forEach((c, i) => { c.order = i; if (CHANNEL_ICON[c.name] && !c.icon) c.icon = CHANNEL_ICON[c.name]; });
    s.settings.chan2 = true;
  }
  if (s.settings && !s.settings.venSep) {
    const vrec = new Map((s.recurring || []).filter(r => r.ven).map(r => [r.id, r.ven]));
    for (const a of (s.accounts || []).filter(x => x.type === 'venture')) {
      a.exclude = true;   // 不算進淨資產
      const stem = a.name.replace(/(工作室|有限公司|股份有限公司|公司)$/, '').trim();
      for (const t of s.txns || []) {
        if (t.type === 'transfer' || t.ven) continue;
        const note = t.note || '';
        if (vrec.get(t.rec) === a.id || note.includes(a.name) || (stem.length >= 2 && note.includes(stem))) t.ven = a.id;
      }
    }
    s.settings.venSep = true;
  }
  // 舊版自動記的定期定額：記下原本預計扣多少，之後改設定也還能估算整股
  const recs = new Map((s.recurring || []).map(r => [r.id, r]));
  for (const t of s.txns || []) if (t.hold && t.dcaPlan == null && !t.dcaEst) {
    const r = recs.get(t.rec), hd = (s.holdings || []).find(x => x.id === t.hold);
    if ((r && r.dca && Math.abs(r.amount - t.amount) < 0.001) || (hd && hd.dca && Math.abs((+hd.dca.amount || 0) - t.amount) < 0.001)) t.dcaPlan = t.amount;
  }
  // 美股的庫存成本改用美元（跟證券 App 一樣）；之前填的若看起來是台幣就換算
  for (const hd of s.holdings || []) if (hd.mkt === 'us' && hd.base && !hd.base.cur) {
    const b = hd.base, q = (s.quotes || {})['US:' + hd.sym], fx = ((s.quotes || {}).FX_USDTWD || {}).p;
    const per = b.shares > 0 ? b.cost / b.shares : 0, pxu = q && q.p > 0 ? q.p : 0;
    b.cur = per && pxu ? (per / pxu < 4 ? 'USD' : 'TWD') : (per && per < 3000 ? 'USD' : 'TWD');
  }
  return s;
}

