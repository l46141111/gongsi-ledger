/* ----- accounts ----- */
function viewAccounts() {
  const bal = balances();
  const accs = S.accounts.slice().sort((a, b) => a.order - b.order);
  const wrap = h('div', { class: 'stack' });
  wrap.append(h('p', { class: 'note small', style: { margin: '0 2px' }, text: '按住右邊的 ☰ 上下拖曳排序，錢包和記帳時的帳戶清單都照這個順序。「不計資產」照樣記帳，但不算進淨資產；「未使用」的帳戶不會出現在錢包和記帳畫面，舊紀錄都保留。' }));
  wrap.append(h('section', { class: 'card', style: { padding: '2px 14px' } }, accs.map((a, i) => h('div', { class: 'acc-manage' + (a.archived ? ' off' : '') },
    h('div', { class: 'am-top' },
      h('span', { class: 'acc-ic' }, ACC_EMOJI[a.type] || '👛'),
      h('button', { class: 'grow', style: { textAlign: 'left', minWidth: 0 }, onclick: () => editAccount(a) },
        h('div', { class: 'ellip', text: a.name }),
        h('div', { class: 'small muted ellip', text: `${a.owner === 'biz' ? '工作室帳戶' : ACC_TYPES[a.type]}，餘額 ${money(bal.get(a.id) || 0)}` })),
      h('button', { class: 'icon-btn', 'aria-label': '編輯', onclick: () => editAccount(a), text: '✎' }),
      h('span', { class: 'drag-h', role: 'button', tabindex: 0, 'aria-label': `拖曳排序：${a.name}`, title: '按住拖曳排序', onkeydown: e => {
        const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!d) return; e.preventDefault(); moveItem(accs, i, i + d); save(); render({ keep: true });
      } }, '☰')),
    seg([['use', '使用'], ['ex', '不計資產'], ['off', '未使用']], a.archived ? 'off' : a.exclude ? 'ex' : 'use', v => { a.archived = v === 'off'; a.exclude = v !== 'use'; save(); render({ keep: true }); }, 'wide am-seg')))));
  dragSort(wrap.lastElementChild, '.acc-manage', (from, to) => { moveItem(accs, from, to); save(); render({ keep: true }); toast('已調整順序'); });
  wrap.append(h('button', { class: 'btn block primary', onclick: () => editAccount(null), text: '＋ 新增帳戶' }));
  wrap.append(h('button', { class: 'btn block', onclick: calibrateAll, text: '一次校正全部帳戶餘額' }));
  wrap.append(h('p', { class: 'note small', text: '把公司用的帳戶設成「工作室的」，錢包就會算出還要轉多少進公司帳。信用卡餘額是負數，代表還沒繳的卡費；繳卡費記成轉帳（銀行轉到信用卡）。應收款適合記客人還沒付的錢，應付款適合記別人先幫你墊的錢。' }));
  return wrap;
}
function moveItem(arr, from, to) {
  if (to < 0 || to >= arr.length || from === to) return;
  const [x] = arr.splice(from, 1); arr.splice(to, 0, x); arr.forEach((y, k) => { y.order = k; });
}
/* press-and-drag on a .drag-h handle to reorder rows; calls onDrop(from, to) */
function dragSort(list, rowSel, onDrop) {
  list.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.drag-h'); if (!handle) return;
    const row = handle.closest(rowSel); if (!row) return;
    e.preventDefault();
    const rows = [...list.querySelectorAll(rowSel)], from = rows.indexOf(row), y0 = e.clientY;
    let to = from;
    row.classList.add('dragging');
    try { handle.setPointerCapture(e.pointerId); } catch (_) { /* not supported */ }
    const mark = () => rows.forEach((r, i) => { r.classList.toggle('drop-before', i === to && to < from); r.classList.toggle('drop-after', i === to && to > from); });
    const move = ev => {
      row.style.transform = `translateY(${ev.clientY - y0}px)`;
      to = from;
      rows.forEach((r, i) => {
        if (r === row) return;
        const b = r.getBoundingClientRect(), mid = b.top + b.height / 2;
        if (i < from && ev.clientY < mid && i < to) to = i;
        if (i > from && ev.clientY > mid && i > to) to = i;
      });
      mark();
    };
    const up = () => {
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
      row.style.transform = ''; row.classList.remove('dragging'); rows.forEach(r => r.classList.remove('drop-before', 'drop-after'));
      if (to !== from) onDrop(from, to);
    };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
}
function swapOrder(arr, i, j) { if (j < 0 || j >= arr.length) return; arr.forEach((x, k) => x.order = k); const t = arr[i].order; arr[i].order = arr[j].order; arr[j].order = t; }
function editAccount(a) {
  const isNew = !a;
  const st = a ? Object.assign({}, a) : { id: uid(), name: '', type: 'bank', initial: 0, order: S.accounts.length, archived: false, closeDay: null, exclude: false, owner: 'per' };
  const bal = balances(); const cur = isNew ? 0 : (bal.get(a.id) || 0);
  const used = !isNew && S.txns.some(t => t.acc === a.id || t.to === a.id);
  const body = h('div');
  const name = h('input', { value: st.name, placeholder: '例如：元大銀行、國泰 CUBE 卡' });
  const type = h('select', {}, Object.entries(ACC_TYPES).map(([k, v]) => h('option', { value: k, selected: st.type === k ? true : null, text: `${ACC_EMOJI[k]} ${v}` })));
  let owner = st.owner || 'per';
  const ownerSeg = h('div', { class: 'ed-top' });
  const drawOwner = () => ownerSeg.replaceChildren(seg([['per', '個人的', 'per'], ['biz', '工作室的', 'biz']], owner, v => { owner = v; drawOwner(); }, 'wide scope'));
  drawOwner();
  // 餘額一律填「現在的實際數字」：信用卡填存款＋卡費未繳（都正數），其他帳戶有正負切換，不用打負號
  const balBox = h('div');
  let bi = null;
  const drawBal = () => { bi = balInput(Object.assign({}, a || {}, { type: type.value }), cur); balBox.replaceChildren(bi.wrap); };
  const close = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 31, value: st.closeDay || '', placeholder: '例如 25' });
  const excl = h('input', { type: 'checkbox', checked: st.exclude });
  const arch = h('input', { type: 'checkbox', checked: st.archived });
  const payIn = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 31, value: st.payDay || '', placeholder: '例如 15' });
  const closeField = h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '結帳日（每月幾號）' }), close), h('label', { class: 'field' }, h('span', { text: '繳款日（每月幾號）' }), payIn));
  const v0 = st.ven || {};
  const vNum = (val, ph) => h('input', { type: 'number', inputmode: 'decimal', value: val || '', placeholder: ph || '' });
  const vLoan = vNum(v0.loan, '會還回來的部分'), vEq = vNum(v0.equity, '入股、不會還的部分'), vRepay = vNum(v0.repay, '例如 10000'), vInt = vNum(v0.interest, '例如 1000');
  const vStart = h('input', { type: 'month', value: v0.start || '' }), vMonths = vNum(v0.months, '例如 6'), vDay = vNum(v0.day || 5, '5');
  const vPay = h('select', {}, S.accounts.filter(x => LIQUID.includes(x.type) && !x.archived).map(x => h('option', { value: x.id, selected: v0.payTo === x.id ? true : null, text: `${ACC_EMOJI[x.type]} ${x.name}` })));
  const ventureField = h('div', {},
    h('p', { class: 'note small', style: { margin: '0 0 8px' }, text: '投入的錢記成「轉帳：銀行 → 這個帳戶」，不算支出。下面填好之後，每月的還款（轉回你的帳戶，不算收入）和利息（算收入）會自動排進固定收支和現金預測。' }),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '借款（會還）' }), vLoan), h('label', { class: 'field' }, h('span', { text: '入股（股份）' }), vEq)),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '每月還款' }), vRepay), h('label', { class: 'field' }, h('span', { text: '每月利息' }), vInt)),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '從哪個月開始' }), vStart), h('label', { class: 'field' }, h('span', { text: '共幾個月' }), vMonths)),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '每月幾號' }), vDay), h('label', { class: 'field' }, h('span', { text: '還款和利息進到' }), vPay)));
  const creditNote = h('p', { class: 'note small', style: { margin: '0 0 8px' }, text: '信用卡和同一家銀行的存款記在同一個帳戶：卡費直接從存款扣掉，不用另外記；有錢轉進來就按「轉入」。' });
  let lastKind = null;
  const syncType = () => {
    const cr = type.value === 'credit';
    closeField.hidden = !cr; creditNote.hidden = !cr; ventureField.hidden = type.value !== 'venture';
    if (lastKind !== cr) { lastKind = cr; drawBal(); }
  };
  type.addEventListener('change', syncType); syncType();
  body.append(
    h('label', { class: 'field' }, h('span', { text: '名稱' }), name),
    h('label', { class: 'field' }, h('span', { text: '類型' }), type),
    h('div', { class: 'field' }, h('span', { text: '這個帳戶是誰的錢（工作室的帳戶會用來算「還要轉多少進公司帳」）' }), ownerSeg),
    creditNote,
    h('div', { class: 'field' }, h('span', { text: isNew ? '現在的餘額（看銀行 App、錢包）' : `現在實際的餘額（App 算出來是 ${money(cur)}；要改才填，空著不動）` }), balBox),
    closeField,
    ventureField,
    h('label', { class: 'li', style: { padding: '8px 0' } }, excl, h('span', { class: 'grow', text: '不計入淨資產' })),
    !isNew ? h('label', { class: 'li', style: { padding: '8px 0' } }, arch, h('span', { class: 'grow', text: '封存（不再顯示在記帳選單，舊記錄保留）' })) : null,
    h('div', { class: 'row-btns', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => {
        const nm = name.value.trim(); if (!nm) return toast('請輸入名稱');
        st.name = nm; st.type = type.value;
        const v = bi.value();
        if (v != null) { st.initial = r2((+st.initial || 0) + (v - cur)); if (bi.keep) bi.keep(st); }
        st.closeDay = type.value === 'credit' && close.value ? Math.max(1, Math.min(31, +close.value)) : null;
        st.payDay = type.value === 'credit' && payIn.value ? Math.max(1, Math.min(31, +payIn.value)) : null;
        st.exclude = excl.checked || (type.value === 'venture' && (isNew || a.type !== 'venture')); st.archived = arch.checked; st.owner = owner;
        if (type.value === 'venture') st.ven = { loan: r2(vLoan.value), equity: r2(vEq.value), repay: r2(vRepay.value), interest: r2(vInt.value), start: vStart.value, months: Math.max(0, Math.round(+vMonths.value || 0)), day: Math.max(1, Math.min(28, Math.round(+vDay.value || 5))), payTo: vPay.value };
        else delete st.ven;
        if (isNew) S.accounts.push(st); else { Object.assign(a, st); if (!st.ven) delete a.ven; }
        reindex(); autoSettleZero();
        const target = isNew ? st : a;
        if (target.type === 'venture') { applyVenture(target); runRecurring(); } else S.recurring = S.recurring.filter(r => r.ven !== target.id);
        save(); closeSheet(); render({ keep: true }); toast('已儲存');
      }, text: '儲存' }),
      !isNew ? h('button', { class: 'btn danger', onclick: () => {
        if (used) return toast('這個帳戶有記錄，不能刪除，可以改成封存');
        if (S.recurring.some(r => r.acc === a.id || r.to === a.id || r.ven === a.id) || S.holdings.some(x => x.pay === a.id) || S.annual.some(x => x.acc === a.id)) return toast('固定收支、定期定額或年度支出還在用這個帳戶，先改掉或改成封存');
        if (!confirm(`刪除帳戶「${a.name}」？`)) return;
        S.accounts = S.accounts.filter(x => x.id !== a.id); save(); closeSheet(); render({ keep: true });
      }, text: '刪除' }) : null));
  openSheet(isNew ? '新增帳戶' : '編輯帳戶', body);
}

/* 點帳戶：直接改成現在的實際餘額。信用卡填「欠多少」（正數），iPhone 的數字鍵盤沒有負號 */
function balInput(a, cur) {
  if (a.type === 'credit') {
    const co = a.id ? cardOwed(a) : null;
    const dep = h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', placeholder: co ? `現在算出 ${r2(cur + co.owed)}` : '存款，沒有就空著' });
    const owe = h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', placeholder: co ? `現在算出 ${r2(co.owed)}` : '信用卡還沒繳的' });
    const wrap = h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '帳戶存款' }), dep), h('label', { class: 'field' }, h('span', { text: '卡費未繳（含未出帳）' }), owe));
    const empty = () => dep.value === '' && owe.value === '';
    return { wrap, inp: owe, value: () => empty() ? null : Math.abs(+dep.value || 0) - Math.abs(+owe.value || 0),
      keep: acc => { if (!empty()) acc.owe = { amt: r2(Math.abs(+owe.value || 0)), date: todayStr(), ts: Date.now() }; } };
  }
  const credit = false;
  let neg = !credit && cur < 0;
  const inp = h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', placeholder: credit ? `現在欠 ${r2(Math.max(0, -cur))}` : `現在算出 ${r2(Math.abs(cur))}` });
  const sign = credit ? null : h('button', { type: 'button', class: 'btn sm sign-btn', 'aria-label': '切換正負', onclick: () => { neg = !neg; sign.textContent = neg ? '負數 −' : '正數 ＋'; } , text: neg ? '負數 −' : '正數 ＋' });
  const wrap = h('div', { class: 'bal-in' }, inp, sign);
  return { wrap, inp, value: () => inp.value === '' ? null : (credit ? -Math.abs(+inp.value) : (neg ? -Math.abs(+inp.value) : Math.abs(+inp.value))) };
}
function accountSheet(a) {
  const bal = balances(), cur = bal.get(a.id) || 0, credit = a.type === 'credit';
  const bi = balInput(a, cur);
  const cyc = creditCycle(a), co = cardOwed(a);
  const apply = () => {
    const v = bi.value(); if (v == null) return toast(credit ? '請填存款或卡費' : '請填現在的餘額');
    a.initial = r2((+a.initial || 0) + (v - cur)); if (bi.keep) bi.keep(a); save(); closeSheet(); render({ keep: true }); toast('已校正');
  };
  bi.inp.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
  openSheet(a.name, h('div', {},
    h('div', { style: { textAlign: 'center', padding: '4px 0 10px' } },
      h('div', { class: 'muted small', text: 'App 算出來的餘額' + (credit ? '（存款減掉卡費）' : '') }),
      h('div', { class: 'big ' + (cur < 0 ? 'neg' : ''), text: money(cur) }),
      co ? h('div', { class: 'small muted', text: `存款 ${money(cur + co.owed)}，卡費未繳 ${money(co.owed)}` }) : null,
      co ? h('div', { class: 'small muted', text: `${md(co.since)} 填的卡費＋之後記的刷卡` + (cyc ? `，${md(cyc.end)} 結帳` : '') + (co.nextPay && a.closeDay ? `，${md(co.nextPay)} 扣款` : '') }) : null),
    credit ? h('p', { class: 'note small', style: { margin: '0 0 6px' }, text: '看銀行 App 填這個帳戶的存款和信用卡還沒繳的金額（都填正數），App 會用存款減掉卡費。只有信用卡、沒有存款的話，存款空著。' })
      : h('label', { class: 'field' }, h('span', { text: '現在實際的餘額（看銀行 App 或錢包）' })),
    bi.wrap,
    h('button', { class: 'btn primary block', onclick: apply, text: '校正成這個數字' }),
    h('div', { class: 'row-btns', style: { marginTop: '10px' } },
      h('button', { class: 'btn', onclick: () => { closeSheet(); goList({ acc: a.id }); }, text: '看明細' }),
      credit ? h('button', { class: 'btn', onclick: () => { closeSheet(); openEditor(null, { type: 'transfer', to: a.id }); }, text: '轉入' }) : null,
      h('button', { class: 'btn', onclick: () => { closeSheet(); editAccount(a); }, text: '編輯帳戶' }))));
}
function calibrateAll() {
  const bal = balances();
  const rows = liveAccounts().filter(a => a.type !== 'venture').map(a => [a, balInput(a, bal.get(a.id) || 0)]);
  openSheet('校正帳戶餘額', h('div', {},
    h('p', { class: 'note small', style: { marginTop: 0 }, text: '填銀行 App、錢包裡現在的數字，App 會回推起始餘額。空著的不改。信用卡帳戶填存款和還沒繳的卡費（都填正數）。' }),
    rows.map(([a, bi]) => h('div', { class: 'field' }, h('span', { text: `${ACC_EMOJI[a.type]} ${a.name}（App 算出 ${money(bal.get(a.id) || 0)}）` }), bi.wrap)),
    h('button', { class: 'btn primary block', onclick: () => {
      const b2 = balances(); let n = 0;
      for (const [a, bi] of rows) { const v = bi.value(); if (v != null) { a.initial = r2((+a.initial || 0) + (v - (b2.get(a.id) || 0))); if (bi.keep) bi.keep(a); n++; } }
      save(); closeSheet(); render({ keep: true }); toast(n ? `已校正 ${n} 個帳戶` : '沒有填任何帳戶');
    }, text: '套用' })));
}
/* ---- 投資項目: money lent or invested in someone's business ---- */
function applyVenture(a) {
  S.recurring = S.recurring.filter(r => r.ven !== a.id);
  const v = a.ven;
  if (!v || !v.start || !(v.months > 0) || !v.payTo) return;
  const [y, m] = v.start.split('-').map(Number), day = v.day || 5;
  const first = clampDate(y, m, day), last = clampDate(y, m + v.months - 1, day), td = todayStr();
  let next = first; while (next < td && next <= last) next = nextDate(next, 'monthly', day);
  if (next > last) return;
  if (v.repay > 0) S.recurring.push({ id: uid(), ven: a.id, type: 'transfer', amount: v.repay, acc: a.id, to: v.payTo, cat: null, note: `${a.name} 還款`, freq: 'monthly', day, next, end: last, active: true });
  if (v.interest > 0) S.recurring.push({ id: uid(), ven: a.id, type: 'income', amount: v.interest, acc: v.payTo, to: null, cat: ensureCat('per', 'income', '利息收入', '💹'), note: `${a.name} 利息`, freq: 'monthly', day, next, end: last, active: true });
}
function ventureStats(a) {
  const r = { invested: +a.initial || 0, back: 0, interest: 0, divi: 0, fund: 0 };
  for (const t of S.txns) {
    if (t.type === 'transfer') { if (t.to === a.id) r.invested += t.amount; if (t.acc === a.id) r.back += t.amount; }
    else if (t.type === 'income' && (t.ven === a.id || (!t.ven && (t.note || '').includes(a.name)))) {
      const c = catMap.get(t.cat), n = c ? c.name : '';
      if (n === '投資分紅') r.divi += t.amount; else if (n === '利息收入') r.interest += t.amount; else r.fund += t.amount;
    }
  }
  const v = a.ven || {};
  r.loan = +v.loan || 0; r.equity = +v.equity || 0; r.loanLeft = Math.max(0, r.loan - r.back);
  const upcoming = S.recurring.filter(x => x.ven === a.id && x.active && x.next).sort((p, q) => p.next.localeCompare(q.next));
  if (upcoming.length) { r.nextDate = upcoming[0].next; r.nextAmt = upcoming.filter(x => x.next === r.nextDate).reduce((sm, x) => sm + x.amount, 0); r.nextParts = upcoming.filter(x => x.next === r.nextDate).map(x => (x.type === 'transfer' ? '還款 ' : '利息 ') + money(x.amount)).join('＋'); }
  return r;
}
function venturesCard() {
  const vs = liveAccounts().filter(a => a.type === 'venture');
  if (!vs.length) return null;
  const card = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '投資項目' })));
  for (const a of vs) {
    const st = ventureStats(a);
    card.append(h('div', { style: { marginTop: '10px' } },
      h('div', { class: 'card-head' }, h('span', { style: { fontWeight: 650 }, text: `🤝 ${a.name}` }), h('button', { class: 'link', onclick: () => editAccount(a), text: '設定' })),
      h('div', { class: 'kpis' }, kpi('投入', money(st.invested)), kpi('借款還剩', money(st.loanLeft)), kpi('入股', money(st.equity))),
      st.loan > 0 ? progress('借款已還', st.back, st.loan, 'biz') : null,
      h('div', { class: 'small', style: { marginTop: '8px', display: 'flex', gap: '14px', flexWrap: 'wrap' } },
        h('span', { class: 'muted' }, '已收利息 ', h('b', { class: st.interest ? 'inc' : '', text: money(st.interest) })),
        h('span', { class: 'muted' }, '已收分紅 ', h('b', { class: st.divi ? 'inc' : '', text: money(st.divi) })),
        st.fund ? h('span', { class: 'muted' }, '額外資金 ', h('b', { text: money(st.fund) })) : null),
      h('div', { class: 'small muted', style: { marginTop: '4px' }, text: '這包錢另計：資金、還款、利息都不算進收支、圖表和淨資產。' }),
      st.nextDate ? h('div', { class: 'small muted', style: { marginTop: '4px' }, text: `下次 ${st.nextDate.slice(0, 4)}/${+st.nextDate.slice(5, 7)}/${+st.nextDate.slice(8)}：${st.nextParts}` }) : null,
      h('div', { class: 'row-btns', style: { marginTop: '8px' } },
        h('button', { class: 'btn sm', onclick: () => openEditor(null, { type: 'income', scope: 'per', acc: (a.ven || {}).payTo, note: a.name, ven: a.id, cat: ensureCat('per', 'income', '投資分紅', '🪙') }), text: '記一筆分紅' }),
        h('button', { class: 'btn sm', onclick: () => goList({ acc: a.id }), text: '看往來' }))));
  }
  return card;
}

