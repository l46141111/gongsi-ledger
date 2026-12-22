/* ============ HOME ============ */
function viewHome() {
  const wrap = h('div', { class: 'stack' });
  wrap.append(bookSummary());
  if (!S.txns.length) wrap.append(onboardCard());
  const bb = backupBanner(); if (bb) wrap.append(bb);
  const rc = remindersCard(); if (rc) wrap.append(rc);
  wrap.append(bookList());
  return wrap;
}
/* 本月摘要：全部／工作室／個人，切換後下面的明細也跟著篩選 */
function bookSummary() {
  const p = U.period, f = U.f;
  const sum = summarize(inRange(periodRange(p)));
  const sc = f.scope === 'biz' || f.scope === 'per' ? f.scope : 'all';
  const word = p.mode === 'year' ? '今年' : '本月';
  const inc = sc === 'all' ? sum.biz.inc + sum.per.inc : sum[sc].inc;
  const exp = sc === 'all' ? sum.biz.exp + sum.per.exp : sum[sc].exp;
  const net = inc - exp;
  const setScope = v => { f.scope = v; f.cat = null; f.line = null; f.day = null; render({ keep: true }); };
  const card = h('section', { class: 'card book-sum', 'aria-label': word + '摘要' },
    seg([['per', '個人', 'per'], ['biz', '工作室', 'biz'], ['all', '全部']], sc, setScope, 'wide scope'),
    h('div', { class: 'bs-label', text: word + (sc === 'biz' ? '損益' : '結餘') }),
    h('div', { class: 'bs-big ' + (net < 0 ? 'neg' : net > 0 ? 'pos' : ''), text: money(net, { sign: net > 0 }) }),
    h('div', { class: 'bs-row' },
      h('span', {}, sc === 'biz' ? '成本' : '支出', h('b', { class: exp ? 'exp' : '', text: money(exp) })),
      h('span', {}, '收入', h('b', { class: inc ? 'inc' : '', text: money(inc) })),
      sc === 'biz' && inc > 0 ? h('span', {}, '毛利率', h('b', { text: Math.round(net / inc * 1000) / 10 + '%' })) : null),
    sc !== 'biz' && sum.invest > 0 ? h('div', { class: 'small muted', style: { marginTop: '4px' }, text: `另外投資 ${money(sum.invest)}（ETF 定期定額這類，不算支出）` }) : null);
  if (sc === 'all') {
    const bp = sum.biz.inc - sum.biz.exp;
    card.append(h('div', { class: 'bs-split' },
      h('button', { class: 'biz', onclick: () => setScope('biz') }, h('span', { class: 'nm' }, h('span', { class: 'dot biz' }), '工作室', h('small', { text: word + '損益' })), h('b', { class: bp < 0 ? 'neg' : bp > 0 ? 'pos' : '', text: money(bp, { sign: bp > 0 }) })),
      h('button', { class: 'per', onclick: () => setScope('per') }, h('span', { class: 'nm' }, h('span', { class: 'dot per' }), '個人', h('small', { text: word + '支出' })), h('b', { class: sum.per.exp ? 'exp' : '', text: money(sum.per.exp) }))));
  }
  if (sc !== 'biz' && S.budgets.perTotal > 0) {
    const budget = S.budgets.perTotal * (p.mode === 'month' ? 1 : 12), spent = sum.per.exp;
    const [, rb] = periodRange(p), td = todayStr();
    const daysLeft = td > rb ? 0 : Math.round((new Date(rb) - new Date(td < periodRange(p)[0] ? periodRange(p)[0] : td)) / 864e5) + 1;
    const left = budget - spent;
    card.append(progress(`個人預算・還剩 ${daysLeft} 天${left > 0 && daysLeft ? `，每天可花 ${money(Math.floor(left / daysLeft))}` : ''}`, spent, budget, 'per'));
  }
  if (sc === 'biz' && S.budgets.bizGoal > 0) card.append(progress(p.mode === 'month' ? '本月營收目標' : '年度營收目標', sum.biz.inc, S.budgets.bizGoal * (p.mode === 'month' ? 1 : 12), 'biz'));
  return card;
}
function bookList() {
  const f = U.f, p = U.period;
  const wrap = h('div');
  const chip = (label, on, onclick) => h('button', { class: 'chip' + (on ? ' on' : ''), onclick }, label);
  const again = () => render({ stay: true });
  wrap.append(h('div', { class: 'filters' },
    p.mode === 'month' ? chip(U.listMode === 'cal' ? '📅 月曆 ✕' : '📅 月曆', U.listMode === 'cal', () => { U.listMode = U.listMode === 'cal' ? 'list' : 'cal'; f.day = null; again(); }) : null,
    chip(f.cat ? `${catName(f.cat)} ✕` : '類別 ▾', !!f.cat, () => { if (f.cat) { f.cat = null; again(); } else pickCategory(id => { f.cat = id; const c = catMap.get(id); if (c && f.scope !== 'all') f.scope = c.scope; again(); }, f.scope === 'biz' || f.scope === 'per' ? f.scope : null); }),
    multiLine() && f.scope !== 'per' ? chip(f.line ? `${lineName(f.line)} ✕` : '事業線 ▾', !!f.line, () => { if (f.line) { f.line = null; again(); } else pickLine(id => { f.line = id; f.scope = 'biz'; again(); }); }) : null,
    chip(f.acc ? `${accName(f.acc)} ✕` : '帳戶 ▾', !!f.acc, () => { if (f.acc) { f.acc = null; again(); } else pickAccount(id => { f.acc = id; again(); }); }),
    chip(f.q ? `🔍 ${f.q} ✕` : '🔍 搜尋', !!f.q || U.showSearch, () => { if (f.q) { f.q = ''; U.showSearch = false; } else U.showSearch = !U.showSearch; again(); }),
    chip(U.select ? '取消選取' : '選取多筆', !!U.select, () => { U.select = U.select ? null : new Set(); render({ keep: true }); })));
  if (U.showSearch && !f.q) {
    const inp = h('input', { type: 'search', placeholder: '搜尋備註、類別、帳戶、金額', enterkeyhint: 'search' });
    const go = () => { f.q = inp.value.trim(); U.showSearch = false; again(); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    wrap.append(h('div', { class: 'searchbox' }, inp, h('button', { class: 'btn sm primary', onclick: go, text: '搜尋' })));
    setTimeout(() => inp.focus(), 50);
  }
  if (U.listMode === 'cal' && p.mode === 'month') wrap.append(h('div', { class: 'card', style: { padding: '10px', marginTop: '4px' } }, calendar(filteredList(true))));
  const list = sortTx(filteredList());
  if (f.cat || f.acc || f.q || f.line || f.day || f.scope === 'transfer') {
    const sm = summarize(list), inc = sm.biz.inc + sm.per.inc, exp = sm.biz.exp + sm.per.exp;
    wrap.append(h('div', { class: 'filtered' }, `篩選後 ${list.length} 筆`,
      inc ? h('span', {}, '，收入 ', h('b', { class: 'inc', text: money(inc) })) : null,
      exp ? h('span', {}, '，支出 ', h('b', { class: 'exp', text: money(exp) })) : null,
      f.day ? h('button', { class: 'link', style: { marginLeft: '8px' }, onclick: () => { f.day = null; again(); }, text: `只看 ${f.day.slice(5).replace('-', '/')} ✕` }) : null));
  }
  if (!list.length) wrap.append(h('div', { class: 'empty', text: S.txns.length ? (f.cat || f.acc || f.q || f.line || f.day ? '沒有符合條件的記錄' : '這段期間還沒有記錄，按右下角「記一筆」開始。') : '還沒有任何記錄' }));
  let cur = null, group = null;
  for (const t of list) {
    if (t.date !== cur) {
      cur = t.date;
      const d = new Date(t.date + 'T00:00:00');
      const dayList = list.filter(x => x.date === cur);
      const dexp = dayList.filter(x => x.type === 'expense' && !sepOf(x) && !isInvest(x)).reduce((sm, x) => sm + x.amount, 0);
      const dinc = dayList.filter(x => x.type === 'income' && !sepOf(x)).reduce((sm, x) => sm + x.amount, 0);
      wrap.append(h('div', { class: 'day-head' },
        h('span', { text: `${d.getMonth() + 1}/${d.getDate()} 週${'日一二三四五六'[d.getDay()]}` }),
        h('span', { class: 'tnum' }, dinc ? h('span', { class: 'inc', text: '收 ' + money(dinc) }) : null, dexp ? h('span', { class: 'exp', text: '支 ' + money(dexp) }) : null)));
      group = h('div', { class: 'group' }); wrap.append(group);
    }
    group.append(txnRow(t));
  }
  if (U.select) wrap.append(selectBar(list));
  return wrap;
}
/* ---- hero: the two scopes as a hand of trading cards ---- */
let dealt = false;
const plain = n => S.settings.hide ? '••' : (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('zh-TW');
function heroHand(sum, p) {
  const b = sum.biz, s = sum.per, profit = b.inc - b.exp, word = p.mode === 'year' ? '今年' : '本月';
  const sgn = n => n > 0 ? 'inc' : n < 0 ? 'exp' : '';
  const card = (scope, title, sub, big, bigCls, stats, onclick) => {
    const len = big.length;
    return h('button', { class: 'tcg ' + scope, onclick, 'aria-label': `${title}，${sub} ${big}` },
      h('span', { class: 'emb' }),
      h('span', { class: 'tcg-inner' },
        h('span', { class: 'tcg-title' }, h('span', { text: title }), h('small', { text: sub })),
        h('span', { class: 'tcg-big ' + bigCls, style: len > 11 ? { fontSize: '22px' } : len > 8 ? { fontSize: 'clamp(23px,7vw,32px)' } : null, text: big }),
        h('span', { class: 'tcg-stats' }, stats.map(([k, v, c]) => h('span', {}, k, h('b', { class: v === '0' ? '' : c, text: v }))))));
  };
  const hand = h('div', { class: 'hand' + (dealt ? '' : ' deal') },
    card('biz', '工作室', word + '損益', money(profit, { sign: true }), sgn(profit), [['收', plain(b.inc), 'inc'], ['成本', plain(b.exp), 'exp']], () => goList({ scope: 'biz' })),
    card('per', '個人', word + '支出', money(s.exp), s.exp ? 'exp' : '', [['收', plain(s.inc), 'inc'], ['結餘', plain(s.inc - s.exp), sgn(s.inc - s.exp)]], () => goList({ scope: 'per' })));
  dealt = true;
  return h('div', {}, hand, settleBridge());
}
