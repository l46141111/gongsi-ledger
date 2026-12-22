/* ---- 90-day forecast from today's cash ---- */
function forecast(days) {
  const td = todayStr(), end = addDays(td, days);
  const ev = [];
  const push = (date, amt, label, icon) => { if (date > td && date <= end && Math.abs(amt) > 0.005) ev.push({ date, amt, label, icon }); };
  for (const r of S.recurring) {
    if (!r.active || !r.next) continue;
    let d = r.next, g = 0;
    while (d && d <= end && g++ < 200) {
      if (r.end && d > r.end) break;
      const c = catMap.get(r.cat), name = r.type === 'transfer' ? '轉帳' : (c ? c.name : '');
      if (r.type === 'income' && isLiquid(r.acc)) push(d, r.amount, name + (r.note ? '・' + r.note : ''), c ? c.emoji : '💰');
      else if (r.type === 'expense' && isLiquid(r.acc)) push(d, -r.amount, name + (r.note ? '・' + r.note : ''), c ? c.emoji : '🔁');
      else if (r.type === 'transfer' && isLiquid(r.acc) !== isLiquid(r.to)) push(d, isLiquid(r.acc) ? -r.amount : r.amount, '轉帳' + (r.note ? '・' + r.note : ''), '🔁');
      d = nextDate(d, r.freq, r.day);
    }
  }
  for (const a of S.annual) {
    if (!a.active) continue;
    const d = annualNext(a);
    if (a.acc && accMap.get(a.acc) && accMap.get(a.acc).type === 'credit') continue;
    push(d, -a.amount, a.name, (catMap.get(a.cat) || {}).emoji || '🗓️');
  }
  const bal = balances();
  for (const a of liveAccounts()) {
    if (a.type !== 'credit' || !a.payDay) continue;
    const co = cardOwed(a);
    if (!co) { const owe = -(bal.get(a.id) || 0); if (owe > 0) push(nextDue(a.payDay), -owe, `${a.name} 卡費`, '💳'); continue; }
    const p1 = nextDue(a.payDay), cyc = creditCycle(a);
    if (!cyc || cyc.end < p1) push(p1, -co.owed, `${a.name} 卡費`, '💳');
    else { push(p1, -co.billed, `${a.name} 卡費`, '💳'); const [y, m] = p1.split('-').map(Number); push(clampDate(y, m + 1, a.payDay), -co.unbilled, `${a.name} 卡費`, '💳'); }
  }
  ev.sort((x, y) => x.date.localeCompare(y.date));
  const start = liquidCash(bal) + liveAccounts().reduce((sm, a) => { const co = cardOwed(a); return co ? sm + Math.max(0, (bal.get(a.id) || 0) + co.owed) : sm; }, 0);
  let run = start, low = start, lowDate = td;
  for (const e of ev) { run += e.amt; e.bal = run; if (run < low) { low = run; lowDate = e.date; } }
  const daily = []; let k = 0, cur = start;
  for (let i = 0; i <= days; i++) { const d = addDays(td, i); while (k < ev.length && ev[k].date <= d) cur = ev[k++].bal; daily.push([d, cur]); }
  return { start, end: run, low, lowDate, ev, daily, hasCardDays: liveAccounts().some(a => a.type === 'credit' && a.payDay) };
}
function forecastChart(daily, low, lowDate) {
  const W = 340, H = 140, top = 18, bot = 20, left = 4, right = 36;
  const vals = daily.map(d => d[1]);
  let hi = Math.max(0, ...vals), lo = Math.min(0, ...vals); const pad0 = (hi - lo) * 0.12 || 1; hi += pad0; if (lo < 0) lo -= pad0;
  const n = daily.length, X = i => left + i * (W - left - right) / (n - 1), Y = v => top + (hi - v) / ((hi - lo) || 1) * (H - top - bot);
  const wrap = h('div', { class: 'chart' });
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `未來現金預測，最低 ${Math.round(low)}` });
  svg.append(sv('line', { x1: left, x2: W - right, y1: Y(0), y2: Y(0), stroke: 'var(--axis)', 'stroke-width': 1 }));
  let d = `M${X(0)},${Y(vals[0])}`;
  for (let i = 1; i < n; i++) { if (vals[i] !== vals[i - 1]) d += `H${X(i).toFixed(1)}V${Y(vals[i]).toFixed(1)}`; }
  d += `H${X(n - 1)}`;
  svg.append(sv('path', { d: d + `V${Y(0)}H${X(0)}Z`, fill: 'var(--biz)', opacity: 0.08 }));
  svg.append(sv('path', { d, fill: 'none', stroke: 'var(--biz)', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  const li = Math.max(0, daily.findIndex(x => x[0] === lowDate));
  svg.append(sv('circle', { cx: X(li), cy: Y(low), r: 4.5, fill: low < 0 ? 'var(--alert-bar)' : 'var(--biz)', stroke: 'var(--surface)', 'stroke-width': 2 }));
  svg.append(sv('text', { class: 'val', x: Math.max(30, Math.min(X(li), W - right - 6)), y: Y(low) + (Y(low) > H - bot - 16 ? -10 : 16), 'text-anchor': 'middle', text: '最低 ' + compact(low) }));
  if (li < n - 8) svg.append(sv('text', { class: 'val', x: X(n - 1) + 4, y: Y(vals[n - 1]) + 4, text: compact(vals[n - 1]) }));
  [0, 30, 60, 90].filter(i => i < n).forEach(i => svg.append(sv('text', { x: X(i), y: H - 4, 'text-anchor': i === 0 ? 'start' : 'middle', text: i === 0 ? '今天' : `${+daily[i][0].slice(5, 7)}/${+daily[i][0].slice(8)}` })));
  for (let i = 0; i < n; i += 7) {
    const hit = sv('rect', { x: X(i), y: 0, width: X(Math.min(n - 1, i + 7)) - X(i), height: H, fill: 'transparent', tabindex: 0 });
    svg.append(hit);
    const j = Math.min(n - 1, i + 6);
    attachTip(wrap, hit, [[`${daily[j][0].slice(5).replace('-', '/')}`], ['預計現金', money(daily[j][1])]]);
  }
  wrap.append(svg);
  return wrap;
}
function viewCash() {
  const p = U.period, rng = periodRange(p);
  const cf = cashFlow(rng);
  const wrap = h('div', { class: 'stack' });
  const word = p.mode === 'year' ? '今年' : '本月';
  const liqAccs = S.accounts.filter(a => LIQUID.includes(a.type) && !a.archived);
  // headline
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: `${word}淨現金流` }), h('span', { class: 'muted small', text: rangeLabel(rng) })),
    h('div', { class: 'big ' + (cf.net > 0 ? 'pos' : cf.net < 0 ? 'neg' : ''), text: money(cf.net, { sign: true }) }),
    h('div', { class: 'kpis' }, kpi('期初現金', money(cf.start)), kpi('期末現金', money(cf.end)), kpi('刷卡未付現', money(cf.cardSpend), cf.cardSpend ? 'exp' : '')),
    h('p', { class: 'note small', style: { margin: '8px 0 0' }, text: `現金＝${liqAccs.map(a => a.name).join('、') || '現金、銀行、電子支付帳戶'}的合計。刷卡要到繳卡費那天才算現金流出。` })));
  // waterfall
  const steps = [{ label: '期初', value: cf.start, total: true }];
  const add = (label, v) => { if (Math.abs(v) > 0.005) steps.push({ label, value: v }); };
  add('收入', cf.inBiz + cf.inPer); add('付現支出', -(cf.outBiz + cf.outPer)); add('繳卡費', -cf.card);
  add('投資', cf.invIn - cf.invOut); add('其他', cf.othIn - cf.othOut); add('另計', cf.sepIn - cf.sepOut);
  steps.push({ label: '期末', value: cf.end, total: true });
  const row = (label, v, cls, hint) => Math.abs(v) < 0.005 ? null : h('div', { class: 'acc-row' },
    h('span', { class: 'grow' }, h('div', { text: label }), hint ? h('div', { class: 'small muted', text: hint }) : null),
    h('span', { class: 'acc-bal ' + cls, text: money(v, { sign: true }) }));
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '錢怎麼流動' })),
    waterfall(steps),
    h('div', { style: { marginTop: '6px' } },
      row('工作室收入入帳', cf.inBiz, 'inc'), row('個人收入入帳', cf.inPer, 'inc'),
      row('工作室付現支出', -cf.outBiz, 'exp'), row('個人付現支出', -cf.outPer, 'exp'),
      row('繳信用卡費', -cf.card, 'exp', '刷卡的錢在這時候才真的離開帳戶'),
      row('買進股票、投資', -cf.invOut, 'exp'), row('賣出、投資取回', cf.invIn, 'inc'),
      row('其他轉出', -cf.othOut, 'exp', '轉到應收應付或其他帳戶'), row('其他轉入', cf.othIn, 'inc'),
      row('投資項目另計的錢（進）', cf.sepIn, 'inc', '例如家人給的投資資金、還款、利息'), row('投資項目另計的錢（出）', -cf.sepOut, 'exp', '轉進投資項目'))));
  // trend
  let months = [];
  if (p.mode === 'month') { for (let i = 5; i >= 0; i--) { let y = p.y, m = p.m - i; while (m < 1) { m += 12; y--; } months.push([y, m]); } }
  else for (let m = 1; m <= 12; m++) months.push([p.y, m]);
  const flows = months.map(([y, m]) => cashFlow(monthRange(y, m)));
  const labels = months.map(([, m]) => m + '月');
  const focus = p.mode === 'month' ? months.length - 1 : (() => { const f = fiscalOf(todayStr()); return p.y === f.y ? f.m - 1 : 11; })();
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: p.mode === 'month' ? '近 6 個月' : `${p.y} 每月` })),
    h('div', { class: 'sec-title' }, h('span', { text: '每月淨現金流' }), h('span', { text: '點長條看明細' })),
    columnChart({ labels, values: flows.map(f => r2(f.net)), signed: true, focus, tips: flows.map((f, i) => [[`${months[i][0]}/${months[i][1]}`], ['流入', money(f.inBiz + f.inPer + f.invIn + f.othIn + f.sepIn)], ['流出', money(f.outBiz + f.outPer + f.card + f.invOut + f.othOut + f.sepOut)], ['淨現金流', money(f.net, { sign: true })]]) }),
    h('div', { class: 'sec-title' }, h('span', { text: '月底現金' })),
    lineChart({ labels, values: flows.map(f => r2(f.end)), tips: flows.map((f, i) => [[`${months[i][0]}/${months[i][1]} 月底`], ['現金', money(f.end)]]) })));
  // forecast
  const fc = forecast(90);
  const fcCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '未來 90 天現金預測' }), h('span', { class: 'muted small', text: `現在 ${money(fc.start)}` })));
  if (!fc.ev.length) fcCard.append(h('p', { class: 'note', text: '還沒有可以預測的項目。設定固定收支、年度固定支出、或信用卡繳款日之後，這裡會算出未來每一天大概剩多少現金。' }));
  else {
    fcCard.append(h('div', { class: 'kpis' }, kpi('90 天後', money(fc.end), fc.end < 0 ? 'alert' : ''), kpi('最低點', money(fc.low), fc.low < 0 ? 'alert' : ''), kpi('最低那天', fc.lowDate === todayStr() ? '今天' : `${+fc.lowDate.slice(5, 7)}/${+fc.lowDate.slice(8)}`)));
    if (fc.low < 0) fcCard.append(h('div', { class: 'banner', style: { marginTop: '10px' } }, '⚠️ ', h('span', { class: 'grow', text: `照目前排定的收支，${+fc.lowDate.slice(5, 7)}/${+fc.lowDate.slice(8)} 現金會不夠 ${money(-fc.low)}。` })));
    fcCard.append(forecastChart(fc.daily, fc.low, fc.lowDate));
    fcCard.append(h('div', {}, fc.ev.slice(0, 12).map(e => h('div', { class: 'acc-row' },
      h('span', { class: 'acc-ic', text: e.icon }),
      h('span', { class: 'grow' }, h('div', { class: 'ellip', text: e.label }), h('div', { class: 'small muted', text: `${+e.date.slice(5, 7)}/${+e.date.slice(8)}，之後剩 ${money(e.bal)}` })),
      h('span', { class: 'acc-bal ' + (e.amt > 0 ? 'inc' : 'exp'), text: money(e.amt, { sign: true }) })))));
    if (fc.ev.length > 12) fcCard.append(h('div', { class: 'small muted', style: { paddingTop: '6px' }, text: `還有 ${fc.ev.length - 12} 筆` }));
  }
  fcCard.append(h('p', { class: 'note small', style: { margin: '8px 0 0' }, text: '預測只算已經排定的項目：固定收支、年度固定支出、信用卡目前欠的卡費（要在帳戶設定繳款日）。日常花費不在裡面。' }));
  wrap.append(fcCard);
  wrap.append(annualSummaryCard());
  return wrap;
}

