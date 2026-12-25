/* ----- budget ----- */
function viewBudget() {
  const wrap = h('div', { class: 'stack' });
  const num = (val, on) => h('input', { type: 'number', inputmode: 'decimal', min: 0, value: val || '', placeholder: '0 = 不設定', onchange: e => { on(Math.max(0, r2(e.target.value))); save(); } });
  wrap.append(h('section', { class: 'card' },
    h('label', { class: 'field' }, h('span', { text: '個人每月總預算' }), num(S.budgets.perTotal, v => S.budgets.perTotal = v)),
    h('label', { class: 'field' }, h('span', { text: '工作室每月營收目標' }), num(S.budgets.bizGoal, v => S.budgets.bizGoal = v)),
    h('p', { class: 'note small', style: { margin: 0 }, text: '年度模式會自動乘以 12。' })));

  wrap.append(h('div', { class: 'li-label', text: '自訂預算（只算某些類別，或排除某些類別）' }));
  const bal = balances(); const cur = inRange(periodRange({ mode: 'month', ...fiscalOf(todayStr()) }));
  wrap.append(h('div', { class: 'list' },
    S.budgets.custom.length ? S.budgets.custom.map(cb => h('button', { class: 'li', onclick: () => editCustomBudget(cb) },
      h('span', { class: 'dot ' + cb.scope }),
      h('span', { class: 'grow' }, h('div', { text: `${cb.name}・每月 ${money(cb.amount)}` }),
        h('div', { class: 'small muted ellip', text: `${SCOPE[cb.scope]}・${cb.mode === 'exclude' ? '排除' : '只算'}：${cb.cats.map(catName).join('、') || '（未選類別）'}・本月已用 ${money(customSpent(cb, cur))}` })),
      h('span', { class: 'chev', text: '›' }))) : h('div', { class: 'li muted small', text: '例如「生活費（排除房租）」、「工作室進貨＋運費」' }),
    h('button', { class: 'li link', onclick: () => editCustomBudget(null), text: '＋ 新增自訂預算' })));

  wrap.append(h('div', { class: 'li-label', text: '存錢目標' }));
  wrap.append(h('div', { class: 'list' },
    S.goals.length ? S.goals.map(g => h('button', { class: 'li', onclick: () => editGoal(g), style: { display: 'block' } }, goalRow(g, bal))) : h('div', { class: 'li muted small', text: '例如「工作室週轉金」綁定元大帳戶、「日本補貨基金」手動記錄' }),
    h('button', { class: 'li link', onclick: () => editGoal(null), text: '＋ 新增存錢目標' })));

  for (const s of ['per', 'biz']) {
    wrap.append(h('div', { class: 'li-label' }, h('span', { class: 'dot ' + s, style: { marginRight: '6px' } }), `${SCOPE[s]}各類別每月預算`));
    wrap.append(h('div', { class: 'list' }, sortedCats(s, 'expense').map(c => h('label', { class: 'li' },
      h('span', {}, catGlyph(c)), h('span', { class: 'grow', text: c.name }),
      h('span', { style: { width: '120px' } }, num(S.budgets.cat[c.id], v => { if (v) S.budgets.cat[c.id] = v; else delete S.budgets.cat[c.id]; }))))));
  }
  wrap.append(h('p', { class: 'note small', text: '設了類別預算，圖表分析的支出清單會列出預算，超過會變紅字。' }));
  return wrap;
}
function editCustomBudget(cb) {
  const isNew = !cb;
  const st = cb ? JSON.parse(JSON.stringify(cb)) : { id: uid(), name: '', amount: 0, scope: 'per', mode: 'exclude', cats: [] };
  const body = h('div');
  const draw = () => {
    const name = h('input', { value: st.name, placeholder: '例如：生活費', oninput: e => st.name = e.target.value });
    const amt = h('input', { type: 'number', inputmode: 'decimal', value: st.amount || '', oninput: e => st.amount = r2(e.target.value) });
    body.replaceChildren(
      h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '名稱' }), name), h('label', { class: 'field' }, h('span', { text: '每月金額' }), amt)),
      h('div', { class: 'ed-top' }, seg([['per', '個人', 'per'], ['biz', '工作室', 'biz']], st.scope, v => { st.scope = v; st.cats = []; draw(); }, 'wide scope')),
      h('div', { class: 'ed-top' }, seg([['exclude', '排除勾選的類別'], ['include', '只算勾選的類別']], st.mode, v => { st.mode = v; draw(); }, 'wide')),
      h('div', { class: 'list' }, sortedCats(st.scope, 'expense').map(c => h('label', { class: 'li' },
        h('input', { type: 'checkbox', checked: st.cats.includes(c.id), onchange: e => { st.cats = e.target.checked ? [...st.cats, c.id] : st.cats.filter(x => x !== c.id); } }),
        h('span', {}, catGlyph(c)), h('span', { class: 'grow', text: c.name })))),
      h('div', { class: 'row-btns', style: { marginTop: '12px' } },
        h('button', { class: 'btn primary', onclick: () => {
          if (!st.name.trim()) return toast('請輸入名稱'); if (!(st.amount > 0)) return toast('請輸入金額');
          st.name = st.name.trim();
          if (isNew) S.budgets.custom.push(st); else Object.assign(cb, st);
          save(); closeSheet(); render({ keep: true });
        }, text: '儲存' }),
        !isNew ? h('button', { class: 'btn danger', onclick: () => { if (!confirm(`刪除預算「${cb.name}」？`)) return; S.budgets.custom = S.budgets.custom.filter(x => x.id !== cb.id); save(); closeSheet(); render({ keep: true }); }, text: '刪除' }) : null));
  };
  draw();
  openSheet(isNew ? '新增自訂預算' : '編輯自訂預算', body);
}
function editGoal(g) {
  const isNew = !g;
  const st = g ? Object.assign({}, g) : { id: uid(), name: '', target: 0, acc: '', saved: 0, deadline: '' };
  const name = h('input', { value: st.name, placeholder: '例如：工作室週轉金' });
  const target = h('input', { type: 'number', inputmode: 'decimal', value: st.target || '' });
  const acc = h('select', {}, h('option', { value: '', text: '不綁帳戶（手動記錄已存金額）' }), liveAccounts().map(a => h('option', { value: a.id, selected: st.acc === a.id ? true : null, text: `用「${a.name}」的餘額` })));
  const saved = h('input', { type: 'number', inputmode: 'decimal', value: st.saved || '' });
  const savedField = h('label', { class: 'field' }, h('span', { text: '目前已存' }), saved);
  const dl = h('input', { type: 'month', value: st.deadline ? st.deadline.slice(0, 7) : '' });
  const sync = () => { savedField.hidden = !!acc.value; }; acc.addEventListener('change', sync); sync();
  openSheet(isNew ? '新增存錢目標' : '編輯存錢目標', h('div', {},
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '名稱' }), name), h('label', { class: 'field' }, h('span', { text: '目標金額' }), target)),
    h('label', { class: 'field' }, h('span', { text: '進度怎麼算' }), acc), savedField,
    h('label', { class: 'field' }, h('span', { text: '期限（選填，會算每月要存多少）' }), dl),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn primary', onclick: () => {
        if (!name.value.trim()) return toast('請輸入名稱'); if (!(+target.value > 0)) return toast('請輸入目標金額');
        Object.assign(st, { name: name.value.trim(), target: r2(target.value), acc: acc.value, saved: r2(saved.value), deadline: dl.value ? dl.value + '-01' : '' });
        if (isNew) S.goals.push(st); else Object.assign(g, st);
        save(); closeSheet(); render({ keep: true });
      }, text: '儲存' }),
      !isNew ? h('button', { class: 'btn danger', onclick: () => { if (!confirm(`刪除目標「${g.name}」？`)) return; S.goals = S.goals.filter(x => x.id !== g.id); save(); closeSheet(); render({ keep: true }); }, text: '刪除' }) : null)));
}

/* ----- recurring ----- */
function viewRecurring() {
  const wrap = h('div', { class: 'stack' });
  if (!S.recurring.length) wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: '房租、電信費、訂閱這類固定要付或會收到的錢，設一次就好。可以選到期自動記帳，或只提醒你。' })));
  else wrap.append(h('div', { class: 'list' }, S.recurring.map(r => {
    const c = catMap.get(r.cat);
    return h('button', { class: 'li', onclick: () => editRecurring(r) },
      h('span', {}, r.type === 'transfer' ? '🔁' : catGlyph(c)),
      h('span', { class: 'grow' },
        h('div', { text: r.inst ? `${r.note || (c ? c.name : '分期')} 分 ${r.inst.n} 期，每期 ${money(r.amount)}` : `${r.type === 'transfer' ? '轉帳' : (c ? c.name : '?')} ${money(r.amount)}${r.note ? '，' + r.note : ''}` }),
        r.inst ? h('div', { class: 'small muted', text: r.active ? `分期 ${Math.min(r.inst.k, r.inst.n + 1) - 1}/${r.inst.n} 已記，還有 ${r.inst.n - r.inst.k + 1} 期 ${money(r.amount * (r.inst.n - r.inst.k + 1))}，${accName(r.acc)}` : `分期 ${r.inst.n} 期已記完，總額 ${money(r.inst.total)}` }) :
        h('div', { class: 'small muted', text: `${FREQ[r.freq]}${r.remind ? '・只提醒' : ''}，${r.active ? '下次 ' + (r.next.slice(0, 4) === todayStr().slice(0, 4) ? '' : r.next.slice(0, 4) + '/') + md(r.next) + (r.end ? `，到 ${r.end.slice(0, 7).replace('-', '/')}` : '') : '已結束或暫停'}，${r.type === 'transfer' ? '' : SCOPE[c ? c.scope : 'per'] + '，'}${accName(r.acc)}` })),
      h('span', { class: 'chev', text: '›' }));
  })));
  wrap.append(h('button', { class: 'btn block primary', onclick: () => openEditor(null, { fixed: true }), text: '＋ 新增固定收支' }));
  return wrap;
}
/* ============ 訂單：卡拍拍、賣貨便… 出貨到撥款，撥款才記收入 ============ */
const ORDER_ST = { todo: '待出貨', sent: '已出貨', got: '已取貨', done: '已撥款', cancel: '已取消' };
const catIdByName = name => { const c = S.categories.find(x => x.scope === 'biz' && x.kind === 'income' && x.name === name && !x.archived); return c ? c.id : null; };
const isMyship = o => catName(o.cat) === '賣貨便';
const orderPaidTxn = o => o.paidTxn ? S.txns.find(t => t.id === o.paidTxn) || null : null;
const orderState = o => o.status === 'cancel' ? 'cancel' : orderPaidTxn(o) || o.settled ? 'done' : (o.status === 'done' ? 'got' : o.status || 'todo');
/* 這張單賺多少：進帳扣掉成本和退款。成本只用來算這個，不會另外記支出 */
const orderGain = o => r2(orderNet(o) - (+o.cost || 0) - (o.refunds || []).reduce((s, id) => { const t = S.txns.find(t => t.id === id); return s + (t ? t.amount : 0); }, 0));
const orderNet = o => r2((+o.price || 0) - (+o.ship || 0) - (+o.fee || 0));
/* 賣貨便：週一到週三取貨 → 隔週一撥款；週四到週日取貨 → 隔週三撥款（遇假日順延，所以只是預計） */
function orderPayDate(o) {
  if (!isMyship(o) || !o.gotAt) return null;
  const dow = new Date(o.gotAt + 'T00:00:00').getDay(), mon = addDays(o.gotAt, -((dow + 6) % 7)), next = addDays(mon, 7);
  return dow >= 1 && dow <= 3 ? next : addDays(next, 2);
}
/* 一次改幾張訂單的狀態，按錯可以復原 */
function ordersTo(list, k, msg, lost = []) {   // lost：沒取貨的運費，這次一起結掉
  const prev = new Map(list.concat(lost).map(o => [o.id, JSON.stringify(o)]));
  for (const o of list) {
    if (k === 'done') { o.settled = true; if (!o.gotAt) o.gotAt = todayStr(); o.status = 'got'; continue; }
    o.status = k;
    if (!o.sentAt) o.sentAt = todayStr();
    if (k === 'got' && !o.gotAt) o.gotAt = todayStr();
  }
  for (const o of lost) o.shipLostPaid = 'settled';
  save(); render({ keep: true });
  toastAction(msg, '復原', () => { S.orders = S.orders.map(o => prev.has(o.id) ? JSON.parse(prev.get(o.id)) : o); save(); render({ keep: true }); toast('已復原'); }, 10000);
}
const orderTitle = o => [o.buyer, o.item].filter(Boolean).join('・') || '（沒填買家）';
function viewOrders() {
  const wrap = h('div', { class: 'stack' }), tab = U.ordTab || 'open';
  const all = S.orders.map(o => [o, orderState(o)]);
  const cnt = k => all.filter(([, st]) => k === 'open' ? ['todo', 'sent', 'got'].includes(st) : st === k).length;
  wrap.append(seg([['open', `進行中 ${cnt('open')}`], ['done', '已撥款'], ['cancel', '已取消']], tab, v => { U.ordTab = v; render({ keep: true }); }, 'wide'));
  wrap.append(h('div', { class: 'row-btns' },
    h('button', { class: 'btn primary', onclick: () => editOrder(null), text: '＋ 新增訂單' }),
    h('button', { class: 'btn', onclick: () => openPayout(null), text: '💰 登記撥款' })));
  wrap.append(mailCard());
  const row = ([o, st]) => {
    const c = catMap.get(o.cat), pd = st === 'got' ? orderPayDate(o) : null;
    const sub = [c ? c.name : '平台已刪除', tab === 'open' && !o.issue ? '' : ORDER_ST[st], pd ? `預計 ${+pd.slice(5, 7)}/${+pd.slice(8)} 撥款` : '', mlNote(o), o.issue ? '⚠️ ' + o.issue : ''].filter(Boolean).join('・');
    const next = { todo: ['已出貨', () => ordersTo([o], 'sent', '已出貨')], sent: ['已取貨', () => ordersTo([o], 'got', '已取貨')], got: ['已撥款', () => openPayout(o.cat, [o.id])] }[st];
    return h('div', { class: 'li' }, h('button', { class: 'li-main', type: 'button', onclick: () => editOrder(o) },
      h('span', {}, catGlyph(c)),
      h('span', { class: 'grow' }, h('div', { class: 'ellip', text: orderTitle(o) }), h('div', { class: 'small ' + (o.issue && st !== 'done' && st !== 'cancel' ? 'neg' : 'muted') + ' ellip', text: sub })),
      h('span', { style: { textAlign: 'right' } }, h('div', { class: 'tnum', style: { fontWeight: 600 }, text: money(o.price || 0) }), +o.cost > 0 && st !== 'cancel' ? h('div', { class: 'small muted tnum', text: '賺 ' + money(orderGain(o)) }) : null)),
      next ? h('button', { class: 'li-act', type: 'button', 'aria-label': `${orderTitle(o)}：${next[0]}`, onclick: next[1], text: next[0] }) : null);
  };
  const list = all.filter(([, st]) => tab === 'open' ? ['todo', 'sent', 'got'].includes(st) : st === tab);
  if (!list.length) { wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: tab === 'open' ? '沒有進行中的訂單。成立一張單就按「＋ 新增訂單」，出貨、取貨點一下改狀態；錢進帳時按「登記撥款」才記成收入。' : '沒有訂單。' }))); return wrap; }
  if (tab === 'open') {
    const kpp = catIdByName('卡拍拍');
    const groups = [['⚠️ 有問題', x => !!x[0].issue], ['待出貨', x => x[1] === 'todo' && !x[0].issue], ['已出貨', x => x[1] === 'sent' && !x[0].issue], ['卡拍拍餘額裡，還沒提領', x => x[1] === 'got' && !x[0].issue && x[0].cat === kpp], ['已取貨，等撥款', x => x[1] === 'got' && !x[0].issue && x[0].cat !== kpp]];
    for (const [title, f] of groups) { const g = list.filter(f); if (!g.length) continue; wrap.append(h('div', { class: 'li-label', text: `${title}（${g.length}）` }), h('div', { class: 'list' }, g.sort((a, b) => (a[0].date || '').localeCompare(b[0].date || '')).map(row)));
      if (g[0][1] === 'got' && g[0][0].cat === kpp && g.length > 1) wrap.append(h('button', { class: 'btn block', onclick: () => openPayout(kpp, g.map(([o]) => o.id)), text: `我提領了這 ${g.length} 張（約 ${money(g.reduce((s, [o]) => s + orderNet(o), 0))}）` })); }
    const waiting = list.filter(([, st]) => st === 'got' || st === 'sent').reduce((s, [o]) => s + orderNet(o), 0);
    if (waiting) wrap.append(h('p', { class: 'note small', style: { textAlign: 'center' }, text: `已出貨還沒撥款的，扣掉運費和手續費大約 ${money(waiting)}` }));
  } else wrap.append(h('div', { class: 'list' }, list.sort((a, b) => (b[0].date || '').localeCompare(a[0].date || '')).slice(0, 200).map(row)));
  return wrap;
}
function editOrder(o0) {
  const isNew = !o0;
  const o = o0 ? Object.assign({}, o0) : { id: uid(), cat: S.settings.lastOrderCat && catMap.has(S.settings.lastOrderCat) ? S.settings.lastOrderCat : catIdByName('卡拍拍'), buyer: '', item: '', price: '', ship: '', fee: '', date: todayStr(), status: 'todo', line: lineIdx.has(S.settings.lastLine) ? S.settings.lastLine : (S.lines[0] || {}).id, created: Date.now() };
  const st = isNew ? 'todo' : orderState(o0);
  const plats = sortedCats('biz', 'income');
  const num = (v, ph, lbl) => h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: v === '' || v == null ? '' : v, placeholder: ph, 'aria-label': lbl });
  const buyer = h('input', { value: o.buyer || '', placeholder: '買家暱稱', 'aria-label': '買家' });
  const item = h('input', { value: o.item || '', placeholder: '例如 皮卡丘 SAR', 'aria-label': '內容' });
  const price = num(o.price, '0', '金額'), cost = num(o.cost || '', '選填', '成本'), ship = num(o.ship, '0', '運費'), fee = num(o.fee, '0', '平台扣的手續費');
  const date = h('input', { type: 'date', value: o.date || todayStr(), 'aria-label': '成立日期' });
  const gotAt = h('input', { type: 'date', value: o.gotAt || '', 'aria-label': '取貨日' });
  const issueOn = h('input', { type: 'checkbox', checked: !!o.issue });
  const issue = h('input', { value: o.issue || '', placeholder: '例如 買家說卡有折痕，等照片', 'aria-label': '問題說明' });
  const platBox = h('div', { class: 'accs' });
  const msg = h('p', { class: 'note small', style: { marginTop: 0 } });
  const drawPlat = () => platBox.replaceChildren(...plats.map(c => h('button', { class: 'chip' + (o.cat === c.id ? ' on' : ''), type: 'button', onclick: () => { o.cat = c.id; drawPlat(); hint(); } }, catGlyph(c), c.name)));
  const hint = () => {
    const net = r2((+price.value || 0) - (+ship.value || 0) - (+fee.value || 0));
    msg.textContent = (+price.value > 0 ? `撥款時大約進帳 ${money(net)}${+cost.value > 0 ? `，賺 ${money(net - cost.value)}` : ''}。` : '') + (catName(o.cat) === '賣貨便' ? '賣貨便：運費從貨款扣；買家刷卡扣 2%、icash Pay 扣 2.2%。' : '');
  };
  [price, ship, fee, cost].forEach(x => x.addEventListener('input', hint));
  drawPlat(); hint();
  const read = () => {
    if (!o.cat) { toast('請選平台'); return false; }
    if (!(+price.value > 0)) { toast('請填金額'); return false; }
    Object.assign(o, { buyer: buyer.value.trim(), item: item.value.trim(), price: r2(price.value), ship: +ship.value > 0 ? r2(ship.value) : 0, fee: +fee.value > 0 ? r2(fee.value) : 0, cost: +cost.value > 0 ? r2(cost.value) : 0, date: date.value || todayStr(), issue: issueOn.checked ? (issue.value.trim() || '有問題') : null });
    if (gotAt.value) o.gotAt = gotAt.value;
    return true;
  };
  const store = (msgText) => {
    const i = S.orders.findIndex(x => x.id === o.id);
    if (i >= 0) S.orders[i] = o; else S.orders.push(o);
    S.settings.lastOrderCat = o.cat; save(); closeSheet(); render({ keep: true }); if (msgText) toast(msgText);
  };
  const setSt = (k, label) => () => {
    if (!read()) return;
    o.status = k;
    if (k === 'sent' && !o.sentAt) o.sentAt = todayStr();
    if (k === 'got') { o.gotAt = gotAt.value || todayStr(); if (!o.sentAt) o.sentAt = o.gotAt; }
    store(label + (k === 'got' && orderPayDate(o) ? `，預計 ${+orderPayDate(o).slice(5, 7)}/${+orderPayDate(o).slice(8)} 撥款` : ''));
  };
  const btns = [];
  if (st === 'todo' && !isNew) btns.push(h('button', { class: 'btn primary', onclick: setSt('sent', '已出貨'), text: '📮 已出貨' }));
  if ((st === 'todo' || st === 'sent') && !isNew) btns.push(h('button', { class: 'btn' + (st === 'sent' ? ' primary' : ''), onclick: setSt('got', '已取貨'), text: '✅ 已取貨' }));
  if (['todo', 'sent', 'got'].includes(st) && !isNew) btns.push(h('button', { class: 'btn', onclick: () => { if (!read()) return; const i = S.orders.findIndex(x => x.id === o.id); if (i >= 0) S.orders[i] = o; save(); closeSheet(); openPayout(o.cat, [o.id]); }, text: '💰 已撥款' }));
  const paid = !isNew ? orderPaidTxn(o0) : null;
  const refunds = (o.refunds || []).map(id => S.txns.find(t => t.id === id)).filter(Boolean);
  openSheet(isNew ? '新增訂單' : '訂單', h('div', {},
    h('div', { class: 'lbl', style: { marginTop: 0 }, text: '平台' }), platBox,
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '買家' }), buyer), h('label', { class: 'field' }, h('span', { text: '成立日期' }), date)),
    h('label', { class: 'field' }, h('span', { text: '內容' }), item),
    h('div', { class: 'fgrid3' }, h('label', { class: 'field' }, h('span', { text: '金額' }), price), h('label', { class: 'field' }, h('span', { text: '運費' }), ship), h('label', { class: 'field' }, h('span', { text: '手續費' }), fee)),
    h('label', { class: 'field', style: { marginTop: '10px' } }, h('span', { text: '這張卡當初多少錢買的（選填，用來算賺多少）' }), cost),
    msg,
    !isNew && (st === 'got' || o.gotAt) ? h('label', { class: 'field' }, h('span', { text: '取貨日（算撥款日用）' }), gotAt) : null,
    h('label', { class: 'li', style: { padding: '8px 0' } }, issueOn, h('span', { class: 'grow' }, h('div', { text: '有問題（客訴、退貨、改金額談不攏）' }), h('div', { class: 'small muted', text: '會排在最上面，記帳本也會提醒' }))),
    h('label', { class: 'field' }, h('span', { text: '問題說明' }), issue),
    !isNew ? h('p', { class: 'note small', text: `狀態：${ORDER_ST[st]}${o.sentAt ? `，${+o.sentAt.slice(5, 7)}/${+o.sentAt.slice(8)} 出貨` : ''}${paid ? `，${+paid.date.slice(5, 7)}/${+paid.date.slice(8)} 撥款記在 ${accName(paid.acc)}` : ''}${refunds.length ? `，退款 ${money(refunds.reduce((a, t) => a + t.amount, 0))}` : ''}` }) : null,
    btns.length ? h('div', { class: 'row-btns' }, btns) : null,
    h('div', { class: 'row-btns', style: { marginTop: '8px' } },
      h('button', { class: 'btn' + (isNew ? ' primary' : ''), onclick: () => { if (read()) store(isNew ? '已新增訂單' : '已更新'); }, text: isNew ? '儲存' : '儲存變更' }),
      st === 'done' && o.settled && !paid ? h('button', { class: 'btn', onclick: () => { delete o.settled; store('改回等撥款'); }, text: '改回等撥款' }) : null,
      st === 'done' ? h('button', { class: 'btn', onclick: () => { if (!read()) return; const i = S.orders.findIndex(x => x.id === o.id); if (i >= 0) S.orders[i] = o; save(); closeSheet(); orderRefund(o); }, text: '↩️ 退款給買家' }) : null,
      !isNew && st !== 'cancel' && st !== 'done' ? h('button', { class: 'btn danger', onclick: () => {
        if (!confirm(st === 'todo' ? '取消這張訂單？' : '取消這張訂單？已經寄出的話，運費會在登記撥款時提醒你扣掉。')) return;
        if (!read()) return;
        o.cancelFrom = st; o.status = 'cancel'; o.cancelAt = todayStr(); if (st !== 'todo' && o.ship > 0 && isMyship(o)) o.shipLost = true;
        store('已取消');
      }, text: '取消訂單' }) : null,
      !isNew && st === 'cancel' ? h('button', { class: 'btn', onclick: () => { o.status = o.cancelFrom || 'todo'; delete o.cancelFrom; delete o.cancelAt; delete o.shipLost; store('已恢復'); }, text: '恢復訂單' }) : null,
      !isNew && st !== 'done' ? h('button', { class: 'btn danger', onclick: () => {
        const i = S.orders.findIndex(x => x.id === o0.id); if (i < 0) return;
        S.orders.splice(i, 1); save(); closeSheet(); render({ keep: true });
        toastAction('已刪除訂單', '復原', () => { S.orders.splice(Math.min(i, S.orders.length), 0, o0); save(); render({ keep: true }); toast('已復原'); }, 10000);
      }, text: '刪除' }) : null)), { tall: true });
}
/* 登記撥款：勾這次進帳的訂單，記成一筆工作室收入；賣貨便沒取貨的運費一起扣 */
function openPayout(cat, pre) {
  const plats = sortedCats('biz', 'income');
  cat = cat && catMap.has(cat) ? cat : (S.orders.find(o => orderState(o) === 'got') || S.orders.find(o => orderState(o) === 'sent') || {}).cat || catIdByName('卡拍拍');
  const box = h('div');
  let picked = new Set(pre || []), lost = null, amtTouched = false;
  const amt = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', 'aria-label': '實際進帳金額', oninput: () => { amtTouched = true; } });
  const date = h('input', { type: 'date', value: todayStr(), 'aria-label': '進帳日期' });
  const accSel = h('select', { 'aria-label': '進帳帳戶' });
  const draw = () => {
    const cands = S.orders.filter(o => o.cat === cat && (['sent', 'got'].includes(orderState(o)) || (orderState(o) === 'todo' && (pre || []).includes(o.id)))).sort((a, b) => (a.gotAt || a.date || '').localeCompare(b.gotAt || b.date || ''));
    if (!pre && !picked.size) cands.filter(o => orderState(o) === 'got' && (!orderPayDate(o) || orderPayDate(o) <= todayStr())).forEach(o => picked.add(o.id));
    const lostList = S.orders.filter(o => o.cat === cat && o.shipLost && !(o.shipLostPaid && (o.shipLostPaid === 'settled' || S.txns.some(t => t.id === o.shipLostPaid))));
    if (lost == null) lost = new Set(lostList.map(o => o.id));
    const sum = () => r2(cands.filter(o => picked.has(o.id)).reduce((s, o) => s + orderNet(o), 0) - lostList.filter(o => lost.has(o.id)).reduce((s, o) => s + (+o.ship || 0), 0));
    const upd = () => { if (!amtTouched) amt.value = sum() > 0 ? sum() : ''; };
    const rememberAcc = (S.settings.payAcc || {})[cat];
    const accs = liveAccounts().filter(a => a.type !== 'credit' && a.type !== 'venture' && a.type !== 'stock');
    const defAcc = rememberAcc && accMap.has(rememberAcc) ? rememberAcc : (accs.find(a => /中信|中國信託/.test(a.name) && catName(cat) === '賣貨便') || accs.find(a => a.owner === 'biz') || accs[0] || {}).id;
    accSel.replaceChildren(...accs.map(a => h('option', { value: a.id, selected: a.id === (accSel.value || defAcc) ? true : null, text: `${ACC_EMOJI[a.type]} ${a.name}` })));
    const ck = (o, on, set, label, sub, val) => h('label', { class: 'li' }, h('input', { type: 'checkbox', checked: on ? true : null, onchange: e => { if (e.target.checked) set.add(o.id); else set.delete(o.id); upd(); } }),
      h('span', { class: 'grow' }, h('div', { class: 'ellip', text: label }), h('div', { class: 'small muted', text: sub })), h('span', { class: 'tnum', text: val }));
    box.replaceChildren(
      h('div', { class: 'accs', style: { marginBottom: '8px' } }, plats.map(c => h('button', { class: 'chip' + (cat === c.id ? ' on' : ''), type: 'button', onclick: () => { cat = c.id; picked = new Set(); lost = null; amtTouched = false; draw(); } }, catGlyph(c), c.name))),
      cands.length ? h('div', { class: 'list' }, cands.map(o => { const pd = orderPayDate(o); return ck(o, picked.has(o.id), picked, orderTitle(o), `${ORDER_ST[orderState(o)]}${pd ? `，預計 ${+pd.slice(5, 7)}/${+pd.slice(8)} 撥款` : ''}，${money(o.price)} − 運費 ${money(o.ship || 0)}${o.fee ? ' − 手續費 ' + money(o.fee) : ''}`, money(orderNet(o))); }))
        : h('p', { class: 'note', text: `${catName(cat)}沒有已出貨、還沒撥款的訂單。` }),
      lostList.length ? h('div', {}, h('div', { class: 'lbl', text: '沒取貨的運費（從這次撥款扣）' }), h('div', { class: 'list' }, lostList.map(o => ck(o, lost.has(o.id), lost, orderTitle(o), '買家沒取貨，運費不退', '−' + money(o.ship))))) : null,
      h('div', { class: 'fgrid', style: { marginTop: '12px' } }, h('label', { class: 'field' }, h('span', { text: '實際進帳金額' }), amt), h('label', { class: 'field' }, h('span', { text: '進帳日期' }), date)),
      h('label', { class: 'field' }, h('span', { text: '進到哪個帳戶' }), accSel),
      h('p', { class: 'note small', style: { marginTop: 0 }, text: '金額先幫你算好，跟銀行進帳不同就改成實際的。會記成一筆工作室收入，類別是平台名稱。' }),
      h('button', { class: 'btn primary block', onclick: () => {
        const ids = cands.filter(o => picked.has(o.id)).map(o => o.id), lids = lostList.filter(o => lost.has(o.id)).map(o => o.id);
        const v = r2(amt.value);
        if (!ids.length) return toast('勾選這次撥款的訂單');
        if (!(v > 0)) return toast('請填實際進帳金額');
        if (!accSel.value) return toast('請先到設定新增帳戶');
        const first = S.orders.find(o => o.id === ids[0]);
        const t = { id: uid(), type: 'income', amount: v, acc: accSel.value, to: null, cat, note: `${catName(cat)}撥款 ${ids.length} 張`, date: date.value || todayStr(), created: Date.now(), batch: null, rec: null, orders: ids };
        if (first && first.line && lineIdx.has(first.line)) t.line = first.line;
        S.txns.push(t);
        const prev = new Map();
        for (const o of S.orders) if (ids.includes(o.id) || lids.includes(o.id)) prev.set(o.id, JSON.stringify(o));
        for (const o of S.orders) { if (ids.includes(o.id)) { o.paidTxn = t.id; if (!o.gotAt) o.gotAt = t.date; o.status = 'got'; } if (lids.includes(o.id)) o.shipLostPaid = t.id; }
        S.settings.payAcc = Object.assign({}, S.settings.payAcc, { [cat]: accSel.value });
        save(); closeSheet(); render({ keep: true });
        toastAction(`已記收入 ${money(v)}（${ids.length} 張）`, '復原', () => {
          S.txns = S.txns.filter(x => x.id !== t.id);
          S.orders = S.orders.map(o => prev.has(o.id) ? JSON.parse(prev.get(o.id)) : o);
          save(); render({ keep: true }); toast('已復原');
        }, 10000);
      }, text: '記成收入' }),
      cands.length ? h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: () => {
        const list = cands.filter(o => picked.has(o.id)); if (!list.length) return toast('勾選這次撥款的訂單');
        closeSheet(); ordersTo(list, 'done', `${list.length} 張標成已撥款，沒有多記收入`, lostList.filter(o => lost.has(o.id)));
      }, text: '這筆收入之前記過了，只標成已撥款' }) : null);
    upd();
  };
  draw();
  openSheet('登記撥款', box, { tall: true });
}
function orderRefund(o) {
  const amt = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', placeholder: '退給買家多少', 'aria-label': '退款金額' });
  const accs = liveAccounts().filter(a => a.type !== 'venture' && a.type !== 'stock');
  const paid = orderPaidTxn(o);
  const accSel = h('select', { 'aria-label': '從哪個帳戶退' }, accs.map(a => h('option', { value: a.id, selected: paid && a.id === paid.acc ? true : null, text: `${ACC_EMOJI[a.type]} ${a.name}` })));
  const why = h('input', { placeholder: '例如 卡況不符，部分退款', 'aria-label': '原因' });
  openSheet('退款給買家', h('div', {},
    h('p', { class: 'note small', style: { marginTop: 0 }, text: `${orderTitle(o)}，原本 ${money(o.price)}。會記一筆工作室支出「退款給買家」，連在這張訂單上。` }),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '退款金額' }), amt), h('label', { class: 'field' }, h('span', { text: '從哪個帳戶退' }), accSel)),
    h('label', { class: 'field' }, h('span', { text: '原因' }), why),
    h('button', { class: 'btn primary block', onclick: () => {
      const v = r2(amt.value); if (!(v > 0)) return toast('請填退款金額');
      const t = { id: uid(), type: 'expense', amount: v, acc: accSel.value, to: null, cat: ensureCat('biz', 'expense', '退款給買家', '↩️'), note: [orderTitle(o), why.value.trim()].filter(Boolean).join('・'), date: todayStr(), created: Date.now(), batch: null, rec: null, order: o.id };
      if (o.line && lineIdx.has(o.line)) t.line = o.line;
      S.txns.push(t);
      const oo = S.orders.find(x => x.id === o.id) || o; oo.refunds = (oo.refunds || []).concat(t.id);
      if (!S.orders.includes(oo)) S.orders.push(oo);
      save(); closeSheet(); render({ keep: true });
      toastAction(`已記退款 ${money(v)}`, '復原', () => { S.txns = S.txns.filter(x => x.id !== t.id); oo.refunds = (oo.refunds || []).filter(x => x !== t.id); save(); render({ keep: true }); toast('已復原'); }, 10000);
    }, text: '記退款' })));
}
/* ===== 找漏記的發票：匯入財政部電子發票整合服務平台的消費明細，只比對、不自動記帳 ===== */
function einvDate(v) {
  v = String(v || '').trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/) || v.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = v.match(/^(\d{3})(\d{2})(\d{2})$/) || v.match(/^(\d{2,3})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);   // 民國年
  if (m) return `${+m[1] + 1911}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return null;
}
const einvNum = v => { const n = parseFloat(String(v || '').replace(/[,\s$元]/g, '')); return isFinite(n) ? n : NaN; };
function parseEinv(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const byNo = new Map(), out = [];
  const add = (no, date, store, amt, status, item) => {
    if (!date || !(amt > 0)) return;
    if (/作廢|註銷/.test(status || '')) return;
    const key = no || `${date}|${store}|${amt}`;
    let x = byNo.get(key);
    if (!x) { x = { no: no || '', date, store: (store || '').trim(), amt, items: [] }; byNo.set(key, x); out.push(x); }
    if (item && x.items.length < 8) x.items.push(item.trim());
  };
  const lines = text.split(/\r?\n/);
  if (lines.some(l => /^\s*"?M"?\s*\|/.test(l))) {   // 舊格式：M|載具名稱|載具號碼|發票日期|商店統編|商店店名|發票號碼|總金額|發票狀態，D|發票號碼|小計|品名
    for (const l of lines) {
      const f = l.split('|').map(x => x.replace(/^\s*"|"\s*$/g, '').trim());
      if (f[0] === 'M') add(f[6], einvDate(f[3]), f[5], einvNum(f[7]), f[8]);
    }
    for (const l of lines) {
      const f = l.split('|').map(x => x.replace(/^\s*"|"\s*$/g, '').trim());
      if (f[0] === 'D') { const x = byNo.get(f[1]); if (x && f[3] && x.items.length < 8) x.items.push(f[3]); }
    }
    return out;
  }
  const rows = parseCSV(text).filter(r => r.some(c => String(c).trim()));
  const hi = rows.findIndex(r => r.some(c => /日期/.test(c)) && r.some(c => /金額/.test(c)));
  if (hi < 0) return out;
  const H = rows[hi].map(c => String(c).trim()), col = (...res) => { for (const re of res) { const i = H.findIndex(c => re.test(c)); if (i >= 0) return i; } return -1; };
  const ci = { date: col(/發票日期/, /消費日期/, /日期/), no: col(/發票號碼/, /號碼/), store: col(/店名/, /商店名稱/, /賣方名稱/, /商店/, /賣方/), amt: col(/總金額/, /發票金額/, /金額/), status: col(/狀態/), item: col(/品名/, /品項/, /商品/) };
  for (const r of rows.slice(hi + 1)) {
    const g = i => i >= 0 ? String(r[i] || '').trim() : '';
    add(g(ci.no), einvDate(g(ci.date)), g(ci.store), einvNum(g(ci.amt)), g(ci.status), g(ci.item));
  }
  return out;
}
function einvMatch() {
  const E = S.einv; if (!E) return { got: [], miss: [], skip: [] };
  const skip = new Set(E.skip || []), used = new Set(), got = [], miss = [], skipped = [];
  const exp = S.txns.filter(t => t.type === 'expense' && t.amount > 0);
  const byInv = new Map(exp.filter(t => t.inv).map(t => [t.inv, t]));
  const list = E.list.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const left = [];
  for (const x of list) { const t = x.no && byInv.get(x.no); if (t) { used.add(t.id); got.push([x, t]); } else left.push(x); }
  for (const x of left) {
    const lo = addDays(x.date, -2), hi = addDays(x.date, 2);
    const t = exp.filter(t => !used.has(t.id) && Math.abs(t.amount - x.amt) < 0.5 && t.date >= lo && t.date <= hi)
      .sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(x.date)) - Math.abs(Date.parse(b.date) - Date.parse(x.date)))[0];
    if (t) { used.add(t.id); got.push([x, t]); }
    else if (skip.has(x.no || `${x.date}|${x.store}|${x.amt}`)) skipped.push(x);
    else miss.push(x);
  }
  return { got, miss, skip: skipped };
}
const einvKey = x => x.no || `${x.date}|${x.store}|${x.amt}`;
function viewEinv() {
  const wrap = h('div', { class: 'stack' });
  const file = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', hidden: true, onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let list; try { list = parseEinv(await readText(f)); } catch (err) { return toast('讀取失敗：' + err.message); }
    if (!list.length) return toast('這個檔案讀不到發票，格式可能不一樣');
    const prev = S.einv;
    S.einv = { at: Date.now(), name: f.name, list, skip: prev ? prev.skip || [] : [] };
    save(); render({ keep: true });
    const m = einvMatch();
    toastAction(`讀到 ${list.length} 張發票，${m.miss.length} 張還沒記`, '復原', () => { S.einv = prev; save(); render({ keep: true }); }, 10000);
  } });
  const pickBtn = h('button', { class: 'btn block primary', onclick: () => file.click(), text: S.einv ? '📂 換一份發票清單' : '📂 選發票清單檔案' });
  const how = h('details', { class: 'card', open: S.einv ? null : true },
    h('summary', { style: { fontWeight: 700, minHeight: '28px' }, text: '發票清單從哪裡來？' }),
    h('ol', { class: 'steps' },
      h('li', {}, '用手機條碼登入', h('a', { class: 'link', href: 'https://www.einvoice.nat.gov.tw/', target: '_blank', rel: 'noopener', text: '財政部電子發票網站' }), '。'),
      h('li', { text: '在「個人化服務設定」裡開啟「消費發票彙整通知」（要先驗證 Email）。' }),
      h('li', { text: '財政部寄信來時，把附件存到 iPhone 的「檔案」。' }),
      h('li', { text: '回到這裡按「選發票清單檔案」，選那個附件。' })));
  wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: '買東西存進手機條碼的發票，跟你記的帳比對一次，列出忘記記的。只會列出來，不會自己記帳，不用這個功能也沒關係。' })), file, pickBtn, how);
  if (!S.einv) return wrap;
  const E = S.einv, m = einvMatch();
  const d0 = E.list.reduce((a, x) => !a || x.date < a ? x.date : a, null), d1 = E.list.reduce((a, x) => !a || x.date > a ? x.date : a, null);
  wrap.append(h('div', { class: 'card' },
    h('div', { class: 'small muted', text: `${E.name || '消費明細'}，${d0 ? `${+d0.slice(5, 7)}/${+d0.slice(8)}` : ''}～${d1 ? `${+d1.slice(5, 7)}/${+d1.slice(8)}` : ''}` }),
    h('div', { text: `${E.list.length} 張發票：已記 ${m.got.length} 張，還沒記 ${m.miss.length} 張${m.skip.length ? `，不用記 ${m.skip.length} 張` : ''}` })));
  const row = (x, skipped) => h('div', { class: 'li' },
    h('span', { text: '🧾' }),
    h('div', { class: 'grow' },
      h('div', { class: 'ellip', text: `${+x.date.slice(5, 7)}/${+x.date.slice(8)} ${x.store || '（沒有店名）'}` }),
      x.items.length ? h('div', { class: 'small muted ellip', text: x.items.join('、') }) : null),
    h('div', { class: 'amt', text: money(x.amt) }),
    skipped ? h('button', { class: 'btn sm', onclick: () => { E.skip = E.skip.filter(k => k !== einvKey(x)); save(); render({ keep: true }); }, text: '還原' })
      : h('div', { style: { display: 'flex', gap: '6px' } },
        h('button', { class: 'btn sm primary', onclick: () => openEditor(null, { type: 'expense', scope: 'per', amount: x.amt, date: x.date, note: [x.store, x.items[0]].filter(Boolean).join(' '), inv: x.no || null }), text: '補記' }),
        h('button', { class: 'btn sm', onclick: () => { E.skip.push(einvKey(x)); save(); render({ keep: true }); toastAction('已移到「不用記」', '復原', () => { E.skip = E.skip.filter(k => k !== einvKey(x)); save(); render({ keep: true }); }); }, text: '不用記' })));
  if (m.miss.length) wrap.append(h('div', { class: 'li-label', text: '還沒記' }), h('div', { class: 'list' }, m.miss.slice().reverse().map(x => row(x, false))));
  else wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: '這份明細的發票都記過了。' })));
  if (m.skip.length) {
    wrap.append(h('button', { class: 'btn block', onclick: () => { U.einvSkip = !U.einvSkip; render({ keep: true }); }, text: U.einvSkip ? '收起不用記的' : `顯示不用記的 ${m.skip.length} 張` }));
    if (U.einvSkip) wrap.append(h('div', { class: 'list' }, m.skip.map(x => row(x, true))));
  }
  wrap.append(h('button', { class: 'btn block', onclick: () => { const prev = S.einv; S.einv = null; save(); render({ keep: true }); toastAction('已清掉這份明細', '復原', () => { S.einv = prev; save(); render({ keep: true }); }, 10000); }, text: '清掉這份明細' }));
  return wrap;
}
function viewTemplates() {
  const wrap = h('div', { class: 'stack' });
  wrap.append(h('p', { class: 'note', style: { margin: '0 4px' }, text: '記帳時最上面一排 ⚡，點一下就帶入類別、帳戶、備註和金額，再按儲存。記帳畫面按「＋ 存成常用」就能加；虛線的是你最近常記、還沒存的。' }));
  const addBtn = h('button', { class: 'btn block primary', onclick: () => openEditor(null), text: '＋ 新增常用記帳' });
  if (!S.templates.length) { wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: '還沒有常用記帳。填一次類別、帳戶和金額，再按上面的「＋ 存成常用」。' })), addBtn); return wrap; }
  wrap.append(addBtn);
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= S.templates.length) return; const a = S.templates; [a[i], a[j]] = [a[j], a[i]]; save(); render({ keep: true }); };
  wrap.append(h('div', { class: 'list' }, S.templates.map((tp, i) => {
    const c = catMap.get(tp.cat);
    return h('div', { class: 'li' },
      h('span', { text: tp.type === 'transfer' ? '🔁' : catGlyph(c) }),
      h('button', { class: 'grow', style: { textAlign: 'left', background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit' }, onclick: () => editTemplate(tp) },
        h('div', { class: 'ellip', text: tp.name }),
        h('div', { class: 'small muted ellip', text: `${tp.type === 'transfer' ? '轉帳' : (SCOPE[tp.scope || 'per'] + '・' + (c ? c.name : '類別已刪除'))}，${accName(tp.acc)}${tp.amount ? '，' + money(tp.amount) : '，金額自己輸入'}` })),
      h('button', { class: 'icon-btn', 'aria-label': '往上', disabled: i === 0 ? true : null, onclick: () => move(i, -1), text: '↑' }),
      h('button', { class: 'icon-btn', 'aria-label': '往下', disabled: i === S.templates.length - 1 ? true : null, onclick: () => move(i, 1), text: '↓' }));
  })));
  return wrap;
}
function editTemplate(tp) {
  const name = h('input', { value: tp.name, maxlength: '20' });
  const amt = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: tp.amount || '', placeholder: '空白＝每次自己輸入' });
  const note = h('input', { value: tp.note || '' });
  openSheet('常用記帳', h('div', {},
    h('label', { class: 'field' }, h('span', { text: '名字' }), name),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '金額' }), amt), h('label', { class: 'field' }, h('span', { text: '備註' }), note)),
    h('p', { class: 'note small', style: { marginTop: 0 }, text: '類別和帳戶要改的話：先用它記一筆、改好，再存成常用，然後刪掉這個。' }),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn primary', onclick: () => {
        tp.name = name.value.trim().slice(0, 20) || tp.name; tp.amount = +amt.value > 0 ? r2(amt.value) : 0; tp.note = note.value.trim();
        save(); closeSheet(); render({ keep: true }); toast('已更新');
      }, text: '儲存' }),
      h('button', { class: 'btn danger', onclick: () => {
        const i = S.templates.indexOf(tp); if (i < 0) return;
        S.templates.splice(i, 1); save(); closeSheet(); render({ keep: true });
        toastAction(`已刪除「${tp.name}」`, '復原', () => { S.templates.splice(Math.min(i, S.templates.length), 0, tp); save(); render({ keep: true }); toast('已復原'); }, 10000);
      }, text: '刪除' }))));
}
function editRecurring(r) {
  if (r.dca) {   // 定期定額的排程跟著股票設定走，在這裡改會被股票設定蓋掉
    const hd = S.holdings.find(x => x.id === r.dca);
    if (hd) { toast('定期定額要在股票設定裡改'); return editHolding(hd); }
  }
  const amt = h('input', { type: 'number', inputmode: 'decimal', value: r.amount });
  const next = h('input', { type: 'date', value: r.next || todayStr() });
  const freq = h('select', {}, ['weekly', 'monthly', 'yearly'].map(k => h('option', { value: k, selected: r.freq === k ? true : null, text: FREQ[k] })));
  const note = h('input', { value: r.note || '' });
  const active = h('input', { type: 'checkbox', checked: r.active });
  const remind = h('input', { type: 'checkbox', checked: !!r.remind });
  const endIn = h('input', { type: 'date', value: r.end || '' });
  openSheet('固定收支', h('div', {},
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '金額' }), amt), h('label', { class: 'field' }, h('span', { text: '頻率' }), freq)),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: r.remind ? '下次到期日' : '下次記入日期' }), next), h('label', { class: 'field' }, h('span', { text: '最後一次（選填）' }), endIn)),
    h('label', { class: 'field' }, h('span', { text: '備註' }), note),
    r.inst ? h('p', { class: 'note small', style: { marginTop: 0 }, text: `分期付款，總額 ${money(r.inst.total)}，共 ${r.inst.n} 期。提前還清就把「啟用」關掉，再記一筆剩下的金額。` }) : null,
    h('label', { class: 'li', style: { padding: '8px 0' } }, active, h('span', { class: 'grow', text: '啟用' })),
    r.dca || r.ven ? null : h('label', { class: 'li', style: { padding: '8px 0' } }, remind, h('span', { class: 'grow' }, h('div', { text: '只提醒，不自動記帳' }), h('div', { class: 'small muted', text: '到期前在記帳本上方提醒，點提醒就能記一筆' }))),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn primary', onclick: () => {
        if (!(+amt.value > 0)) return toast('金額要大於 0');
        Object.assign(r, { amount: r2(amt.value), next: next.value || todayStr(), freq: freq.value, note: note.value.trim(), active: active.checked, day: +(next.value || todayStr()).slice(8), end: endIn.value || null });
        if (!r.dca && !r.ven) { if (remind.checked) r.remind = true; else delete r.remind; }
        save(); closeSheet(); if (runRecurring()) {} render({ keep: true });
      }, text: '儲存' }),
      h('button', { class: 'btn danger', onclick: () => { if (!confirm('刪除這個固定收支？已經記入的記錄會保留。')) return; S.recurring = S.recurring.filter(x => x.id !== r.id); save(); closeSheet(); render({ keep: true }); }, text: '刪除' }))));
}

