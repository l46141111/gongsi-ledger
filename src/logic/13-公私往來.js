/* ---- 公私往來: how much studio money is sitting in personal accounts ---- */
const ownerOf = id => { const a = accMap.get(id); return a && a.owner === 'biz' ? 'biz' : 'per'; };
/* 公司帳戶（例如元大）也會用來付個人的錢（定期定額、房租），所以只算三種：
   工作室收入進了個人帳戶、用個人的錢付工作室支出、個人帳戶和公司帳戶之間的轉帳（可以標成「不算」）。
   公司帳戶裡的個人收支、投資項目另計的錢都不算。從上次結算（歸零）之後開始算。 */
const settleZero = () => S.settings.settleZero || { date: addDays(S.settings.settleFrom || '0000-01-01', -1), created: 9e15 };
const afterZero = (t, z) => t.date > z.date || (t.date === z.date && (t.created || 0) > z.created);
function settlement() {
  const z = settleZero();
  const r = { bizInPer: 0, bizOutPer: 0, perOutBiz: 0, perInBiz: 0, toBiz: 0, toPer: 0, perAcc: new Map(), zero: z };
  for (const t of S.txns) {
    if (!afterZero(t, z) || sepOf(t)) continue;
    if (t.type === 'transfer') {
      if (t.noSettle) continue;
      const a = ownerOf(t.acc), b = ownerOf(t.to);
      if (a === 'per' && b === 'biz') r.toBiz += t.amount; else if (a === 'biz' && b === 'per') r.toPer += t.amount;
      continue;
    }
    const sc = scopeOf(t), ow = ownerOf(t.acc);
    if (sc === 'biz' && ow === 'per') {
      if (t.type === 'income') { r.bizInPer += t.amount; r.perAcc.set(t.acc, (r.perAcc.get(t.acc) || 0) + t.amount); }
      else r.bizOutPer += t.amount;
    }
  }
  r.due = r2(r.bizInPer - r.bizOutPer - r.toBiz + r.toPer);
  return r;
}
function autoSettleZero() {   // 第一次設了公司帳戶：從最近一次結算轉帳之後開始算
  if (S.settings.settleZero || S.settings.settle2 || !S.accounts.some(a => a.owner === 'biz' && !a.archived)) return;
  const t = lastSettleTransfer();
  if (t) S.settings.settleZero = { date: t.date, created: 9e15, tx: t.id };
  S.settings.settle2 = true; save();
}
function lastSettleTransfer() {   // 最近一筆「個人帳戶 → 公司帳戶」的轉帳，當作上次結算
  return S.txns.filter(t => t.type === 'transfer' && !t.noSettle && !sepOf(t) && ownerOf(t.acc) === 'per' && ownerOf(t.to) === 'biz' && t.date <= todayStr())
    .sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0))[0] || null;
}
function recordSettle(r) {
  const bizAcc = liveAccounts().find(a => a.owner === 'biz');
  if (!bizAcc) { U.page = 'accounts'; render(); return; }
  const top = [...r.perAcc.entries()].sort((a, b) => b[1] - a[1])[0];
  const perAcc = top ? top[0] : (liveAccounts().find(a => a.owner !== 'biz') || {}).id;
  if (r.due >= 0) openEditor(null, { type: 'transfer', acc: perAcc, to: bizAcc.id, amount: r.due, note: '轉入公司帳' });
  else openEditor(null, { type: 'transfer', acc: bizAcc.id, to: perAcc, amount: -r.due, note: '公司帳還代墊' });
}
function flowMark(from, to) {
  return h('span', { class: 'flow', 'aria-hidden': 'true' }, h('i', { style: { background: `var(--${from})` } }), icon('arrow', '0 0 16 12'), h('i', { style: { background: `var(--${to})` } }));
}
function settleBridge() {
  const hasBiz = liveAccounts().some(a => a.owner === 'biz');
  const act = (label, primary, fn) => h('span', { class: 'btn sm go' + (primary ? ' primary' : ''), role: 'button', tabindex: 0, onclick: e => { e.stopPropagation(); fn(); }, text: label });
  if (!hasBiz) return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('per', 'biz'),
    h('span', { class: 'what' }, '還要轉多少進公司帳', h('span', { class: 'small', style: { display: 'block' }, text: '先指定哪個帳戶是公司的' })), act('設定', false, openSettlement));
  const r = settlement();
  if (Math.abs(r.due) < 0.005) return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('per', 'biz'), h('span', { class: 'what' }, '公司帳和個人帳已經對清', h('b', { text: money(0) })), act('明細', false, openSettlement));
  if (r.due > 0) return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('per', 'biz'), h('span', { class: 'what' }, '還要轉入公司帳', h('b', { text: money(r.due) })), act('記一筆轉帳', true, () => recordSettle(r)));
  return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('biz', 'per'), h('span', { class: 'what' }, '公司帳要還你', h('b', { text: money(-r.due) })), act('記一筆轉帳', false, () => recordSettle(r)));
}
function openSettlement() {
  const bizAccs = liveAccounts().filter(a => a.owner === 'biz');
  if (!bizAccs.length) {
    openSheet('公私往來', h('div', {},
      h('p', { class: 'note', text: '工作室的錢先進到你個人的帳戶（例如卡拍拍撥款進元大、面交收現金），或你先用個人的卡幫工作室付進貨，兩邊就會互相欠錢。' }),
      h('p', { class: 'note', text: '到帳戶設定把公司用的帳戶標成「工作室帳戶」，這裡就會算出還要轉多少進去。還沒有的話，可以新增一個，例如「工作室帳戶」或「面交現金袋」。' }),
      h('button', { class: 'btn primary block', onclick: () => { closeSheet(); U.tab = 'settings'; U.page = 'accounts'; render(); }, text: '到帳戶設定' })));
    return;
  }
  const r = settlement();
  const signed = (v, sign) => S.settings.hide ? '••••' : (sign > 0 ? '+' : '−') + money(Math.abs(v));
  const rows = [
    ['工作室收入進了個人帳戶', r.bizInPer, 1, '卡拍拍撥款進中信、面交收現金這類'],
    ['用個人的錢付工作室支出', r.bizOutPer, -1, '你先墊的，公司要還你'],
    ['已經從個人轉進公司帳', r.toBiz, -1, ''],
    ['從公司帳轉回個人', r.toPer, 1, '例如公司帳幫你繳工作室的卡費']
  ].filter(x => Math.abs(x[1]) > 0.005);
  const z = r.zero, zd = z.date > '0001' ? `${z.date.slice(0, 4)}/${+z.date.slice(5, 7)}/${+z.date.slice(8)}` : '';
  const zt = z.tx ? S.txns.find(t => t.id === z.tx) : null;
  const from = h('input', { type: 'date', value: z.date > '0001' ? z.date : '', onchange: e => { S.settings.settleZero = e.target.value ? { date: e.target.value, created: 9e15 } : null; save(); closeSheet(); render({ keep: true }); openSettlement(); } });
  openSheet('公私往來', h('div', {},
    h('div', { style: { textAlign: 'center', padding: '6px 0 10px' } },
      h('div', { class: 'muted small', text: r.due >= 0 ? '還要轉入公司帳' : '公司帳要還你' }),
      h('div', { class: 'big', text: money(Math.abs(r.due)) })),
    rows.length ? h('div', {}, rows.map(([label, v, sign, hint]) => h('div', { class: 'acc-row' },
      h('span', { class: 'grow' }, h('div', { text: label }), hint ? h('div', { class: 'small muted', text: hint }) : null),
      h('span', { class: 'acc-bal', text: signed(v, sign) }))))
      : h('p', { class: 'note', text: '起算日之後還沒有需要對帳的記錄。' }),
    h('div', { class: 'acc-row' }, h('span', { class: 'grow muted small', text: `公司帳戶：${bizAccs.map(a => a.name).join('、')}。公司帳戶裡的個人收支（定期定額、房租這類）不算。` })),
    zt ? h('p', { class: 'note small', style: { margin: '8px 0 0' }, text: `依 ${zd} ${accName(zt.acc)} → ${accName(zt.to)} ${money(zt.amount)} 這筆結算歸零，這天之後的才算。` }) : null,
    h('label', { class: 'field', style: { marginTop: '8px' } }, h('span', { text: `上次結算到哪天（這天之後的才算）${zd ? '' : '：還沒設定'}` }), from),
    h('button', { class: 'btn block', style: { marginTop: '4px' }, onclick: () => {
      if (!confirm('把公私往來歸零？到目前為止記的都算已經結清，之後的才開始算。')) return;
      S.settings.settleZero = { date: todayStr(), created: Date.now() }; save(); closeSheet(); render({ keep: true }); openSettlement(); toast('已歸零');
    }, text: '現在歸零（已經結清了）' }),
    Math.abs(r.due) > 0.005 ? h('button', { class: 'btn primary block', onclick: () => { closeSheet(); recordSettle(r); }, text: r.due > 0 ? '記一筆轉入公司帳' : '記一筆公司還我' }) : null));
}
/* in-app reminders: credit-card due dates and upcoming recurring items */
function nextDue(day) {
  const t = now(); const y = t.getFullYear(), m = t.getMonth() + 1;
  const thisM = clampDate(y, m, day);
  return thisM >= todayStr() ? thisM : clampDate(y, m + 1, day);
}
function remindersCard() {
  const items = []; const td = todayStr(); const within = S.settings.remindDays || 5; const lim = addDays(td, within);
  const bal = balances();
  for (const a of liveAccounts()) {
    if (a.type !== 'credit' || !a.payDay) continue;
    const due = nextDue(a.payDay); const owe = -(bal.get(a.id) || 0);
    if (due <= lim && owe > 0) items.push([`💳 ${a.name} ${+due.slice(5, 7)}/${+due.slice(8)} 繳款`, `未繳 ${money(owe)}`, () => openEditor(null, { type: 'transfer', to: a.id })]);
  }
  for (const r of S.recurring) {
    if (!r.active || !r.next || r.next > addDays(td, r.remind ? 5 : 3)) continue;
    const c = catMap.get(r.cat), dd = daysUntil(r.next);
    if (r.remind) {
      const when = dd === 0 ? '今天' : dd > 0 ? `${dd} 天後` : `過了 ${-dd} 天`;
      items.push([`🔔 ${r.note || (c ? c.name : '')} ${+r.next.slice(5, 7)}/${+r.next.slice(8)}（${when}），記得${r.type === 'income' ? '確認入帳' : '付'}`, money(r.amount),
        () => openEditor(null, { type: r.type, scope: c ? c.scope : 'per', acc: r.acc, cat: r.cat, note: r.note, amount: r.amount, date: r.next <= td ? r.next : td, remindOf: r.id })]);
      continue;
    }
    items.push([`🔁 ${r.next.slice(5).replace('-', '/')} ${r.type === 'transfer' ? '轉帳' : (c ? c.name : '')}${r.note ? '・' + r.note : ''}`, money(r.amount), () => { U.page = 'recurring'; render(); }]);
  }
  { const act = S.orders.map(o => [o, orderState(o)]);
    const todo = act.filter(([, st]) => st === 'todo').length, iss = act.filter(([o, st]) => o.issue && !['done', 'cancel'].includes(st)).length;
    if (todo || iss) items.push([`📦 ${todo ? `待出貨 ${todo} 張` : ''}${todo && iss ? '，' : ''}${iss ? `有問題 ${iss} 張` : ''}`, '', () => { U.page = 'orders'; render(); }]);
    const due = new Map();
    for (const [o, st] of act) { if (st !== 'got') continue; const pd = orderPayDate(o); if (pd && pd <= addDays(td, 1)) { const e = due.get(pd) || { n: 0, amt: 0 }; e.n++; e.amt += orderNet(o); due.set(pd, e); } }
    for (const [pd, e] of [...due].sort()) items.push([`🏪 賣貨便 ${+pd.slice(5, 7)}/${+pd.slice(8)} ${pd < td ? '該撥款了' : '預計撥款'}（${e.n} 張），進帳了就點這裡`, money(e.amt), () => openPayout(catIdByName('賣貨便'))]);
  }
  for (const a of S.annual) {
    if (!a.active) continue;
    const nx = annualNext(a); const dd = daysUntil(nx);
    if (dd <= 30) items.push([`🗓️ ${a.name} ${+nx.slice(5, 7)}/${+nx.slice(8)}${dd === 0 ? ' 今天' : `（${dd} 天後）`}${a.auto ? '' : '，記得付'}`, money(a.amount), () => { U.page = 'annual'; render(); }]);
  }
  if (!items.length) return null;
  return h('section', { class: 'card', style: { paddingTop: '10px', paddingBottom: '6px' } },
    h('div', { class: 'small muted', text: '提醒' }),
    items.map(([a, b, fn]) => h('button', { class: 'acc-row', onclick: fn }, h('span', { class: 'grow ellip', text: a }), h('span', { class: 'tnum', style: { fontWeight: 600 }, text: b }))));
}
function goalsCard() {
  if (!S.goals.length) return null;
  const bal = balances();
  const card = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '存錢目標' }), h('button', { class: 'link', onclick: () => { U.page = 'budget'; render(); }, text: '管理' })));
  for (const g of S.goals) card.append(goalRow(g, bal));
  return card;
}
function goalRow(g, bal) {
  const cur = g.acc && accMap.has(g.acc) ? (bal.get(g.acc) || 0) : (+g.saved || 0);
  const pct = g.target > 0 ? Math.max(0, Math.min(100, cur / g.target * 100)) : 0;
  const left = Math.max(0, g.target - cur);
  let hint = left <= 0 ? '已達成 🎉' : `還差 ${money(left)}`;
  if (left > 0 && g.deadline) {
    const t = now(); const [dy, dm] = g.deadline.split('-').map(Number);
    const months = (dy - t.getFullYear()) * 12 + (dm - (t.getMonth() + 1)) + 1;
    hint += months > 0 ? `，到 ${g.deadline.slice(0, 7).replace('-', '/')} 每月要存 ${money(Math.ceil(left / months))}` : '，已過期限';
  }
  return h('div', { class: 'progress' },
    h('div', { class: 'top' }, h('span', { style: { color: 'var(--text)' }, text: g.name + (g.acc && accMap.has(g.acc) ? `（${accName(g.acc)}）` : '') }), h('span', { text: `${money(cur)} / ${money(g.target)}` })),
    h('div', { class: 'ptrack' }, h('div', { class: 'pfill', style: { width: pct + '%', background: 'var(--accent)' } })),
    h('div', { class: 'small muted', style: { marginTop: '3px' }, text: hint }));
}
function onboardCard() {
  return h('section', { class: 'card hero-empty' },
    h('h2', { text: '開始使用' }),
    h('p', { class: 'note', text: '每一筆都分成「工作室」或「個人」。記帳本會分開顯示工作室損益和個人支出，帳戶餘額照實計算。資料只存在這支手機裡，記得定期備份。' }),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn primary', onclick: () => { U.page = 'import'; render(); }, text: '匯入 Money+ 舊帳' }),
      h('button', { class: 'btn', onclick: () => { U.page = 'accounts'; render(); }, text: '先設定帳戶餘額' })));
}
function backupBanner() {
  if (S.txns.length < 5) return null;
  const last = S.settings.lastBackup;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
  if (days != null && days < 14) return null;
  return h('div', { class: 'banner' },
    h('span', { text: '💾' }),
    h('span', { class: 'grow', text: days == null ? '還沒有備份過。資料只在這支手機裡，換手機或清除 Safari 資料就會不見。' : `上次備份是 ${days} 天前。` }),
    h('button', { class: 'btn sm primary', onclick: exportBackup, text: '備份' }));
}
function ytdSummary(p) { return summarize(inRange([yearRange(p.y)[0], monthRange(p.y, p.m)[1]])); }
function customBudgetBars(scope, list, p) {
  const k = p.mode === 'month' ? 1 : 12;
  return S.budgets.custom.filter(cb => cb.scope === scope && cb.amount > 0).map(cb => progress(`${cb.name}（${cb.mode === 'exclude' ? '排除' : '只算'} ${cb.cats.length} 類）`, customSpent(cb, list), cb.amount * k, scope));
}
function bizCard(b, p, list, o = {}) {
  const profit = b.inc - b.exp;
  const margin = b.inc > 0 ? Math.round(profit / b.inc * 1000) / 10 : null;
  const card = h('section', { class: 'card', 'aria-label': '工作室細項' });
  card.append(h('div', { class: 'card-head' }, scopeTag('biz'), h('button', { class: 'link', onclick: () => goList({ scope: 'biz' }), text: '看明細' })));
  if (p.mode === 'month') {
    const y = ytdSummary(p).biz, yp = y.inc - y.exp;
    card.append(h('div', { class: 'kpis' }, kpi('毛利率', margin == null ? '—' : margin + '%'), kpi('今年累計損益', money(yp, { sign: true }), yp < 0 ? 'neg' : yp > 0 ? 'pos' : ''), kpi('今年累計收入', money(y.inc), 'inc')));
    if (S.budgets.bizGoal > 0) card.append(progress('本月營收目標', b.inc, S.budgets.bizGoal, 'biz'));
  } else {
    const f = fiscalOf(todayStr()); const n = p.y < f.y ? 12 : p.y === f.y ? f.m : 1;
    card.append(h('div', { class: 'kpis' }, kpi('毛利率', margin == null ? '—' : margin + '%'), kpi('平均每月損益', money(Math.round(profit / n), { sign: true }), profit < 0 ? 'neg' : profit > 0 ? 'pos' : ''), kpi('平均每月收入', money(Math.round(b.inc / n)), 'inc')));
    if (S.budgets.bizGoal > 0) card.append(progress('年度營收目標', b.inc, S.budgets.bizGoal * 12, 'biz'));
  }
  card.append(...customBudgetBars('biz', list, p));
  if (multiLine()) card.append(h('div', { class: 'sec-title' }, h('span', { text: '各事業線' })), lineTable(b.byLine));
  if (!o.noBars) {
    card.append(h('div', { class: 'sec-title' }, h('span', { text: '成本細項' }), h('span', { class: 'num exp', text: money(b.exp) })), catBars(b.ce, 'biz', 'expense'));
    card.append(h('div', { class: 'sec-title' }, h('span', { text: '收入來源' }), h('span', { class: 'num inc', text: money(b.inc) })), catBars(b.ci, 'biz', 'income'));
  }
  return card;
}
function lineTable(byLine, withMargin) {
  const cell = (v, cls, signed) => Math.abs(v) < 0.005 ? h('td', { class: 'muted', text: '—' }) : h('td', { class: signed ? (v < 0 ? 'neg' : 'pos') : cls, text: money(v, { sign: !!signed }) });
  return h('div', { class: 'tbl-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['事業線', '收入', '成本', '損益', withMargin ? '毛利率' : null].filter(Boolean).map(x => h('th', { text: x })))),
    h('tbody', {}, S.lines.map(l => {
      const v = byLine.get(l.id) || { inc: 0, exp: 0 }, pr = v.inc - v.exp;
      return h('tr', { class: 'clickable', onclick: () => goList({ scope: 'biz', line: l.id }) },
        h('td', { text: `${l.emoji} ${l.name}` }), cell(v.inc, 'inc'), cell(v.exp, 'exp'), cell(pr, '', true),
        withMargin ? h('td', { class: 'muted', text: v.inc > 0 ? (Math.round(pr / v.inc * 1000) / 10) + '%' : '—' }) : null);
    }))));
}
function addLine() {
  const name = (prompt('新的事業線名稱（例如：3D 列印配件）') || '').trim();
  if (!name) return null;
  if (S.lines.some(l => l.name === name)) { toast('已經有這個事業線'); return null; }
  const l = { id: uid(), name, emoji: '📦' };
  S.lines.push(l); reindex(); save();
  return l;
}
function perCard(s, p, list, o = {}) {
  const card = h('section', { class: 'card', 'aria-label': '個人細項' });
  card.append(h('div', { class: 'card-head' }, scopeTag('per'), h('button', { class: 'link', onclick: () => goList({ scope: 'per' }), text: '看明細' })));
  const [ra, rb] = periodRange(p); const td = todayStr();
  const end = td < rb ? td : rb;
  const days = td < ra ? 1 : Math.round((new Date(end) - new Date(ra)) / 864e5) + 1;
  const budget = S.budgets.perTotal * (p.mode === 'month' ? 1 : 12);
  const left = budget - s.exp;
  const second = p.mode === 'month' ? kpi('今年累計支出', money(ytdSummary(p).per.exp), 'exp') : kpi('月平均支出', money(Math.round(s.exp / Math.max(1, Math.round(days / 30.4)))), 'exp');
  card.append(h('div', { class: 'kpis' }, kpi('日均支出', money(Math.round(s.exp / Math.max(1, days))), 'exp'), second,
    budget > 0 ? kpi(left >= 0 ? '預算剩下' : '超出預算', money(Math.abs(left)), left < 0 ? 'alert' : '') : kpi('預算', '未設定')));
  if (budget > 0) card.append(progress(p.mode === 'month' ? '本月預算' : '年度預算', s.exp, budget, 'per'));
  card.append(...customBudgetBars('per', list, p));
  if (o.noBars) return card;
  card.append(h('div', { class: 'sec-title' }, h('span', { text: '支出細項' }), h('span', { class: 'num exp', text: money(s.exp) })), catBars(s.ce, 'per', 'expense', { limit: 8 }));
  if (s.inc > 0) card.append(h('div', { class: 'sec-title' }, h('span', { text: '收入' }), h('span', { class: 'num inc', text: money(s.inc) })), catBars(s.ci, 'per', 'income', { limit: 4 }));
  return card;
}
function creditCycle(a) {
  if (a.type !== 'credit' || !a.closeDay) return null;
  const t = now(); const y = t.getFullYear(), m = t.getMonth() + 1, d = t.getDate();
  const cd = Math.min(a.closeDay, lastDay(y, m));
  const end = d <= cd ? clampDate(y, m, a.closeDay) : clampDate(y, m + 1, a.closeDay);
  const [ey, em] = end.split('-').map(Number);
  const prevClose = clampDate(ey, em - 1, a.closeDay);
  let spent = 0;
  for (const x of S.txns) {
    if (x.date <= prevClose || x.date > end) continue;
    if (x.type === 'expense' && x.acc === a.id) spent += x.amount;
  }
  return { spent, end };
}
/* 卡費未繳：從上次填的「卡費未繳」往後推。之後記的刷卡加上去；有設結帳日和繳款日的話，繳款日那天把已出帳的扣掉（從同一個帳戶自動扣款） */
function cardOwed(a, asOf) {
  if (a.type !== 'credit' || !a.owe) return null;
  const o = a.owe, td = asOf || todayStr();
  const after = t => t.type === 'expense' && t.acc === a.id && (t.date > o.date || (t.date === o.date && (t.created || 0) > (o.ts || 0)));
  const byDate = new Map();
  for (const t of S.txns) if (after(t) && t.date <= td) byDate.set(t.date, (byDate.get(t.date) || 0) + t.amount);
  let billed = 0, unbilled = o.amt;
  const cd = a.closeDay, pd = a.payDay;
  if (cd) {
    const [y, m, d] = o.date.split('-').map(Number);
    const prevClose = d > Math.min(cd, lastDay(y, m)) ? clampDate(y, m, cd) : clampDate(y, m - 1, cd);
    let since = 0;
    for (const t of S.txns) if (t.type === 'expense' && t.acc === a.id && t.date > prevClose && t.date <= o.date && !after(t)) since += t.amount;
    unbilled = Math.min(o.amt, since); billed = o.amt - unbilled;
  }
  let nextPay = null;
  unbilled += byDate.get(o.date) || 0;   // 填完之後才記的、同一天的刷卡
  for (let d = addDays(o.date, 1); d <= td; d = addDays(d, 1)) {
    unbilled += byDate.get(d) || 0;
    const [y, m, dd] = d.split('-').map(Number);
    if (cd && dd === Math.min(cd, lastDay(y, m))) { billed += unbilled; unbilled = 0; }
    if (cd && pd && dd === Math.min(pd, lastDay(y, m))) billed = 0;
  }
  if (pd) nextPay = nextDue(pd);
  return { owed: r2(billed + unbilled), billed: r2(billed), unbilled: r2(unbilled), since: o.date, nextPay };
}
const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
function cardLine(a) {
  const co = cardOwed(a), cyc = creditCycle(a);
  if (!co) return a.type === 'credit' ? '點一下填卡費未繳' : null;
  return `卡費未繳 ${money(co.owed)}` + (cyc ? `，${md(cyc.end)} 結帳` : '');
}
function accRow(a, bal) {
  const b = bal.get(a.id) || 0;
  const vst = a.type === 'venture' ? ventureStats(a) : null;
  const sub = vst ? `借款還剩 ${money(vst.loanLeft)}，入股 ${money(vst.equity)}` : a.type === 'credit' ? cardLine(a) : [a.owner === 'biz' ? '工作室帳戶' : '', S.holdings.some(x => x.pay === a.id) ? '定期定額扣款' : '', a.exclude ? '不計資產' : ''].filter(Boolean).join('，');
  return h('button', { class: 'acc-row', onclick: () => a.type === 'venture' ? goList({ acc: a.id }) : accountSheet(a) },
    h('span', { class: 'acc-ic' + (a.owner === 'biz' ? ' biz' : '') }, ACC_EMOJI[a.type] || '👛', a.owner === 'biz' ? h('span', { class: 'own' }) : null),
    h('span', { class: 'grow' }, h('div', { class: 'ellip', text: a.name }), sub ? h('div', { class: 'small muted ellip', text: sub }) : null),
    h('span', { class: 'acc-bal ' + (b < 0 ? 'neg' : ''), text: money(b) }));
}
const ACC_GROUP = { cash: '現金', bank: '銀行', credit: '信用卡', ewallet: '電子支付', stock: '股票投資', venture: '投資項目', receivable: '應收款', payable: '應付款', other: '其他' };
function viewWallet() {
  const bal = balances(), live = liveAccounts();
  const counted = live.filter(a => !a.exclude);
  const assets = counted.reduce((sm, a) => sm + Math.max(0, bal.get(a.id) || 0), 0);
  const debts = counted.reduce((sm, a) => sm + Math.min(0, bal.get(a.id) || 0), 0);
  const nw = assets + debts, stv = stocksValue();
  const wrap = h('div', { class: 'stack' });
  wrap.append(h('section', { class: 'card wallet-sum', 'aria-label': '淨資產' },
    h('div', { class: 'bs-label', style: { marginTop: 0 }, text: '淨資產' }),
    h('div', { class: 'bs-big' + (nw < 0 ? ' neg' : ''), text: money(nw) }),
    h('div', { class: 'bs-row' }, h('span', {}, '資產', h('b', { text: money(assets) })), h('span', {}, '負債', h('b', { class: debts < 0 ? 'exp' : '', text: money(-debts) }))),
    stv ? h('div', { class: 'small muted', style: { marginTop: '6px' }, text: `另有股票市值 ${money(Math.round(stv))}，加起來 ${money(Math.round(nw + stv))}` }) : null));
  wrap.append(settleBridge());
  const vcard = venturesCard();
  const typeOrder = [...new Set(live.map(a => a.type))];
  for (const k of typeOrder) {
    const accs = live.filter(a => a.type === k && !(k === 'venture' && vcard && a.ven));
    if (!accs.length) continue;
    const sub = accs.filter(a => !a.exclude).reduce((sm, a) => sm + (bal.get(a.id) || 0), 0);
    wrap.append(h('section', { class: 'card acc-card' },
      h('div', { class: 'acc-card-head' }, h('span', { text: ACC_GROUP[k] || k }), h('span', { class: 'num' + (sub < 0 ? ' neg' : '') }, h('small', { text: sub < 0 ? '負債' : '資產' }), money(Math.abs(sub)))),
      accs.map(a => accRow(a, bal))));
  }
  wrap.append(h('div', { class: 'row-btns' },
    h('button', { class: 'btn', onclick: () => { U.page = 'accounts'; render(); }, text: '排序、使用中的帳戶' }),
    h('button', { class: 'btn', onclick: calibrateAll, text: '校正餘額' })));
  if (vcard) wrap.append(vcard);
  const sc = stocksCard(); if (sc) wrap.append(sc);
  if (S.holdings.length && navigator.onLine !== false && !U.quoting && Date.now() - (S.settings.quoteAt || 0) > 10 * 60e3) setTimeout(() => refreshQuotes(false), 60);
  const gc = goalsCard(); if (gc) wrap.append(gc);
  return wrap;
}
