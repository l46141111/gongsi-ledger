/* ============ YEAR ============ */
function viewYear() {
  const y = U.year; const yr = yearRange(y);
  const list = inRange(yr);
  const sum = summarize(list);
  const mr = [...Array(12)].map((_, i) => monthRange(y, i + 1));
  const months = mr.map(([a, b]) => summarize(list.filter(t => t.date >= a && t.date <= b)));
  const fNow = fiscalOf(todayStr());
  const t = { getFullYear: () => fNow.y, getMonth: () => fNow.m - 1 };
  const elapsed = y < fNow.y ? 12 : y === fNow.y ? fNow.m : 0;
  const wrap = h('div', { class: 'stack' });
  const b = sum.biz, pr = b.inc - b.exp, margin = b.inc > 0 ? Math.round(pr / b.inc * 1000) / 10 : null;
  const startBal = balances(addDays(yr[0], -1)), endBal = balances(yr[1]);
  const nw0 = netWorth(startBal), nw1 = netWorth(endBal);
  wrap.append(h('button', { class: 'btn block', onclick: () => openTaxReport(y), text: `🧾 ${y} 年報稅用報表（可列印）` }));
  if ((S.settings.monthStart || 1) > 1) wrap.append(h('div', { class: 'small muted', style: { textAlign: 'center' }, text: `財務年度 ${rangeLabel(yr)}（${yr[0].slice(0, 4)}–${yr[1].slice(0, 4)}）` }));

  wrap.append(h('div', { class: 'grid2' },
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, scopeTag('biz'), h('span', { class: 'muted small', text: `${y} 年度損益` })),
      h('div', { class: 'big ' + (pr > 0 ? 'pos' : pr < 0 ? 'neg' : ''), text: money(pr, { sign: true }) }),
      h('div', { class: 'kpis' }, kpi('年收入', money(b.inc), 'inc'), kpi('年成本', money(b.exp), 'exp'), kpi('毛利率', margin == null ? '—' : margin + '%')),
      h('div', { class: 'ytd', text: elapsed ? `平均每月損益 ${money(Math.round(pr / elapsed), { sign: true })}，每月收入 ${money(Math.round(b.inc / elapsed))}` : '' })),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, scopeTag('per'), h('span', { class: 'muted small', text: `${y} 年度支出` })),
      h('div', { class: 'big ' + (sum.per.exp ? 'exp' : ''), text: money(sum.per.exp) }),
      h('div', { class: 'kpis' }, kpi('月平均', elapsed ? money(Math.round(sum.per.exp / elapsed)) : '—', 'exp'), kpi('年收入', money(sum.per.inc), 'inc'), kpi('結餘', money(sum.per.inc - sum.per.exp), sum.per.inc - sum.per.exp < 0 ? 'neg' : sum.per.inc - sum.per.exp > 0 ? 'pos' : '')),
      S.budgets.perTotal > 0 && elapsed ? progress(`預算（${elapsed} 個月）`, sum.per.exp, S.budgets.perTotal * elapsed, 'per') : null)));

  const nwSeries = mr.map(([, e]) => r2(netWorth(balances(e))));
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '淨資產' }), h('span', { class: 'muted small', text: `${y} 年初 → 年底` })),
    h('div', { class: 'mid', style: { margin: '4px 0' } }, money(nw1), ' ',
      h('span', { class: 'small ' + (nw1 - nw0 < 0 ? 'neg' : 'pos'), text: `（${money(nw1 - nw0, { sign: true })}）` })),
    lineChart({
      labels: [...Array(12)].map((_, i) => (i + 1) + ''),
      values: nwSeries,
      tips: nwSeries.map((v, i) => [[`${y}/${i + 1} 期末（${mr[i][1].slice(5).replace('-', '/')}）`], ['淨資產', money(v)]])
    }),
    h('p', { class: 'note small', style: { margin: '4px 0 0' }, text: '股票帳戶以投入金額計算，不含市值漲跌。' })));

  const labels = [...Array(12)].map((_, i) => (i + 1) + '');
  const focus = y === t.getFullYear() ? t.getMonth() : 11;
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'sec-title', style: { marginTop: 0 } }, h('span', {}, h('span', { class: 'dot biz', style: { marginRight: '6px' } }), '工作室每月損益')),
    columnChart({ labels, values: months.map(s => r2(s.biz.inc - s.biz.exp)), signed: true, focus, tips: months.map((s, i) => [[`${y}/${i + 1}`], ['收入', money(s.biz.inc)], ['成本', money(s.biz.exp)], ['損益', money(s.biz.inc - s.biz.exp, { sign: true })]]) }),
    h('div', { class: 'sec-title' }, h('span', {}, h('span', { class: 'dot per', style: { marginRight: '6px' } }), '個人每月支出')),
    columnChart({ labels, values: months.map(s => r2(s.per.exp)), color: 'var(--loss-bar)', focus, tips: months.map((s, i) => [[`${y}/${i + 1}`], ['個人支出', money(s.per.exp)], ['個人收入', money(s.per.inc)]]) })));

  // monthly ledger table
  const tb = h('tbody');
  const cell = (v, cls, signed) => Math.abs(v) < 0.005 ? h('td', { class: 'muted', text: '—' }) : h('td', { class: signed ? (v < 0 ? 'neg' : 'pos') : cls, text: money(v, { sign: !!signed }) });
  months.forEach((s, i) => {
    const prf = s.biz.inc - s.biz.exp;
    tb.append(h('tr', { class: 'clickable' + (y === t.getFullYear() && i === t.getMonth() ? ' cur' : ''), onclick: () => { U.tab = 'home'; U.period = { mode: 'month', y, m: i + 1 }; render(); } },
      h('td', { text: (i + 1) + ' 月' }), cell(s.biz.inc, 'inc'), cell(s.biz.exp, 'exp'), cell(prf, '', true), cell(s.per.exp, 'exp'), cell(s.per.inc, 'inc')));
  });
  tb.append(h('tr', { class: 'total' }, h('td', { text: '全年' }), cell(b.inc, 'inc'), cell(b.exp, 'exp'), cell(pr, '', true), cell(sum.per.exp, 'exp'), cell(sum.per.inc, 'inc')));
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '每月總帳' }), h('button', { class: 'link', onclick: () => exportYearCSV(y, months), text: '匯出 CSV' })),
    h('p', { class: 'note small', style: { margin: '2px 0 6px' }, text: '點一列看那個月的明細' }),
    h('div', { class: 'tbl-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['月份', '工作室收入', '工作室成本', '工作室損益', '個人支出', '個人收入'].map(x => h('th', { text: x })))), tb))));

  const catTable = (title, map, total, scope, avg, cls) => {
    const rows = [...map.entries()].sort((a, b) => b[1] - a[1]);
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('span', { class: 'tag' }, h('span', { class: 'dot ' + scope }), title), h('span', { class: 'num ' + cls, style: { fontWeight: 700 }, text: money(total) })),
      rows.length ? h('div', { class: 'tbl-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', { text: '類別' }), h('th', { text: '金額' }), h('th', { text: '占比' }), avg ? h('th', { text: '月平均' }) : null)),
        h('tbody', {}, rows.map(([id, v]) => { const c = catMap.get(id); return h('tr', { class: 'clickable', onclick: () => { U.period = { mode: 'year', y, m: 1 }; goList({ scope, cat: id }); } },
          h('td', { text: (c ? c.emoji + ' ' + c.name : '（已刪除）') }), h('td', { class: cls, text: money(v) }), h('td', { text: total ? (Math.round(v / total * 1000) / 10) + '%' : '—' }), avg ? h('td', { text: elapsed ? money(Math.round(v / elapsed)) : '—' }) : null); }))))
        : h('div', { class: 'muted small', text: '沒有記錄' }));
  };
  if (multiLine()) wrap.append(h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('span', { class: 'tag' }, h('span', { class: 'dot biz' }), '各事業線全年損益')), lineTable(b.byLine, true)));
  wrap.append(h('div', { class: 'grid2' }, catTable('工作室成本', b.ce, b.exp, 'biz', false, 'exp'), catTable('工作室收入', b.ci, b.inc, 'biz', false, 'inc')));
  wrap.append(catTable('個人支出', sum.per.ce, sum.per.exp, 'per', true, 'exp'));
  return wrap;
}

/* ============ CASH FLOW (現金流) ============ */
const LIQUID = ['cash', 'bank', 'ewallet'];
const isLiquid = id => { const a = accMap.get(id); return !!a && LIQUID.includes(a.type); };
const liquidCash = bal => S.accounts.filter(a => LIQUID.includes(a.type)).reduce((s, a) => s + (bal.get(a.id) || 0), 0);
/* money that actually moved in and out of cash, bank and e-wallet accounts in [a, b] */
function cashFlow([a, b]) {
  const r = { start: liquidCash(balances(addDays(a, -1))), end: liquidCash(balances(b)),
    inBiz: 0, inPer: 0, outBiz: 0, outPer: 0, card: 0, invOut: 0, invIn: 0, othOut: 0, othIn: 0, cardSpend: 0, sepIn: 0, sepOut: 0 };
  for (const t of S.txns) {
    if (t.date < a || t.date > b) continue;
    if (sepOf(t)) {   // 投資項目另計
      if (t.type === 'transfer') { const fl = isLiquid(t.acc), tl = isLiquid(t.to); if (fl && !tl) r.sepOut += t.amount; else if (!fl && tl) r.sepIn += t.amount; }
      else if (isLiquid(t.acc)) { if (t.type === 'income') r.sepIn += t.amount; else r.sepOut += t.amount; }
      continue;
    }
    if (t.type === 'transfer') {
      const fl = isLiquid(t.acc), tl = isLiquid(t.to);
      if (fl === tl) continue;
      const other = accMap.get(fl ? t.to : t.acc); const ot = other ? other.type : 'other';
      if (fl) { if (ot === 'credit') r.card += t.amount; else if (ot === 'stock' || ot === 'venture') r.invOut += t.amount; else r.othOut += t.amount; }
      else { if (ot === 'stock' || ot === 'venture') r.invIn += t.amount; else r.othIn += t.amount; }
      continue;
    }
    const biz = scopeOf(t) === 'biz';
    if (isInvest(t) && isLiquid(t.acc)) { r.invOut += t.amount; continue; }
    if (!isLiquid(t.acc)) { if (t.type === 'expense' && accMap.get(t.acc) && accMap.get(t.acc).type === 'credit') r.cardSpend += t.amount; continue; }
    if (t.type === 'income') { if (biz) r.inBiz += t.amount; else r.inPer += t.amount; }
    else { if (biz) r.outBiz += t.amount; else r.outPer += t.amount; }
  }
  r.net = r.end - r.start;
  return r;
}
function waterfall(steps) {
  const W = 340, H = 176, top = 24, bot = 22, left = 4, right = 4;
  let run = 0;
  const bars = steps.map(s => { const a = s.total ? 0 : run, b = s.total ? s.value : run + s.value; run = b; return Object.assign({ a, b }, s); });
  const lo = Math.min(0, ...bars.map(x => Math.min(x.a, x.b))), hi = Math.max(0, ...bars.map(x => Math.max(x.a, x.b)));
  const span = (hi - lo) || 1, ph = H - top - bot, Y = v => top + (hi - v) / span * ph;
  const n = bars.length, slot = (W - left - right) / n, bw = Math.min(30, slot * 0.58);
  const wrap = h('div', { class: 'chart' });
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': bars.map(x => `${x.label} ${x.value}`).join('，') });
  svg.append(sv('line', { x1: left, x2: W - right, y1: Y(0), y2: Y(0), stroke: 'var(--axis)', 'stroke-width': 1 }));
  bars.forEach((x, i) => {
    const bx = left + i * slot + (slot - bw) / 2;
    const y1 = Y(Math.max(x.a, x.b)), y2 = Y(Math.min(x.a, x.b));
    const fill = x.total ? 'var(--ink-2)' : (x.value >= 0 ? 'var(--gain-bar)' : 'var(--loss-bar)');
    svg.append(sv('rect', { x: bx, y: y1, width: bw, height: Math.max(1.5, y2 - y1), rx: 3, fill, opacity: x.total ? 0.85 : 1 }));
    if (i < n - 1) svg.append(sv('line', { x1: bx + bw, x2: bx + slot, y1: Y(x.b), y2: Y(x.b), stroke: 'var(--axis)', 'stroke-width': 1, 'stroke-dasharray': '2 2' }));
    svg.append(sv('text', { x: bx + bw / 2, y: H - 5, 'text-anchor': 'middle', text: x.label }));
    svg.append(sv('text', { class: 'val', x: bx + bw / 2, y: y1 - 5, 'text-anchor': 'middle', text: (x.total || x.value < 0 ? '' : '+') + compact(x.value) }));
    const hit = sv('rect', { x: left + i * slot, y: 0, width: slot, height: H, fill: 'transparent', tabindex: 0 });
    svg.append(hit);
    attachTip(wrap, hit, [[x.label], [x.total ? '金額' : (x.value >= 0 ? '流入' : '流出'), money(Math.abs(x.value))], x.total ? null : ['累計', money(x.b)]].filter(Boolean));
  });
  wrap.append(svg);
  return wrap;
}
