/* ============ 圖表分析 ============ */
function viewCharts() {
  const ct = U.chartTab || 'exp';
  const wrap = h('div', { class: 'stack' });
  wrap.append(h('div', { class: 'chart-tabs' }, [['exp', '支出'], ['inc', '收入'], ['trend', '趨勢'], ['cash', '現金流'], ['year', '年度總帳']].map(([k, l]) =>
    h('button', { class: 'chip' + (ct === k ? ' on' : ''), onclick: () => { U.chartTab = k; render(); }, text: l }))));
  if (ct === 'cash') { wrap.append(viewCash()); return wrap; }
  if (ct === 'year') { wrap.append(viewYear()); return wrap; }
  if (ct === 'trend') { wrap.append(trendCard()); return wrap; }
  const kind = ct === 'exp' ? 'expense' : 'income';
  const sc = U.chartScope || 'per';
  const p = U.period, list = inRange(periodRange(p)), sum = summarize(list);
  wrap.append(seg([['per', '個人', 'per'], ['biz', '工作室', 'biz'], ['all', '全部']], sc, v => { U.chartScope = v; render({ keep: true }); }, 'wide scope'));
  const map = new Map();
  const add = m => m.forEach((v, k) => map.set(k, (map.get(k) || 0) + v));
  if (sc !== 'biz') add(kind === 'expense' ? sum.per.ce : sum.per.ci);
  if (sc !== 'per') add(kind === 'expense' ? sum.biz.ce : sum.biz.ci);
  const label = sc === 'biz' ? (kind === 'expense' ? '工作室成本' : '工作室收入') : (kind === 'expense' ? '總支出' : '總收入');
  wrap.append(donutCard(map, label, kind));
  if (sc === 'biz') wrap.append(bizCard(sum.biz, p, list, { noBars: true }));
  else if (sc === 'per' && kind === 'expense') wrap.append(perCard(sum.per, p, list, { noBars: true }));
  return wrap;
}
function donutCard(map, label, kind) {
  const entries = [...map.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sm, [, v]) => sm + v, 0);
  const card = h('section', { class: 'card' });
  if (!total) { card.append(h('div', { class: 'empty', text: '這段期間還沒有記錄' })); return card; }
  const slices = entries.slice(0, 7).map(([id, v], i) => ({ id, v, color: `var(--s${i + 1})`, c: catMap.get(id) }));
  const rest = entries.slice(7);
  if (rest.length) slices.push({ id: null, v: rest.reduce((sm, [, v]) => sm + v, 0), color: 'var(--axis)', n: rest.length });
  // 圓環外面直接標出主要類別（名稱＋比例），小於 4% 的只列在下面
  const W = 360, H = 250, cx = W / 2, cy = H / 2, R = 84, r = 55;
  const pt = (rad, a) => `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
  const arc = (a0, a1) => { const lg = a1 - a0 > Math.PI ? 1 : 0; return `M${pt(R, a0)}A${R},${R} 0 ${lg} 1 ${pt(R, a1)}L${pt(r, a1)}A${r},${r} 0 ${lg} 0 ${pt(r, a0)}Z`; };
  const nameOf = x => x.c ? x.c.name : '其他';
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${label} ${money(total)}，${slices.map(x => `${nameOf(x)} ${Math.round(x.v / total * 100)}%`).join('，')}` });
  let a = -Math.PI / 2;
  const labels = [];
  for (const x of slices) {
    const span = x.v / total * Math.PI * 2;
    if (span >= Math.PI * 2 - 1e-6) { svg.append(sv('path', { d: arc(a, a + Math.PI), fill: x.color }), sv('path', { d: arc(a + Math.PI, a + Math.PI * 2 - 1e-4), fill: x.color })); }
    else svg.append(sv('path', { d: arc(a, a + span), fill: x.color, stroke: 'var(--surface)', 'stroke-width': slices.length > 1 ? 2 : 0 }));
    if (x.v / total >= 0.04) { const m = a + span / 2; labels.push({ x, m, right: Math.cos(m) >= 0, y: cy + (R + 14) * Math.sin(m) }); }
    a += span;
  }
  const GAP = 30, TOP = 18, BOT = H - 14;
  for (const side of [true, false]) {
    const g = labels.filter(l => l.right === side).sort((p, q) => p.y - q.y);
    for (let i = 0; i < g.length; i++) g[i].ly = Math.max(g[i].y, i ? g[i - 1].ly + GAP : TOP);
    for (let i = g.length - 1; i >= 0; i--) g[i].ly = Math.min(g[i].ly, i < g.length - 1 ? g[i + 1].ly - GAP : BOT);
  }
  for (const l of labels) {
    const sx = l.right ? 1 : -1, x0 = cx + (R + 3) * Math.cos(l.m), y0 = cy + (R + 3) * Math.sin(l.m);
    const x1 = cx + (R + 14) * Math.cos(l.m), xe = cx + sx * (R + 30), nm = nameOf(l.x);
    svg.append(sv('polyline', { class: 'c-lead', points: `${x0.toFixed(1)},${y0.toFixed(1)} ${x1.toFixed(1)},${l.ly.toFixed(1)} ${xe.toFixed(1)},${l.ly.toFixed(1)}` }));
    svg.append(sv('text', { class: 'c-lbl', x: xe + sx * 4, y: l.ly - 2, 'text-anchor': l.right ? 'start' : 'end', text: nm.length > 5 ? nm.slice(0, 5) + '…' : nm }));
    svg.append(sv('text', { class: 'c-pct', x: xe + sx * 4, y: l.ly + 12, 'text-anchor': l.right ? 'start' : 'end', text: Math.round(l.x.v / total * 100) + '%' }));
  }
  svg.append(sv('text', { class: 'c-k', x: cx, y: cy - 8, 'text-anchor': 'middle', text: label }));
  svg.append(sv('text', { class: 'c-v', x: cx, y: cy + 16, 'text-anchor': 'middle', text: S.settings.hide ? '••' : compact(total) }));
  card.append(h('div', { class: 'donut' }, svg));
  const top = slices[0] ? slices[0].v : 1;
  for (const x of slices) {
    const pc = (x.v / total * 100).toFixed(1) + '%';
    card.append(h('button', { class: 'legend-row', onclick: x.c ? () => goList({ scope: x.c.scope, cat: x.id }) : null, style: x.c ? null : { cursor: 'default' } },
      h('span', { class: 'em', style: { background: x.color } }, x.c ? catGlyph(x.c) : '…'),
      h('span', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'ellip', text: x.c ? x.c.name + (U.chartScope === 'all' ? `（${SCOPE[x.c.scope]}）` : '') : `其他 ${x.n} 項` }),
        h('div', { class: 'lg-bar' }, h('i', { style: { width: Math.max(2, x.v / top * 100) + '%', background: x.color } })),
        (() => { const bud = x.c && kind === 'expense' && U.period.mode === 'month' ? +(S.budgets.cat[x.id] || 0) : 0; return bud ? h('div', { class: 'small ' + (x.v > bud ? 'alert' : 'muted'), text: x.v > bud ? `超過預算 ${money(x.v - bud)}` : `預算 ${money(bud)}，還剩 ${money(bud - x.v)}` }) : null; })()),
      h('span', { class: 'pc', text: pc }),
      h('span', { class: 'vv', text: money(x.v) })));
  }
  return card;
}
function trendCard() {
  const p = U.period;
  let months = [];
  if (p.mode === 'month') { for (let i = 5; i >= 0; i--) { let y = p.y, m = p.m - i; while (m < 1) { m += 12; y--; } months.push([y, m]); } }
  else for (let m = 1; m <= 12; m++) months.push([p.y, m]);
  const sums = months.map(([y, m]) => summarize(inRange(monthRange(y, m))));
  const labels = months.map(([, m]) => m + '月');
  const profit = sums.map(s => r2(s.biz.inc - s.biz.exp));
  const pexp = sums.map(s => r2(s.per.exp));
  let focus = months.length - 1;
  if (p.mode === 'year') { const f = fiscalOf(todayStr()); focus = p.y === f.y ? f.m - 1 : 11; }
  const tipsB = sums.map((s, i) => [[`${months[i][0]}/${months[i][1]}`], ['收入', money(s.biz.inc)], ['成本', money(s.biz.exp)], ['損益', money(s.biz.inc - s.biz.exp, { sign: true })]]);
  const tipsP = sums.map((s, i) => [[`${months[i][0]}/${months[i][1]}`], ['個人支出', money(s.per.exp)], ['個人收入', money(s.per.inc)]]);
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: p.mode === 'month' ? '近 6 個月' : `${p.y} 每月` }), h('button', { class: 'link', onclick: () => { U.tab = 'charts'; U.chartTab = 'year'; U.year = p.y; render(); }, text: '年度總帳' })),
    h('div', { class: 'sec-title' }, h('span', {}, h('span', { class: 'dot biz', style: { marginRight: '6px' } }), '工作室每月損益'), h('span', { text: '點長條看明細' })),
    columnChart({ labels, values: profit, signed: true, focus, tips: tipsB }),
    h('div', { class: 'sec-title' }, h('span', {}, h('span', { class: 'dot per', style: { marginRight: '6px' } }), '個人每月支出')),
    columnChart({ labels, values: pexp, color: 'var(--loss-bar)', focus, tips: tipsP }));
}
function recentCard(list) {
  const items = sortTx(list.slice()).slice(0, 6);
  const card = h('section', { class: 'card', style: { paddingBottom: '6px' } },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '最近記錄' }), h('button', { class: 'link', onclick: () => goList({}), text: '全部明細' })));
  if (!items.length) card.append(h('div', { class: 'empty', text: '這段期間還沒有記錄。按右下角「記一筆」開始。' }));
  else card.append(h('div', { style: { margin: '6px -16px 0' } }, items.map(t => txnRow(t))));
  return card;
}

