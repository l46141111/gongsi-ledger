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
function settleEnds(r) {   // 這次結算的轉帳：從哪個帳戶到哪個帳戶
  const bizAcc = liveAccounts().find(a => a.owner === 'biz');
  if (!bizAcc) return null;
  const top = [...r.perAcc.entries()].filter(([id]) => accMap.has(id) && !accMap.get(id).archived).sort((a, b) => b[1] - a[1])[0];
  const per = top ? accMap.get(top[0]) : liveAccounts().find(a => a.owner !== 'biz' && LIQUID.includes(a.type)) || liveAccounts().find(a => a.owner !== 'biz' && a.type !== 'venture');
  if (!per) return null;
  return r.due >= 0 ? { acc: per.id, to: bizAcc.id, note: '轉入公司帳' } : { acc: bizAcc.id, to: per.id, note: '公司帳還代墊' };
}
function recordSettle(r) {
  const e = settleEnds(r);
  if (!e) { U.page = 'accounts'; render(); return; }
  openEditor(null, Object.assign({ type: 'transfer', amount: Math.abs(r.due) }, e));
}
function settleToZero() {   // 到現在為止都算結清；按錯可以復原
  const prev = S.settings.settleZero;
  S.settings.settleZero = { date: todayStr(), created: Date.now() }; save(); closeSheet(); render({ keep: true });
  toastAction('公司帳已結清', '復原', () => { S.settings.settleZero = prev; save(); render({ keep: true }); toast('已復原'); }, 10000);
}
/* 「已經轉好了」：錢已經在銀行轉過，App 這邊補記一筆，或只把提醒清掉 */
function settleDone() {
  const r = settlement(), e = settleEnds(r), amt = Math.abs(r.due);
  if (amt < 0.005) return render({ keep: true });
  const zeroBtn = [h('button', { class: 'btn block', onclick: settleToZero, text: e ? '記過了，直接結清' : '直接結清' }), h('p', { class: 'note small', style: { margin: '6px 4px 14px' }, text: '不會多記一筆，只是從現在起重新算。' })];
  if (!e) return openSheet('已經轉好了', h('div', {}, zeroBtn));   // 沒有可以記轉帳的個人帳戶
  openSheet('已經轉好了', h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: `${accName(e.acc)} → ${accName(e.to)}，${money(amt)}。這筆轉帳記在 App 裡了嗎？` }),
    h('button', { class: 'btn primary block', onclick: () => {
      const t = { id: uid(), type: 'transfer', amount: amt, acc: e.acc, to: e.to, cat: null, note: e.note, date: todayStr(), created: Date.now(), batch: null, rec: null };
      S.txns.push(t); save(); closeSheet(); render({ keep: true });
      toastAction('已補記轉帳，公司帳結清了', '復原', () => { S.txns = S.txns.filter(x => x.id !== t.id); save(); render({ keep: true }); toast('已復原'); }, 10000);
    }, text: '還沒記，幫我補記一筆' }),
    h('p', { class: 'note small', style: { margin: '6px 4px 14px' }, text: '兩個帳戶的餘額會一起更新，日期記今天。' }),
    zeroBtn,
    h('button', { class: 'btn block', onclick: () => { closeSheet(); recordSettle(r); }, text: '金額或帳戶不一樣，自己填' })));
}
function flowMark(to) {
  // 工作室固定在左、個人在右（跟上面兩塊一樣），箭頭表示錢往哪邊走
  const ar = icon('arrow'); if (to === 'biz') ar.setAttribute('class', 'back');
  return h('span', { class: 'flow', 'aria-hidden': 'true' }, h('i', { class: 'biz', style: { background: 'var(--biz)' } }), ar, h('i', { class: 'per', style: { background: 'var(--per)' } }));
}
function settleBridge() {
  const hasBiz = liveAccounts().some(a => a.owner === 'biz');
  const act = (label, primary, fn) => h('span', { class: 'btn sm go' + (primary ? ' primary' : ''), role: 'button', tabindex: 0, onclick: e => { e.stopPropagation(); fn(); }, text: label });
  if (!hasBiz) return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('biz'),
    h('span', { class: 'what' }, '還要轉多少進公司帳', h('span', { class: 'small', style: { display: 'block' }, text: '先指定哪個帳戶是公司的' })), act('設定', false, openSettlement));
  const r = settlement();
  if (Math.abs(r.due) < 0.005) return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('biz'), h('span', { class: 'what' }, '公司帳和個人帳已經對清', h('b', { text: money(0) })), act('明細', false, openSettlement));
  if (r.due > 0) return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('biz'), h('span', { class: 'what' }, '還要轉入公司帳', h('b', { text: money(r.due) })), act('已經轉好了', true, settleDone));
  return h('button', { class: 'bridge', onclick: openSettlement }, flowMark('per'), h('span', { class: 'what' }, '公司帳要還你', h('b', { text: money(-r.due) })), act('已經轉好了', false, settleDone));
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
    h('button', { class: 'btn block', style: { margin: '4px 0 8px' }, onclick: settleToZero, text: '已經轉好了，直接結清' }),
    Math.abs(r.due) > 0.005 ? h('button', { class: 'btn primary block', onclick: () => { closeSheet(); recordSettle(r); }, text: r.due > 0 ? '記一筆轉入公司帳' : '記一筆公司還我' }) : null));
}
/* in-app reminders: credit-card due dates and upcoming recurring items */
function nextDue(day) {
  const t = now(); const y = t.getFullYear(), m = t.getMonth() + 1;
  const thisM = clampDate(y, m, day);
  return thisM >= todayStr() ? thisM : clampDate(y, m + 1, day);
}
/* 按掉的提醒記在 settings.remDone（鑰匙含哪一期），下一期的鑰匙不同，所以會再出現 */
const remHidden = k => !!(S.settings.remDone || {})[k];
function remSet(k, on) {
  const m = {}, old = addDays(todayStr(), -400);
  for (const [x, d] of Object.entries(S.settings.remDone || {})) if (x !== k && d > old) m[x] = d;
  if (on) m[k] = todayStr();
  S.settings.remDone = m;
}
function remDo(msg, act, undo) {
  act(); save(); render({ keep: true });
  toastAction(msg, '復原', () => { undo(); reindex(); save(); render({ keep: true }); toast('已復原'); }, 10000);
}
const remHide = (k, msg) => remDo(msg, () => remSet(k, true), () => remSet(k, false));
/* 這期卡費還差多少：帳戶欠的錢，扣掉結帳日之後才刷的（那些下一期才要繳） */
function cardBill(a, due, bal) {
  const owe = -(bal.get(a.id) || 0);
  if (!a.closeDay || owe <= 0) return r2(owe);
  const [y, m] = due.split('-').map(Number);
  const close = a.closeDay < a.payDay ? clampDate(y, m, a.closeDay) : clampDate(y, m - 1, a.closeDay);
  let later = 0;
  for (const t of S.txns) if (t.acc === a.id && t.date > close && t.type !== 'income' && t.amount > 0) later += t.amount;
  return r2(owe - later);
}
/* 卡費「已繳」：選從哪個帳戶繳的就補記一筆轉帳，或只關掉提醒 */
function cardPaid(a, bill, key) {
  const from = liveAccounts().filter(x => LIQUID.includes(x.type) && x.id !== a.id);
  const last = S.txns.filter(t => t.type === 'transfer' && t.to === a.id).sort((x, y) => y.date.localeCompare(x.date))[0];
  if (last) from.sort((x, y) => (y.id === last.acc) - (x.id === last.acc));
  openSheet('卡費已繳', h('div', {},
    from.length ? h('div', {},
      h('p', { class: 'note', style: { marginTop: 0 }, text: `${money(bill)} 從哪個帳戶繳的？點一下就幫你記好。` }),
      h('div', { class: 'list' }, from.map(x => h('button', { class: 'li', type: 'button', onclick: () => {
        const t = { id: uid(), type: 'transfer', amount: bill, acc: x.id, to: a.id, cat: null, note: '繳卡費', date: todayStr(), created: Date.now(), batch: null, rec: null };
        closeSheet(); remDo(`已記從${x.name}繳卡費`, () => { S.txns.push(t); remSet(key, true); }, () => { S.txns = S.txns.filter(y => y.id !== t.id); remSet(key, false); });
      } }, accTile(x), h('span', { class: 'grow', text: x.name }), h('span', { class: 'chev', text: '›' }))))) : null,
    h('button', { class: 'btn block', style: { marginTop: '14px' }, onclick: () => { closeSheet(); remHide(key, `${a.name}這期不再提醒`); }, text: '不用記，只關掉提醒' }),
    h('p', { class: 'note small', style: { margin: '6px 4px 0' }, text: '只關掉提醒的話，App 裡還是欠這筆卡費，下一期會一起算進去。' })));
}
function reminders() {
  const items = []; const td = todayStr(); const within = S.settings.remindDays || 5; const lim = addDays(td, within);
  const bal = balances();
  const add = o => { if (!o.key || !remHidden(o.key)) items.push(o); };
  for (const a of liveAccounts()) {
    if (a.type !== 'credit' || !a.payDay) continue;
    const due = nextDue(a.payDay); if (due > lim) continue;
    const bill = cardBill(a, due, bal), key = `card|${a.id}|${due}`;
    if (bill > 0) add({ key, icon: '💳', title: `${a.name}卡費`.replace('信用卡卡費', '信用卡費'), sub: `${md(due)} 前要繳`, amt: bill, tap: () => openEditor(null, { type: 'transfer', to: a.id, amount: bill, note: '繳卡費' }), label: '已繳', done: () => cardPaid(a, bill, key) });
  }
  for (const r of S.recurring) {
    if (!r.active || !r.next || r.next > addDays(td, r.remind ? 5 : 3)) continue;
    const c = catMap.get(r.cat), dd = daysUntil(r.next), name = r.note || (r.type === 'transfer' ? '轉帳' : c ? c.name : '固定收支');
    if (r.remind) {
      const when = dd === 0 ? '今天' : dd > 0 ? `${dd} 天後` : `過了 ${-dd} 天`;
      add({ icon: '🔔', title: name, sub: `${md(r.next)}（${when}）`, amt: r.amount, label: r.type === 'income' ? '已入帳' : '已付',
        tap: () => openEditor(null, { type: r.type, scope: c ? c.scope : 'per', acc: r.acc, to: r.to, cat: r.cat, note: r.note, amount: r.amount, line: r.line, ven: r.ven, noSettle: r.noSettle, date: r.next <= td ? r.next : td, remindOf: r.id }),
        done: () => { const was = { next: r.next, active: r.active, doneAt: r.doneAt }, nx = nextDate(r.next, r.freq, r.day), end = !nx || (r.end && nx > r.end);
          remDo(end ? `${name}已經是最後一期` : `好，下次 ${md(nx)} 再提醒`, () => { r.doneAt = r.next > td ? r.next : td; if (nx) r.next = nx; if (end) r.active = false; }, () => { const x = S.recurring.find(x => x.id === r.id); if (!x) return; Object.assign(x, was); if (was.doneAt == null) delete x.doneAt; }); } });
      continue;
    }
    const key = `rec|${r.id}|${r.next}`;
    add({ key, icon: '🔁', title: name, sub: `${md(r.next)} 會自動記帳`, amt: r.amount, tap: () => { U.page = 'recurring'; render(); }, label: '知道了', done: () => remHide(key, '這次不再提醒，到時照樣自動記帳') });
  }
  { const act = S.orders.map(o => [o, orderState(o)]);
    const todo = act.filter(([o, st]) => st === 'todo' && !o.issue && !mlQuiet(o)).map(([o]) => o), iss = act.filter(([o, st]) => o.issue && !['done', 'cancel'].includes(st)).map(([o]) => o);
    const goOrders = () => { U.page = 'orders'; U.ordTab = 'open'; render(); };
    if (todo.length) add({ icon: '📦', title: `待出貨 ${todo.length} 張`, sub: todo.map(orderTitle).join('、'), tap: goOrders, label: '都寄了', done: () => ordersTo(todo, 'sent', `${todo.length} 張改成已出貨`) });
    if (iss.length) { const key = 'issue|' + iss.map(o => o.id + ':' + o.issue).sort().join(','); add({ key, icon: '⚠️', title: `有問題的訂單 ${iss.length} 張`, sub: iss.map(orderTitle).join('、'), tap: goOrders, label: '知道了', done: () => remHide(key, '先收起來，訂單頁還看得到') }); }
    const due = new Map();
    for (const [o, st] of act) { if (st !== 'got') continue; const pd = orderPayDate(o); if (pd && pd <= addDays(td, 1)) { const e = due.get(pd) || { ids: [], amt: 0, cat: o.cat }; e.ids.push(o.id); e.amt += orderNet(o); due.set(pd, e); } }
    for (const [pd, e] of [...due].sort()) { const go = () => openPayout(e.cat, e.ids); add({ icon: '🏪', title: `賣貨便撥款 ${e.ids.length} 張`, sub: `${md(pd)} ${pd < td ? '就該撥款了' : '預計撥款'}`, amt: e.amt, tap: go, label: '已入帳', done: go }); }
    mailReminders(add);
  }
  for (const a of S.annual) {
    if (!a.active) continue;
    const nx = annualNext(a), dd = daysUntil(nx), key = `ann|${a.id}|${nx}`;
    if (dd > 30) continue;
    const sub = `${md(nx)}（${dd === 0 ? '今天' : `${dd} 天後`}）${a.auto ? '會自動記帳' : ''}`;
    add({ key, icon: '🗓️', title: a.name, sub, amt: a.amount, tap: () => { U.page = 'annual'; render(); }, label: a.auto ? '知道了' : '已付',
      done: a.auto ? () => remHide(key, '這次不再提醒，到時照樣自動記帳')
        : () => { const was = a.lastYear; remDo(`${a.name}今年已付`, () => { a.lastYear = +nx.slice(0, 4); }, () => { const x = S.annual.find(x => x.id === a.id); if (x) x.lastYear = was; }); } });
  }
  return items;
}
function remindersCard() {
  const items = reminders();
  if (!items.length) return null;
  return h('section', { class: 'card rem-card' },
    h('div', { class: 'tag' }, '提醒', h('span', { class: 'cnt', text: String(items.length) })),
    items.map(o => h('div', { class: 'rem-row' },
      h('button', { class: 'rem-main', type: 'button', onclick: o.tap },
        h('span', { class: 'rem-ic', 'aria-hidden': 'true', text: o.icon }),
        h('span', { class: 'grow' }, h('span', { class: 'rem-t ellip', text: o.title }), h('span', { class: 'small muted ellip', text: o.sub })),
        o.amt ? h('span', { class: 'rem-amt', text: money(o.amt) }) : null),
      h('button', { class: 'rem-done', type: 'button', 'aria-label': `${o.title}：${o.label}`, onclick: o.done, text: o.label }))));
}
function goalsCard() {
  if (!S.goals.length) return null;
  const bal = balances();
  const card = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '存錢目標' }), h('button', { class: 'link', onclick: () => { U.page = 'budget'; render(); }, text: '管理' })));
  for (const g of S.goals) card.append(goalRow(g, bal));
  return card;
}
const goalSaved = (g, bal) => g.acc && accMap.has(g.acc) ? (bal.get(g.acc) || 0) : (+g.saved || 0);
function goalRow(g, bal) {
  const cur = goalSaved(g, bal);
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
      h('button', { class: 'btn primary', onclick: () => { U.page = 'accounts'; render(); }, text: '先設定帳戶餘額' })));
}
function backupBanner() {
  if (S.txns.length < 5) return null;
  if (!abReady) return null;
  if (AB) return !abLate() || (S.settings.bkSnooze || 0) > Date.now() ? null : h('div', { class: 'banner bk' },
    h('div', { class: 'grow' }, h('b', { text: '自動備份停了' }), h('div', { class: 'small muted', text: `${AB.err || '超過 3 天沒備份成功'}。` })),
    h('button', { class: 'btn sm primary', onclick: () => { U.tab = 'settings'; U.page = 'backup'; render(); }, text: '去看看' }),
    h('button', { class: 'btn sm', onclick: () => remDo('三天後再提醒', () => { S.settings.bkSnooze = Date.now() + 3 * 864e5; }, () => { S.settings.bkSnooze = 0; }), text: '改天' }));
  const last = S.settings.lastBackup;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
  if (days != null && days < 14) return null;
  if ((S.settings.bkSnooze || 0) > Date.now()) return null;
  return h('div', { class: 'banner bk' },
    h('div', { class: 'grow' }, h('b', { text: days == null ? '還沒有備份過' : `${days} 天沒備份了` }), h('div', { class: 'small muted', text: '帳只存在這支手機。按「備份」存一份到「檔案」或 iCloud。' })),
    h('button', { class: 'btn sm primary', onclick: exportBackup, text: '備份' }),
    h('button', { class: 'btn sm', onclick: () => remDo('三天後再提醒', () => { S.settings.bkSnooze = Date.now() + 3 * 864e5; }, () => { S.settings.bkSnooze = 0; }), text: '改天' }));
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
    accTile(a),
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
  wrap.append(h('section', { class: 'hero', 'aria-label': '淨資產' },
    h('div', { class: 'k', text: '淨資產' }),
    h('div', { class: 'v' + (money(nw).length > 11 ? ' long' : ''), text: money(nw) }),
    h('div', { class: 'row' }, h('span', {}, '資產', h('b', { text: money(assets) })), h('span', {}, '負債', h('b', { text: money(-debts) }))),
    stv ? h('div', { class: 'k', style: { marginTop: '6px' }, text: `另有股票市值 ${money(Math.round(stv))}，加起來 ${money(Math.round(nw + stv))}` }) : null));
  if (live.some(a => a.owner === 'biz')) {   // 錢放在公司帳戶還是個人帳戶
    // 這兩塊是「戶頭裡有多少」，設成「不計資產」的帳戶也要算，不然公司帳戶會寫成 0；淨資產照舊不算它們
    const half = (k, ic, name) => {
      const accs = live.filter(a => a.type !== 'venture' && (a.owner === 'biz') === (k === 'biz')), txt = money(r2(accs.reduce((sm, a) => sm + (bal.get(a.id) || 0), 0)));
      return h('div', { class: 'half ' + k }, h('span', { class: 'nm' }, ic, name), h('span', { class: 'v' + longCls(txt), style: { marginTop: '10px' }, text: txt }),
        h('span', { class: 'who', text: (accs.length === 1 ? accs[0].name : `${accs.length} 個帳戶`) + (accs.some(a => a.exclude) ? '（含不計資產）' : '') }));
    };
    wrap.append(h('div', { class: 'duo money' }, half('biz', '🏪', '公司帳戶'), half('per', '🏠', '個人帳戶')));
  }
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
