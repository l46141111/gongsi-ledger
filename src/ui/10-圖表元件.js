/* ============ charts ============ */
function attachTip(wrap, target, rows) {
  const show = () => {
    wrap.querySelectorAll('.tip').forEach(x => x.remove());
    const box = wrap.getBoundingClientRect(), r = target.getBoundingClientRect();
    const tip = h('div', { class: 'tip' }, rows.map((row, i) => i === 0 && row.length === 1
      ? h('div', { class: 'h', text: row[0] })
      : h('div', { class: 'r' }, h('span', { class: 'muted', text: row[0] }), h('b', { text: row[1] }))));
    let x = r.left + r.width / 2 - box.left;
    x = Math.max(70, Math.min(box.width - 70, x));
    tip.style.left = x + 'px'; tip.style.top = Math.max(0, r.top - box.top - 6) + 'px';
    wrap.append(tip);
    clearTimeout(wrap._t); wrap._t = setTimeout(() => tip.remove(), 3500);
  };
  target.addEventListener('pointerenter', show);
  target.addEventListener('click', show);
  target.addEventListener('focus', show);
  target.addEventListener('pointerleave', () => wrap.querySelectorAll('.tip').forEach(x => x.remove()));
}
function barPath(x, y0, w, v, scale) {
  const hgt = Math.abs(v) * scale; const r = Math.min(4, w / 2, hgt);
  if (hgt < 0.5) return `M${x},${y0}h${w}`;
  if (v >= 0) { const y = y0 - hgt; return `M${x},${y0}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y0}Z`; }
  const y = y0 + hgt; return `M${x},${y0}H${x + w}V${y - r}Q${x + w},${y} ${x + w - r},${y}H${x + r}Q${x},${y} ${x},${y - r}Z`;
}
/* single-series column chart; signed values use blue/red polarity */
function columnChart({ labels, values, color, focus, tips, signed }) {
  const W = 340, H = 150, top = 20, bot = 20, left = 4, right = 4;
  const max = Math.max(0, ...values), min = Math.min(0, ...values);
  const nMax = niceMax(max), nMin = -niceMax(-min);
  const span = (nMax - nMin) || 1, ph = H - top - bot;
  const scale = ph / span, y0 = top + nMax * scale;
  const n = values.length, slot = (W - left - right) / n, bw = Math.min(24, slot * 0.62);
  const wrap = h('div', { class: 'chart' });
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': labels.map((l, i) => `${l} ${values[i]}`).join('，') });
  if (nMax > 0) { const y = top; svg.append(sv('line', { x1: left, x2: W - right, y1: y, y2: y, stroke: 'var(--hair)', 'stroke-width': 1 }), sv('text', { x: left, y: y - 4, text: compact(nMax) })); }
  if (nMin < 0) { const y = top + ph; svg.append(sv('line', { x1: left, x2: W - right, y1: y, y2: y, stroke: 'var(--hair)', 'stroke-width': 1 }), sv('text', { x: left, y: y - 4, text: compact(nMin) })); }
  values.forEach((v, i) => {
    const x = left + i * slot + (slot - bw) / 2;
    const fill = signed ? (v < 0 ? 'var(--loss-bar)' : 'var(--gain-bar)') : color;
    svg.append(sv('path', { d: barPath(x, y0, bw, v, scale), fill, opacity: focus == null || focus === i ? 1 : 0.55 }));
    svg.append(sv('text', { x: x + bw / 2, y: H - 4, 'text-anchor': 'middle', text: labels[i] }));
    if (focus === i && v !== 0) {
      const ty = v >= 0 ? y0 - v * scale - 5 : y0 - v * scale + 13;
      svg.append(sv('text', { class: 'val', x: x + bw / 2, y: ty, 'text-anchor': 'middle', text: compact(v) }));
    }
    const hit = sv('rect', { x: left + i * slot, y: 0, width: slot, height: H, fill: 'transparent', tabindex: 0 });
    svg.append(hit);
    if (tips) attachTip(wrap, hit, tips[i]);
  });
  svg.append(sv('line', { x1: left, x2: W - right, y1: y0, y2: y0, stroke: 'var(--axis)', 'stroke-width': 1 }));
  wrap.append(svg);
  return wrap;
}
function lineChart({ labels, values, tips }) {
  const W = 340, H = 140, top = 18, bot = 20, left = 6, right = 30;
  const max = Math.max(...values), min = Math.min(...values);
  const pad0 = (max - min) * 0.15 || Math.abs(max) * 0.1 || 1;
  const hi = max + pad0, lo = min - pad0, ph = H - top - bot;
  const n = values.length, step = (W - left - right) / Math.max(1, n - 1);
  const X = i => left + i * step, Y = v => top + (hi - v) / (hi - lo) * ph;
  const wrap = h('div', { class: 'chart' });
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '淨資產變化' });
  svg.append(sv('line', { x1: left, x2: W - right, y1: H - bot, y2: H - bot, stroke: 'var(--axis)', 'stroke-width': 1 }));
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  svg.append(sv('path', { d: d + `L${X(n - 1)},${H - bot}L${X(0)},${H - bot}Z`, fill: 'var(--biz)', opacity: 0.1 }));
  svg.append(sv('path', { d, fill: 'none', stroke: 'var(--biz)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  labels.forEach((l, i) => svg.append(sv('text', { x: X(i), y: H - 4, 'text-anchor': 'middle', text: l })));
  const li = n - 1;
  svg.append(sv('circle', { cx: X(li), cy: Y(values[li]), r: 4.5, fill: 'var(--biz)', stroke: 'var(--surface)', 'stroke-width': 2 }));
  svg.append(sv('text', { class: 'val', x: X(li), y: Y(values[li]) - 9, 'text-anchor': 'middle', text: compact(values[li]) }));
  values.forEach((v, i) => {
    const hit = sv('rect', { x: X(i) - step / 2, y: 0, width: step, height: H, fill: 'transparent', tabindex: 0 });
    svg.append(hit); if (tips) attachTip(wrap, hit, tips[i]);
  });
  wrap.append(svg);
  return wrap;
}
function catBars(map, scope, kind, o = {}) {
  const entries = [...map.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return h('div', { class: 'muted small', style: { padding: '4px 0' }, text: '還沒有記錄' });
  const limit = o.limit || 6;
  const shown = entries.slice(0, limit), rest = entries.slice(limit);
  const max = shown[0][1];
  const box = h('div', { class: 'bars' });
  const p = U.period;
  for (const [id, v] of shown) {
    const c = catMap.get(id);
    const bud = kind === 'expense' && p.mode === 'month' ? +(S.budgets.cat[id] || 0) : 0;
    const scaleMax = Math.max(max, bud);
    const track = h('div', { class: 'track' }, h('div', { class: 'fill ' + (kind === 'income' ? 'inc' : 'exp'), style: { width: (v / scaleMax * 100) + '%' } }));
    if (bud) track.append(h('div', { class: 'budget-mark', style: { left: `calc(${bud / scaleMax * 100}% - 1px)` }, title: '預算' }));
    box.append(h('button', { class: 'bar-row', onclick: () => goList({ scope, cat: id }) },
      h('span', { class: 'bar-name' }, h('span', {}, catGlyph(c)), h('span', { text: c ? c.name : '（已刪除）' })),
      track,
      h('span', { class: 'bar-val' + (bud && v > bud ? ' over' : '') }, money(v), bud ? h('small', { text: '預算 ' + money(bud) }) : null)));
  }
  if (rest.length) {
    const sum = rest.reduce((s, [, v]) => s + v, 0);
    box.append(h('div', { class: 'bar-row', style: { cursor: 'default' } },
      h('span', { class: 'bar-name muted', text: `其他 ${rest.length} 項` }),
      h('div', { class: 'track' }, h('div', { class: 'fill ' + (kind === 'income' ? 'inc' : 'exp'), style: { width: (Math.min(1, sum / max) * 100) + '%', opacity: .45 } })),
      h('span', { class: 'bar-val', text: money(sum) })));
  }
  return box;
}

/* 表格的金額格：0 顯示「—」 */
function moneyCell(v, cls, signed) {
  if (Math.abs(v) < 0.005) return h('td', { class: 'muted', text: '—' });
  return h('td', { class: signed ? (v < 0 ? 'neg' : 'pos') : cls, text: money(v, { sign: !!signed }) });
}
/* 帳戶圖示，工作室的帳戶多一個記號 */
function accIcon(a) {
  const biz = a.owner === 'biz';
  return h('span', { class: 'acc-ic' + (biz ? ' biz' : '') }, ACC_EMOJI[a.type] || '👛', biz ? h('span', { class: 'own' }) : null);
}
/* 趨勢圖要畫的月份：看月份時是近 6 個月，看年度時是整年 */
function trendMonths(p) {
  const months = [];
  if (p.mode === 'month') { for (let i = 5; i >= 0; i--) { let y = p.y, m = p.m - i; while (m < 1) { m += 12; y--; } months.push([y, m]); } }
  else for (let m = 1; m <= 12; m++) months.push([p.y, m]);
  return months;
}

/* ============ top bar & tabs ============ */
const PAGE_TITLES = { stocks: '股票與定期定額', lines: '工作室事業線', annual: '年度固定支出', accounts: '帳戶', categories: '類別', budget: '預算與存錢目標', recurring: '固定收支', import: '匯入 Money+', backup: '備份與還原', templates: '常用記帳', orders: '訂單', einv: '找漏記的發票' };
