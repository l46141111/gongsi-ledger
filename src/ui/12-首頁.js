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
/* 左藍右橘兩塊：工作室和個人同時看得到，點哪塊就放大哪塊、下面的明細也跟著篩選；再點一次或按「全部」回到兩邊一樣大 */
function bookSummary() {
  const p = U.period, f = U.f;
  const sum = summarize(inRange(periodRange(p)));
  const sc = f.scope === 'biz' || f.scope === 'per' ? f.scope : 'all';
  const word = p.mode === 'year' ? '今年' : '本月';
  const setScope = v => { U.duoFrom = sc; f.scope = v; f.cat = null; f.line = null; f.day = null; render({ keep: true }); };
  const profit = r2(sum.biz.inc - sum.biz.exp), perExp = sum.per.exp;
  const half = (k, ic, label, txt, foot) => h('button', { class: 'half ' + k, type: 'button', 'aria-pressed': sc === k ? 'true' : 'false', 'aria-label': `${SCOPE[k]}，${label} ${txt}，${foot.text}`, onclick: () => setScope(sc === k ? 'all' : k) },
    h('span', { class: 'nm' }, ic, SCOPE[k]), h('span', { class: 'k', text: label }), h('span', { class: 'v' + longCls(txt), text: txt }), halfFoot(foot));
  /* 一打開不要先看到花了多少，也不要寫還能花多少（Wei 2026/12/26：會覺得還有很多錢可以花就存不下錢）：
     個人那塊放第一個還沒達成的存錢目標，沒有目標就放這段期間記了幾天帳。金額都收在下面「收入和支出」裡 */
  const months = p.mode === 'month' ? 1 : 12, budget = S.budgets.perTotal * months, goal = S.budgets.bizGoal * months;
  const [ra, rb] = periodRange(p), td = todayStr();
  const daysLeft = td > rb ? 0 : Math.round((new Date(rb) - new Date(td < ra ? ra : td)) / 864e5) + 1;
  const left = budget - perExp;
  const bal = balances(), saves = S.goals.filter(g => g.target > 0 && (accMap.get(g.acc) || {}).owner !== 'biz').map(g => ({ g, ratio: goalSaved(g, bal) / g.target }));
  const save1 = saves.find(x => x.ratio < 1) || saves[0];
  const logDays = new Set(inRange([ra, rb]).filter(t => t.type !== 'transfer' && scopeOf(t) === 'per').map(t => t.date)).size;
  const perHead = save1 ? ['存錢目標', S.settings.hide ? '••••' : save1.ratio >= 1 ? '達成了' : Math.max(0, Math.floor(save1.ratio * 100)) + '%', { ratio: save1.ratio, text: save1.g.name, keep: true }]
    : [word + '記帳', logDays + ' 天', { text: `記了 ${sum.per.n} 筆` }];
  const bizFoot = goal > 0 ? { ratio: sum.biz.inc / goal, text: sum.biz.inc >= goal ? '營收目標達成' : `營收目標 ${Math.floor(sum.biz.inc / goal * 100)}%` } : { text: `記了 ${sum.biz.n} 筆` };
  const duo = h('div', { class: 'duo ' + (U.duoFrom || sc) },
    half('biz', '🏪', word + '損益', money(profit, { sign: profit > 0 }), bizFoot), half('per', '🏠', ...perHead),
    sc !== 'all' ? h('button', { class: 'duo-all', type: 'button', onclick: () => setScope('all') }, h('span', { text: '看全部' })) : null);
  if (U.duoFrom) { U.duoFrom = null; requestAnimationFrame(() => requestAnimationFrame(() => { duo.className = 'duo ' + sc; })); }
  const inc = sc === 'all' ? sum.biz.inc + sum.per.inc : sum[sc].inc;
  const exp = sc === 'all' ? sum.biz.exp + sum.per.exp : sum[sc].exp;
  const net = r2(inc - exp);
  const fig = (k, v, cls) => h('div', {}, h('div', { class: 'k', text: k }), h('div', { class: 'v ' + (cls || ''), text: v }));
  const card = h('div', { class: 'body' }, h('div', { class: 'figs' },
    sc === 'biz' ? null : fig(sc === 'all' ? '兩邊合計結餘' : '結餘', money(net, { sign: net > 0 }), net < 0 ? 'neg' : net > 0 ? 'pos' : ''),
    fig('收入', money(inc), inc ? 'inc' : ''), fig(sc === 'biz' ? '成本' : '支出', money(exp), exp ? 'exp' : ''),
    sc === 'biz' && inc > 0 ? fig('毛利率', Math.round(net / inc * 1000) / 10 + '%') : null),
    sc !== 'biz' && sum.invest > 0 ? h('div', { class: 'small muted', style: { marginTop: '8px' }, text: `另外投資 ${money(sum.invest)}（ETF 定期定額這類，不算支出）` }) : null);
  if (sc !== 'biz' && budget > 0) {
    card.append(budgetBar(left < 0 ? '個人預算超過' : '個人預算用了', left < 0 ? money(-left) : S.settings.hide ? '••••' : Math.floor(perExp / budget * 100) + '%',
      `已花 ${money(perExp)} / ${money(budget)}${daysLeft ? `，還有 ${daysLeft} 天` : ''}`, perExp / budget, left < 0 ? 'var(--alert-bar)' : 'var(--per)', left < 0));
  }
  if (sc === 'biz' && goal > 0) {
    const more = goal - sum.biz.inc;
    card.append(budgetBar(more > 0 ? '營收目標還差' : '營收目標已達成，多了', money(Math.abs(more)), `已收 ${money(sum.biz.inc)} / ${money(goal)}`, sum.biz.inc / goal, 'var(--biz)'));
  }
  const open = !!U.sumOpen;
  return h('div', { class: 'stack' }, duo, h('section', { class: 'card book-sum' },
    h('button', { class: 'fold', type: 'button', 'aria-expanded': open ? 'true' : 'false', onclick: () => { U.sumOpen = !open; render({ stay: true }); } }, h('span', { text: sc === 'biz' ? '收入和成本' : '收入和支出' }), h('span', { class: 'muted', text: open ? '收起來 ▴' : '點開看 ▾' })),
    open ? card : null));
}
/* 金額太長就縮小，才不會被切掉 */
const longCls = txt => txt.length > 14 ? ' long xl' : txt.length > 9 ? ' long' : '';
function budgetBar(label, val, sub, ratio, color, over) {
  return h('div', { class: 'budget' },
    h('div', { class: 'top' }, h('span', { class: over ? 'alert' : '' }, label, h('b', { text: val }))),
    h('div', { class: 'ptrack' }, h('div', { class: 'pfill', style: { width: Math.max(0, Math.min(100, ratio * 100)) + '%', background: color } })),
    h('div', { class: 'small muted', text: sub }));
}
/* 色塊下半部：一條進度加一行字，不寫金額 */
function halfFoot({ ratio, text, keep }) {
  return h('span', { class: 'foot' }, ratio == null || S.settings.hide ? null : h('i', {}, h('i', { style: { width: Math.max(0, Math.min(100, ratio * 100)) + '%' } })),
    h('span', { text: S.settings.hide && ratio != null && !keep ? '' : text }));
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
  if (!list.length) wrap.append(h('div', { class: 'empty', text: S.txns.length ? (f.cat || f.acc || f.q || f.line || f.day ? '沒有符合條件的記錄' : '這段期間還沒有記錄，按下面中間的「＋」記一筆。') : '還沒有任何記錄' }));
  let cur = null, group = null;
  for (const t of list) {
    if (t.date !== cur) {
      cur = t.date;
      const d = new Date(t.date + 'T00:00:00');
      const dayList = list.filter(x => x.date === cur);
      const dexp = dayList.filter(x => x.type === 'expense' && !sepOf(x) && !isInvest(x)).reduce((sm, x) => sm + x.amount, 0);
      const dinc = dayList.filter(x => x.type === 'income' && !sepOf(x)).reduce((sm, x) => sm + x.amount, 0);
      wrap.append(h('div', { class: 'day-head' },
        h('span', {}, h('span', { class: 'dn', text: `${d.getMonth() + 1}/${d.getDate()}` }), `週${'日一二三四五六'[d.getDay()]}`),
        h('span', { class: 'tnum' }, dinc ? h('span', { class: 'inc', text: '收 ' + money(dinc) }) : null, dexp ? h('span', { class: 'exp', text: '支 ' + money(dexp) }) : null)));
      group = h('div', { class: 'group' }); wrap.append(group);
    }
    group.append(txnRow(t));
  }
  if (U.select) wrap.append(selectBar(list));
  return wrap;
}
