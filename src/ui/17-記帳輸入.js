/* ============ EDITOR ============ */
function evalExpr(s) {
  const toks = String(s).match(/\d+\.?\d*|\.\d+|[+\-×÷]/g) || [];
  const nums = [], ops = []; let expectNum = true;
  for (const t of toks) {
    if (/^[+\-×÷]$/.test(t)) { if (expectNum) continue; ops.push(t); expectNum = true; }
    else { nums.push(parseFloat(t)); expectNum = false; }
  }
  if (!nums.length) return 0;
  ops.length = Math.min(ops.length, nums.length - 1);
  const n2 = [nums[0]], o2 = [];
  ops.forEach((op, i) => { const b = nums[i + 1]; if (op === '×') n2[n2.length - 1] *= b; else if (op === '÷') n2[n2.length - 1] = b ? n2[n2.length - 1] / b : n2[n2.length - 1]; else { o2.push(op); n2.push(b); } });
  let r = n2[0]; o2.forEach((op, i) => { r = op === '+' ? r + n2[i + 1] : r - n2[i + 1]; });
  return r2(r);
}
function openEditor(t0, preset = {}) {
  const isNew = !t0;
  const copy = preset.copyFrom || null;
  const src = t0 || copy;
  const st = src ? { type: src.type, acc: src.acc, to: src.to, cat: src.cat, note: src.note || '', date: t0 ? t0.date : todayStr() }
    : { type: preset.type || 'expense', acc: preset.acc || null, to: preset.to || null, cat: preset.cat || null, note: preset.note || '', date: preset.date || U.f.day || todayStr() };
  st.scope = src && src.type !== 'transfer' ? scopeOf(src) : (preset.scope || (U.tab === 'home' && U.f.scope === 'biz' ? 'biz' : 'per'));
  st.rep = preset.fixed ? 'monthly' : 'none'; st.inst = 0; st.remind = false;   // fixed：從「固定收支」頁新增
  st.ven = src ? (src.ven || null) : (preset.ven || null);
  st.noSettle = !!(src ? src.noSettle : preset.noSettle);
  st.remindOf = t0 ? (t0.remindOf || null) : (preset.remindOf || null);
  st.inv = t0 ? (t0.inv || null) : (preset.inv || null);
  st.line = src && src.type !== 'transfer' && scopeOf(src) === 'biz' ? lineOf(src) : (preset.line || (lineIdx.has(S.settings.lastLine) ? S.settings.lastLine : (S.lines[0] || {}).id));
  let photos = t0 && t0.photos ? t0.photos.slice() : [];
  const added = [], removed = [];
  let committed = false;
  const freqCache = new Map();
  const freqCats = (scope, kind) => {
    const key = scope + kind;
    if (!freqCache.has(key)) {
      const since = ds(new Date(Date.now() - 180 * 864e5)), cnt = new Map();
      for (const t of S.txns) if (t.type === kind && t.date >= since) { const c = catMap.get(t.cat); if (c && c.scope === scope && !c.archived) cnt.set(c.id, (cnt.get(c.id) || 0) + 1); }
      freqCache.set(key, [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => catMap.get(id)));
    }
    return freqCache.get(key);
  };
  const refund = !!(src && src.amount < 0);
  let expr = src ? String(Math.abs(src.amount)) : (preset.amount ? String(r2(preset.amount)) : '');
  const lastKey = () => st.type === 'transfer' ? 'transfer' : st.scope + '-' + st.type;
  function fixDefaults() {
    const accs = liveAccounts();
    if (!st.acc || !accMap.has(st.acc)) {
      const remembered = S.settings.last[lastKey()];
      st.acc = remembered && accMap.has(remembered) && remembered !== st.to ? remembered : ((accs.find(a => a.id !== st.to) || accs[0] || {}).id || null);
    }
    if (st.type === 'transfer') { if (!st.to || st.to === st.acc) { const o = accs.find(a => a.id !== st.acc); st.to = o ? o.id : null; } }
    else { const c = catMap.get(st.cat); if (!c || c.scope !== st.scope || c.kind !== st.type) st.cat = null; }
  }
  fixDefaults();
  const root = h('div', { class: 'editor' });
  // 定期定額的扣款：可依證券 App 的成交回報改成實際買到的股數
  const hold = t0 && t0.hold ? S.holdings.find(x => x.id === t0.hold) : null;
  let dcaManual = null;
  const dcaBox = hold && dcaWhole(hold) ? (() => {
    const e = t0.dcaEst || {}, planned = dcaPlanned(t0);
    const ref = dcaDayPrice(hold, t0.date), day = e.day || (ref && ref.day) || null;
    const oc = day ? ((S.quotes.HIST || {})[hold.sym] || {})[day] : null;
    const sh = h('input', { type: 'number', inputmode: 'numeric', min: '0', step: '1', value: e.shares || '', placeholder: '例如 16', 'aria-label': '成交股數' });
    const px = h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: e.px || (ref ? ref.px : '') || '', placeholder: '例如 94.1', 'aria-label': '成交價' });
    const fee = h('input', { type: 'number', inputmode: 'numeric', min: '0', step: '1', value: e.fee != null ? e.fee : dcaFee(hold), 'aria-label': '手續費' });
    const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
    const status = e.shares ? (e.est ? `${e.refDay ? `用 ${md(e.refDay)} 收盤 ${pxTxt(e.ref)} 算出買 ${e.shares} 股，` : ''}成交價用 ${md(e.day)} ${PX_NAME[e.src] || '股價'} ${pxTxt(e.px)} 估。跟元大的扣款結果通知不同就改下面。` : '已照扣款結果通知修正。')
      : '還沒抓到當天股價，先記扣款金額；股價出來後會自動估算。';
    const msg = h('div', { class: 'small', style: { marginTop: '6px' } });
    const recalc = () => {
      const n = Math.floor(+sh.value), p = +px.value, f = Math.max(0, +fee.value || 0);
      if (!(n >= 1 && p > 0)) { msg.textContent = ''; dcaManual = null; return; }
      const amt = Math.floor(n * p + 1e-6) + f;
      dcaManual = { shares: n, px: p, fee: f }; expr = String(amt); updateAmount();
      msg.textContent = `${n} 股 × ${pxTxt(p)}${f ? ` + 手續費 ${f}` : ''} = ${money(amt)}` + (planned && planned > amt ? `，退回 ${money(planned - amt)}` : '');
    };
    [sh, px, fee].forEach(x => x.addEventListener('input', recalc));
    return h('div', { class: 'dca-box' },
      h('div', { class: 'lbl', style: { marginTop: 0 }, text: `${hold.sym} 定期定額買到幾股（看扣款結果通知）` }),
      h('p', { class: 'note small', style: { margin: '0 0 8px' }, text: status + (oc ? ` 當天${oc[2] > 0 ? `均價 ${pxTxt(oc[2])}、` : ''}開盤 ${pxTxt(oc[0])}、收盤 ${pxTxt(oc[1])}。` : '') }),
      h('div', { class: 'fgrid3' },
        h('label', { class: 'field' }, h('span', { text: '股數' }), sh),
        h('label', { class: 'field' }, h('span', { text: '成交價' }), px),
        h('label', { class: 'field' }, h('span', { text: '手續費' }), fee)),
      msg);
  })() : null;
  const usBox = hold && dcaUS(hold) ? (() => {
    const e = t0.dcaEst || {}, planned = dcaPlanned(t0), got = dcaUSPrice(hold, t0);
    const num = (v, ph, lbl) => h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: v != null && v !== '' ? v : '', placeholder: ph, 'aria-label': lbl });
    const sh = num(e.shares, '例如 0.0783', '成交股數');
    const px = num(e.px || (got ? Math.round(got.px * 100) / 100 : ''), '例如 612.35', '成交價（美元）');
    const fee = num(e.fee != null ? e.fee : dcaUSFee(hold), '0', '手續費（美元）');
    const fx = num(e.fx || t0.fx || (got ? got.fx : '') || fxNow() || '', '例如 32.1', '匯率');
    const ntd = num(e.est === false && e.ntd ? e.ntd : '', '例如 2883', '實際扣款（台幣）');
    const status = e.shares ? (e.est ? `用 ${e.src === 'quote' ? '這幾天的股價' : '自動記帳當時的股價'} US$${pxTxt(e.px)}、匯率 ${e.fx} 估算${e.trade ? `：成交 US$${pxTxt(e.trade)}、${shTxt(e.shares)} 股` : ''}。跟成交通知不同就照通知填下面；填了實際扣款的台幣，匯率會自己算。` : '已照成交通知修正。')
      : '還沒抓到股價和匯率，先記扣款金額；抓到後會自動估算。';
    const msg = h('div', { class: 'small', style: { marginTop: '6px' } });
    const recalc = () => {
      const n = +sh.value, p = +px.value, f = Math.max(0, +fee.value || 0), nt = Math.round(+ntd.value || 0);
      if (!(n > 0 && p > 0)) { msg.textContent = ''; dcaManual = null; return; }
      const usd = Math.round((n * p + f) * 100) / 100;
      if (nt > 0 && usd > 0) fx.value = String(Math.round(nt / usd * 10000) / 10000);
      const x = +fx.value; if (!(x > 0)) { msg.textContent = '還要填匯率或實際扣款'; dcaManual = null; return; }
      const amt = nt > 0 ? nt : Math.round(usd * x);
      dcaManual = { us: true, shares: n, px: p, fee: f, fx: x, usd, amount: amt, ntd: nt > 0 ? nt : null }; expr = String(amt); updateAmount();
      msg.textContent = `${shTxt(n)} 股 × US$${pxTxt(p)}${f ? ` + 手續費 US$${f}` : ''} = US$${pxTxt(usd)}，${nt > 0 ? `實扣 ${money(amt)}（匯率 ${x}）` : `約 ${money(amt)}`}` + (planned && planned > amt ? `，退回 ${money(planned - amt)}` : '');
    };
    [sh, px, fee, fx, ntd].forEach(x => x.addEventListener('input', recalc));
    return h('div', { class: 'dca-box' },
      h('div', { class: 'lbl', style: { marginTop: 0 }, text: `${hold.sym} 定期定額買到幾股（看扣款結果通知）` }),
      h('p', { class: 'note small', style: { margin: '0 0 8px' }, text: status }),
      h('div', { class: 'fgrid' },
        h('label', { class: 'field' }, h('span', { text: '股數' }), sh),
        h('label', { class: 'field' }, h('span', { text: '成交價（美元）' }), px)),
      h('div', { class: 'fgrid' },
        h('label', { class: 'field' }, h('span', { text: '手續費（美元）' }), fee),
        h('label', { class: 'field' }, h('span', { text: '實際扣款（台幣）' }), ntd)),
      h('div', { class: 'fgrid' },
        h('label', { class: 'field' }, h('span', { text: '匯率' }), fx), h('span')),
      msg);
  })() : null;
  const amountVal = h('div', { class: 'val' }), amountExpr = h('div', { class: 'expr' });
  const instMsg = h('p', { class: 'note small', style: { margin: '-4px 0 8px' } });
  const drawInst = () => {
    const n = st.inst, v = evalExpr(expr), pl = n > 1 && v > 0 ? instPlan(v, n) : null;
    instMsg.hidden = !(n > 1);
    if (!(n > 1)) return;
    if (!pl) { instMsg.textContent = v > 0 ? `金額太小，分不成 ${n} 期` : `輸入總金額，會分成 ${n} 期`; return; }
    let d = st.date; const day = +st.date.slice(8); for (let i = 1; i < n; i++) d = nextDate(d, 'monthly', day);
    instMsg.textContent = `每期 ${money(pl.per)}${pl.first !== pl.per ? `，第一期 ${money(pl.first)}（含零頭）` : ''}，${+st.date.slice(5, 7)}/${day} 記第一期，之後每月 ${day} 日自動記一期，${d.slice(0, 4)}/${+d.slice(5, 7)} 記完。`;
  };
  const updateAmount = () => {
    drawInst();
    const v = evalExpr(expr);
    amountVal.textContent = '$' + v.toLocaleString('zh-TW', { maximumFractionDigits: 2 });
    amountExpr.textContent = /[+\-×÷]/.test(expr) ? expr : '';
    amountVal.style.color = st.type === 'income' ? 'var(--gain)' : st.type === 'expense' ? 'var(--loss)' : '';
    saveKey.className = 'save' + (isNew && !preset.fixed ? ' narrow' : '') + (st.type === 'transfer' ? '' : ' ' + st.scope);
  };
  const scroll = h('div', { class: 'ed-scroll' });
  const saveKey = h('button', { class: 'save', onclick: () => commit(false), text: isNew ? '儲存' : '儲存變更' });
  const photoInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async e => {
    const files = [...e.target.files].slice(0, 9 - photos.length); e.target.value = '';
    for (const f of files) {
      try { const blob = await compressImage(f); const id = uid(); await idbSet('img:' + id, blob); photos.push(id); added.push(id); }
      catch (err) { toast('照片讀取失敗'); console.error(err); }
    }
    draw();
  } });
  function photoStrip() {
    const strip = h('div', { class: 'photos' });
    photos.forEach(id => {
      const im = h('img', { alt: '憑證', onclick: () => viewPhoto(id) });
      photoURL(id).then(u => { if (u) im.src = u; });
      strip.append(h('div', { class: 'ph' }, im, h('button', { class: 'ph-x', 'aria-label': '移除照片', onclick: () => { photos = photos.filter(x => x !== id); removed.push(id); draw(); }, text: '✕' })));
    });
    if (photos.length < 9) strip.append(h('button', { class: 'ph add', onclick: () => photoInput.click() }, h('span', { text: '📎' }), h('span', { class: 'small', text: photos.length ? '再加' : '憑證' })));
    return strip;
  }
  const relDay = d => { const td = todayStr(); if (d === td) return '今天'; if (d === addDays(td, -1)) return '昨天'; return `${+d.slice(5, 7)}/${+d.slice(8)}（${'日一二三四五六'[new Date(d + 'T00:00:00').getDay()]}）`; };
  const accBtn = h('button', { class: 'kp-acc', type: 'button', 'aria-label': '選擇帳戶', onclick: () => openAccPick('acc') });
  const dateLbl = h('span');
  const dateIn = h('input', { type: 'date', value: st.date, 'aria-label': '日期', onchange: e => { st.date = e.target.value || todayStr(); drawMeta(); } });
  const dateBtn = h('label', { class: 'kp-date' }, h('span', { 'aria-hidden': 'true', text: '📅' }), dateLbl, dateIn);
  const sugg = h('div', { class: 'kp-sugg', hidden: true, role: 'listbox', 'aria-label': '之前記過的備註' });
  let noteFocus = false;
  const noteList = () => {
    const q = (st.note || '').trim().toLowerCase(), m = new Map();
    for (const t of S.txns) {
      if (t.type !== st.type || !t.note) continue;
      const n = t.note.trim(); if (!n || n.length > 30) continue;
      const e = m.get(n) || { n, cnt: 0, last: '', same: 0, cats: new Map() };
      e.cnt++; if (t.date > e.last) e.last = t.date; if (t.cat === st.cat) e.same++;
      if (t.cat) e.cats.set(t.cat, (e.cats.get(t.cat) || 0) + 1);
      m.set(n, e);
    }
    return [...m.values()].filter(e => (!q || e.n.toLowerCase().includes(q)) && e.n.toLowerCase() !== q)
      .sort((a, b) => (b.same > 0) - (a.same > 0) || (q ? (b.n.toLowerCase().startsWith(q)) - (a.n.toLowerCase().startsWith(q)) : 0) || b.last.localeCompare(a.last) || b.cnt - a.cnt)
      .slice(0, 12);
  };
  const drawSugg = () => {
    const list = noteFocus ? noteList() : [];
    sugg.hidden = !list.length;
    sugg.replaceChildren(...list.map(e => h('button', { class: 'chip', type: 'button', role: 'option', onpointerdown: ev => ev.preventDefault(), onclick: () => {
      st.note = e.n; noteIn.value = e.n;
      if (!st.cat && st.type !== 'transfer') {   // 沒選類別時，帶入這個備註最常用的類別
        const top = [...e.cats].map(([id, k]) => [catMap.get(id), k]).filter(([c]) => c && c.scope === st.scope && c.kind === st.type && !c.archived).sort((a, b) => b[1] - a[1])[0];
        if (top) { st.cat = top[0].id; draw(); }
      }
      noteIn.blur();
    } }, e.n)));
  };
  const noteIn = h('input', { type: 'text', value: st.note || '', placeholder: '寫點備註…', 'aria-label': '備註', autocomplete: 'off',
    oninput: e => { st.note = e.target.value; drawSugg(); },
    onfocus: () => { noteFocus = true; drawSugg(); },
    onblur: () => { noteFocus = false; setTimeout(drawSugg, 120); } });
  const kpNote = h('div', { class: 'kp-note' }, noteIn, h('div', { class: 'kp-amt' }, amountExpr, amountVal));
  function drawMeta() {
    const a = accMap.get(st.acc);
    accBtn.replaceChildren(h('span', { text: a ? ACC_EMOJI[a.type] : '👛' }), h('span', { class: 'ellip', text: a ? a.name : '選帳戶' }), h('span', { class: 'caret', text: '▾' }));
    accBtn.hidden = st.type === 'transfer';
    dateBtn.classList.toggle('wide', st.type === 'transfer');
    dateLbl.textContent = relDay(st.date);
    if (dateIn.value !== st.date) dateIn.value = st.date;
  }
  function openAccPick(which) {
    const old = root.querySelector('.acc-pick'); if (old) old.remove();
    const bal = balances(), cur = which === 'to' ? st.to : st.acc;
    const all = liveAccounts();
    const list = st.type === 'transfer' ? all : all.slice().sort((x, y) => (y.owner === st.scope) - (x.owner === st.scope));
    const pick = h('div', { class: 'acc-pick', role: 'dialog', 'aria-label': '帳戶選擇' });
    const close = () => pick.remove();
    pick.append(h('div', { class: 'acc-pick-head' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '關閉', onclick: close, text: '✕' }),
      h('b', { text: which === 'to' ? '轉入哪個帳戶' : st.type === 'transfer' ? '從哪個帳戶轉出' : st.type === 'income' ? '進到哪個帳戶' : '從哪個帳戶付' }),
      h('span', { style: { width: '36px' } })),
      h('div', { class: 'acc-pick-list' }, list.map(a => {
        const b = bal.get(a.id) || 0, on = a.id === cur;
        return h('button', { class: 'acc-row' + (on ? ' on' : ''), type: 'button', disabled: which === 'to' && a.id === st.acc ? true : null, onclick: () => {
          if (which === 'to') st.to = a.id; else { st.acc = a.id; if (st.to === a.id) st.to = null; fixDefaults(); }
          close(); draw();
        } },
          h('span', { class: 'acc-ic' + (a.owner === 'biz' ? ' biz' : '') }, ACC_EMOJI[a.type] || '👛', a.owner === 'biz' ? h('span', { class: 'own' }) : null),
          h('span', { class: 'grow' }, h('div', { class: 'ellip', text: a.name }), a.owner === 'biz' ? h('div', { class: 'small muted', text: '工作室帳戶' }) : null),
          h('span', { class: 'acc-bal ' + (b < 0 ? 'neg' : ''), text: money(b) }),
          h('span', { class: 'chk-mark', 'aria-hidden': 'true', text: on ? '✓' : '' }));
      })));
    root.append(pick);
  }
  const tplKey = x => [x.type, x.cat || '', x.acc || '', x.to || '', (x.note || '').trim(), r2(Math.abs(x.amount || 0)), x.line || ''].join('|');
  const autoTpls = () => {   // 最近四個月記過 3 次以上、一模一樣的那幾筆
    const since = addDays(todayStr(), -120), m = new Map(), pinned = new Set(S.templates.map(tplKey));
    for (const t of S.txns) {
      if (t.date < since || t.hold || t.inst || t.rec || t.amount < 0 || t.remindOf) continue;
      const k = tplKey(t); if (pinned.has(k)) continue;
      const e = m.get(k) || { t, n: 0 }; e.n++; if (t.date > e.t.date) e.t = t; m.set(k, e);
    }
    return [...m.values()].filter(e => e.n >= 3).sort((a, b) => b.n - a.n).slice(0, 4)
      .map(({ t }) => ({ type: t.type, scope: t.type === 'transfer' ? null : scopeOf(t), acc: t.acc, to: t.to, cat: t.cat, line: t.line || null, ven: t.ven || null, note: t.note || '', amount: t.amount, auto: true }));
  };
  const tplLabel = tp => tp.name || tp.note || (tp.type === 'transfer' ? `${accName(tp.acc)}→${accName(tp.to)}` : catName(tp.cat));
  const applyTpl = tp => {
    st.type = tp.type;
    if (tp.type !== 'transfer') st.scope = tp.scope || (catMap.get(tp.cat) || {}).scope || 'per';
    const live = id => id && accMap.has(id) && !accMap.get(id).archived ? id : null;
    st.acc = live(tp.acc); st.to = tp.type === 'transfer' ? live(tp.to) : null;
    st.cat = tp.cat && catMap.has(tp.cat) && !catMap.get(tp.cat).archived ? tp.cat : null;
    if (tp.line && lineIdx.has(tp.line)) st.line = tp.line;
    st.ven = tp.ven && accMap.has(tp.ven) ? tp.ven : null;
    st.note = tp.note || ''; noteIn.value = st.note;
    if (tp.amount > 0) expr = String(r2(tp.amount));
    fixDefaults(); draw();
    if (!st.cat && tp.type !== 'transfer') toast('原本的類別不在了，請選類別');
  };
  const saveTpl = () => {
    if (st.type !== 'transfer' && !st.cat) return toast('先選類別，再存成常用');
    if (st.type === 'transfer' && !(st.acc && st.to)) return toast('先選轉出和轉入帳戶');
    const v = evalExpr(expr);
    const def = (st.note || '').trim() || (st.type === 'transfer' ? '轉帳' : catName(st.cat));
    const name = prompt('常用記帳的名字（例如：運費 60）', def + (v > 0 ? ' ' + r2(v) : ''));
    if (name == null) return;
    const tp = { id: uid(), name: name.trim().slice(0, 20) || def, type: st.type, scope: st.type === 'transfer' ? null : st.scope, acc: st.acc, to: st.type === 'transfer' ? st.to : null, cat: st.type === 'transfer' ? null : st.cat, line: st.type !== 'transfer' && st.scope === 'biz' ? st.line : null, ven: st.type !== 'transfer' ? st.ven || null : null, note: (st.note || '').trim(), amount: v > 0 && !refund ? r2(v) : 0 };
    S.templates.push(tp); save(); if (isNew) draw();
    toast(tp.amount ? `已存成常用「${tp.name}」` : `已存成常用「${tp.name}」，金額每次自己輸入`);
  };
  function tplRow() {
    const list = S.templates.slice(0, 20).concat(autoTpls());
    const chip = tp => h('button', { class: 'chip tpl' + (tp.auto ? ' auto' : ''), type: 'button', title: tp.auto ? '你常記的' : '', onclick: () => applyTpl(tp) },
      h('span', { text: tp.type === 'transfer' ? '🔁' : ((catMap.get(tp.cat) || {}).emoji || '•') }), h('span', { class: 'ellip', text: tplLabel(tp) }), tp.amount > 0 ? h('b', { text: money(tp.amount) }) : null);
    return h('div', { class: 'line-pick tpl-row' },
      h('span', { class: 'lbl-inline', text: '⚡' }),
      h('div', { class: 'accs' }, list.map(chip), h('button', { class: 'chip', type: 'button', 'aria-label': '把這筆存成常用', onclick: saveTpl }, '＋ 存成常用')));
  }
  function draw() {
    scroll.replaceChildren();
    if (preset.fixed) scroll.append(h('div', { class: 'dca-box', style: { marginTop: 0 } },
      seg([['monthly', '每月'], ['weekly', '每週'], ['yearly', '每年']], st.rep, v => { st.rep = v; draw(); }, 'wide'),
      h('div', { style: { height: '8px' } }),
      seg([[false, '到期自動記帳'], [true, '只提醒我']], st.remind, v => { st.remind = v; draw(); }, 'wide'),
      h('p', { class: 'note small', style: { margin: '8px 0 0' }, text: '下面的日期選第一次的日期。' })));
    else if (isNew) scroll.append(tplRow());
    scroll.append(h('div', { class: 'ed-types' },
      seg([['expense', '支出'], ['income', '收入'], ['transfer', '轉帳']], st.type, v => { st.type = v; st.acc = null; fixDefaults(); draw(); }, 'wide'),
      st.type !== 'transfer' ? seg([['per', '個人', 'per'], ['biz', '工作室', 'biz']], st.scope, v => { st.scope = v; st.acc = null; fixDefaults(); draw(); }, 'wide scope') : null));
    if (refund) scroll.append(h('div', { class: 'small muted', style: { margin: '-4px 0 8px' }, text: '這筆是退款，會從支出扣掉' }));
    if (t0 && t0.orders) scroll.append(h('div', { class: 'small muted', style: { margin: '-4px 0 8px' }, text: `這筆是 ${t0.orders.length} 張訂單的撥款。刪掉這筆，那些訂單會回到「已取貨，等撥款」。` }));
    if (t0 && t0.inst) scroll.append(h('div', { class: 'small muted', style: { margin: '-4px 0 8px' }, text: `這筆是分期第 ${t0.inst.k}/${t0.inst.n} 期，總額 ${money(t0.inst.total)}。剩下的期數在「固定收支」。` }));
    if (st.type !== 'transfer' && st.scope === 'biz') scroll.append(h('div', { class: 'line-pick' },
      h('span', { class: 'lbl-inline', text: '事業線' }),
      h('div', { class: 'accs' },
        S.lines.map(l => h('button', { class: 'chip' + (st.line === l.id ? ' on' : ''), type: 'button', onclick: () => { st.line = l.id; draw(); } }, h('span', { text: l.emoji }), l.name)),
        h('button', { class: 'chip', type: 'button', onclick: () => { const l = addLine(); if (l) { st.line = l.id; draw(); } } }, '＋'))));
    const vens = st.type === 'transfer' ? [] : liveAccounts().filter(a => a.type === 'venture');
    if (vens.length && (st.ven || t0 || (st.type === 'income' && st.scope === 'per'))) scroll.append(h('div', { class: 'line-pick' },
      h('span', { class: 'lbl-inline', text: '另計' }),
      h('div', { class: 'accs' },
        h('button', { class: 'chip' + (!st.ven ? ' on' : ''), type: 'button', onclick: () => { st.ven = null; draw(); } }, '一般收支'),
        vens.map(a => h('button', { class: 'chip' + (st.ven === a.id ? ' on' : ''), type: 'button', onclick: () => { st.ven = a.id; draw(); } }, h('span', { text: '🤝' }), a.name)))));
    if (st.ven && st.type !== 'transfer') scroll.append(h('div', { class: 'small muted', style: { margin: '-4px 0 8px' }, text: '這筆是投資項目的錢，不算進收支、結餘和圖表。' }));
    if (st.type !== 'transfer') {
      const all = sortedCats(st.scope, st.type), freq = freqCats(st.scope, st.type);
      const useFreq = freq.length >= 4 && all.length > 10;
      const tab = useFreq ? (S.settings.catTab || 'freq') : 'all';
      let cats = tab === 'freq' ? freq.slice() : all;
      if (tab === 'freq' && st.cat && !cats.some(c => c.id === st.cat)) { const c = catMap.get(st.cat); if (c) cats.push(c); }
      if (useFreq) scroll.append(h('div', { class: 'cat-tabs' }, seg([['freq', '常用'], ['all', `全部 ${all.length}`]], tab, v => { S.settings.catTab = v; save(); draw(); })));
      scroll.append(h('div', { class: 'cats' },
        cats.map(c => h('button', { class: 'cat' + (st.cat === c.id ? ' on ' + st.scope : ''), type: 'button', onclick: () => { st.cat = c.id; draw(); } }, h('span', { class: 'e' }, catGlyph(c)), h('span', { class: 'nm', text: c.name }))),
        h('button', { class: 'cat', type: 'button', onclick: () => {
          const name = (prompt(`新增「${SCOPE[st.scope]}・${KIND[st.type]}」類別名稱`) || '').trim();
          if (!name) return;
          const c = { id: uid(), scope: st.scope, kind: st.type, emoji: guessEmoji(name, st.scope, st.type), name, order: all.length, archived: false };
          S.categories.push(c); reindex(); st.cat = c.id; save(); draw();
        } }, h('span', { class: 'e', text: '＋' }), h('span', { class: 'nm muted', text: '新增' }))));
    } else {
      const sel = (label, id, which) => { const a = accMap.get(id); return h('button', { class: 'tr-sel', type: 'button', onclick: () => openAccPick(which) }, h('small', { text: label }), h('b', { class: 'ellip', text: a ? `${ACC_EMOJI[a.type]} ${a.name}` : '選擇帳戶' })); };
      scroll.append(h('div', { class: 'tr-row' }, sel('從（轉出）', st.acc, 'acc'), h('span', { class: 'tr-arrow', 'aria-hidden': 'true', text: '→' }), sel('到（轉入）', st.to, 'to')));
      scroll.append(h('p', { class: 'note small', style: { margin: '0 0 8px' }, text: '存現金、繳卡費、買股票、帳戶互轉都記轉帳，不會算進收入或支出。' }));
      if (st.acc && st.to && ownerOf(st.acc) !== ownerOf(st.to) && !isVenAcc(st.acc) && !isVenAcc(st.to)) scroll.append(h('div', { class: 'line-pick' },
        h('span', { class: 'lbl-inline', text: '公私往來' }),
        h('div', { class: 'accs' },
          h('button', { class: 'chip' + (!st.noSettle ? ' on' : ''), type: 'button', onclick: () => { st.noSettle = false; draw(); } }, '算（結算、公司還我）'),
          h('button', { class: 'chip' + (st.noSettle ? ' on' : ''), type: 'button', onclick: () => { st.noSettle = true; draw(); } }, '不算（自己的錢搬家）'))));
    }
    if (dcaBox) scroll.append(dcaBox);
    if (usBox) scroll.append(usBox);
    if (!preset.fixed) scroll.append(h('div', { class: 'lbl', text: `憑證照片（${photos.length}/9）` }), photoStrip(), photoInput);
    if (isNew && !preset.fixed) {
      if (st.type !== 'expense' || refund) st.inst = 0;
      const repSel = h('select', { disabled: st.inst > 1 ? true : null, onchange: e => { st.rep = e.target.value; } }, Object.entries(FREQ).map(([k, v]) => h('option', { value: k, selected: st.rep === k ? true : null, text: v })));
      const repField = h('label', { class: 'field' }, h('span', { text: st.type === 'expense' && !refund ? '重複（固定收支）' : '重複（固定收支，到期自動記）' }), repSel);
      if (st.type === 'expense' && !refund) {
        const instSel = h('select', { 'aria-label': '分期付款', onchange: e => { st.inst = +e.target.value; if (st.inst > 1) st.rep = 'none'; draw(); } },
          [0, 3, 6, 10, 12, 18, 24, 30, 36].map(n => h('option', { value: String(n), selected: st.inst === n ? true : null, text: n ? `分 ${n} 期` : '不分期' })));
        scroll.append(h('div', { class: 'fgrid' }, repField, h('label', { class: 'field' }, h('span', { text: '分期付款' }), instSel)), instMsg);
      } else scroll.append(repField);
    }
    if (!isNew) scroll.append(h('div', { class: 'row-btns', style: { margin: '6px 0' } },
      h('button', { class: 'btn sm', onclick: () => { closeSheet(); openEditor(null, { copyFrom: t0 }); }, text: '複製成新的一筆' }),
      t0.type === 'transfer' || !t0.hold ? h('button', { class: 'btn sm', onclick: saveTpl, text: '存成常用' }) : null,
      h('button', { class: 'btn sm danger', onclick: () => {
        if (!confirm('確定刪除這筆？')) return;
        delPhotos(added); committed = true;   // 這次新加、還沒存的照片直接刪；原本的照片留給「復原」
        closeSheet(); deleteTxn(t0);
      }, text: '刪除' }),
      t0.batch ? h('span', { class: 'muted small', style: { alignSelf: 'center' }, text: '來自匯入' }) : null));
    drawMeta();
    updateAmount();
  }
  const key = (label, fn, cls) => h('button', { class: cls || '', onclick: fn, text: label });
  const press = c => {
    if (c === '⌫') expr = expr.slice(0, -1);
    else if ('+−×÷'.includes(c)) { const op = c === '−' ? '-' : c; if (!expr) return; expr = /[+\-×÷]$/.test(expr) ? expr.slice(0, -1) + op : expr + op; }
    else if (c === '.') { const last = expr.split(/[+\-×÷]/).pop(); if (!last.includes('.')) expr += last ? '.' : '0.'; }
    else { const last = expr.split(/[+\-×÷]/).pop(); if (last === '0') expr = expr.slice(0, -1); if (last.replace('.', '').length < 10) expr += c; }
    updateAmount();
  };
  const againKey = isNew && !preset.fixed ? h('button', { class: 'again', type: 'button', 'aria-label': '儲存並再記一筆', onclick: () => commit(true) }, h('span', { text: '＋' }), h('small', { text: '再記一筆' })) : null;
  const keypad = h('div', { class: 'keypad' },
    accBtn, dateBtn, sugg, kpNote,
    ['7', '8', '9', '⌫', '4', '5', '6', '+', '1', '2', '3', '−', '.', '0', '×', '÷'].map(c => key(c, () => press(c), '+−×÷⌫'.includes(c) ? 'op' : '')),
    againKey, saveKey);
  function commit(again) {
    const amt = evalExpr(expr);
    if (!(amt > 0)) return toast('請輸入金額');
    if (!st.acc) return toast('請先到設定新增帳戶');
    if (st.type === 'transfer') { if (!st.to) return toast('請選轉入帳戶'); if (st.to === st.acc) return toast('轉出和轉入不能是同一個帳戶'); }
    else if (!st.cat) return toast('請選類別');
    const t = { id: t0 ? t0.id : uid(), type: st.type, amount: refund && st.type === 'expense' ? -amt : amt, acc: st.acc, to: st.type === 'transfer' ? st.to : null, cat: st.type === 'transfer' ? null : st.cat, note: (st.note || '').trim(), date: st.date || todayStr(), created: t0 ? t0.created : Date.now(), batch: t0 ? t0.batch || null : null, rec: t0 ? t0.rec || null : null };
    if (photos.length) t.photos = photos.slice();
    if (st.type !== 'transfer' && st.scope === 'biz' && st.line) { t.line = st.line; S.settings.lastLine = st.line; }
    if (st.type !== 'transfer' && st.ven && accMap.has(st.ven)) t.ven = st.ven;
    if (st.type === 'transfer' && st.noSettle) t.noSettle = true;
    if (st.remindOf) t.remindOf = st.remindOf;
    if (st.inv) t.inv = st.inv;
    if (t0 && t0.inst) t.inst = t0.inst;
    if (t0 && t0.orders) t.orders = t0.orders;
    if (t0 && t0.order) t.order = t0.order;
    if (preset.fixed && (st.remind || t.date > todayStr())) {   // 還沒到第一次，或只提醒：先不記帳，只存固定收支
      const day = +t.date.slice(8), r = { id: uid(), type: t.type, amount: t.amount, acc: t.acc, to: t.to, cat: t.cat, note: t.note, freq: st.rep, day, next: t.date, end: null, active: true };
      if (st.remind) r.remind = true; if (t.noSettle) r.noSettle = true; if (t.line) r.line = t.line; if (t.ven) r.ven = t.ven;
      S.recurring.push(r); delPhotos(added); committed = true; save(); requestPersist(); closeSheet(); render({ keep: true });
      return toast(`已新增，${md(r.next)} ${st.remind ? '開始提醒' : '第一次自動記帳'}`);
    }
    let instR = null;
    if (isNew && st.inst > 1 && t.type === 'expense' && t.amount > 0) {
      const n = st.inst, pl = instPlan(t.amount, n);
      if (!pl) return toast(`金額太小，分不成 ${n} 期`);
      const pid = uid(), base = t.note, day = +t.date.slice(8);
      let last = t.date; for (let i = 1; i < n; i++) last = nextDate(last, 'monthly', day);
      t.inst = { id: pid, k: 1, n, total: t.amount }; t.amount = pl.first; t.note = instNote(base, 1, n);
      instR = { id: uid(), type: 'expense', amount: pl.per, acc: t.acc, to: null, cat: t.cat, note: base, freq: 'monthly', day, next: nextDate(t.date, 'monthly', day), end: last, active: true, inst: { id: pid, n, total: t.inst.total, k: 2 } };
      if (t.line) instR.line = t.line; if (t.ven) instR.ven = t.ven;
      t.rec = instR.id;
    }
    if (t0 && t0.hold && t.type === 'expense') {   // 保留定期定額的連結（不然庫存會少算）
      t.hold = t0.hold;
      for (const k of ['dcaPlan', 'sh', 'dcaEst', 'usd', 'fx']) if (t0[k] != null) t[k] = t0[k];
      const m = dcaManual;
      if (m && m.us && Math.abs(t.amount - m.amount) < 0.001) {
        t.sh = m.shares; t.usd = m.usd; t.fx = m.fx;
        t.dcaEst = { planned: dcaPlanned(t0) || t0.amount, us: true, day: t.date, px: m.px, fx: m.fx, fee: m.fee, dp: dcaUSDp(hold), shares: m.shares, usd: m.usd, ntd: m.ntd || null, est: false };
      } else if (m && m.us) { delete t.usd; t.dcaEst = Object.assign({ planned: dcaPlanned(t0) || t0.amount }, t0.dcaEst || {}, { est: false }); }
      else if (m && Math.abs(t.amount - (Math.floor(m.shares * m.px + 1e-6) + m.fee)) < 0.001) {
        t.sh = m.shares;
        t.dcaEst = { planned: dcaPlanned(t0) || t0.amount, day: (t0.dcaEst && t0.dcaEst.day) || t.date, px: m.px, fee: m.fee, shares: m.shares, est: false };
      } else if (t.amount !== t0.amount) { t.dcaEst = Object.assign({ planned: dcaPlanned(t0) || t0.amount }, t0.dcaEst || {}, { est: false }); if (hold && hold.mkt === 'us') delete t.usd; }
    }
    if (t0 && t0.batch && (t0.ed || ['type', 'amount', 'acc', 'to', 'cat', 'note', 'date', 'line'].some(k => (t[k] ?? null) !== (t0[k] ?? null)))) t.ed = 1;   // 撤銷匯入時，改過的要留著
    if (t0) { const i = S.txns.findIndex(x => x.id === t0.id); if (i >= 0) S.txns[i] = t; } else S.txns.push(t);
    if (instR) S.recurring.push(instR);
    S.settings.last[lastKey()] = st.acc; if (st.type !== 'transfer') S.settings.lastScope = st.scope;
    if (isNew && st.rep !== 'none' && !instR) {
      const day = +t.date.slice(8);
      const r = { id: uid(), type: t.type, amount: t.amount, acc: t.acc, to: t.to, cat: t.cat, note: t.note, freq: st.rep, day, next: nextDate(t.date, st.rep, day), end: null, active: true };
      if (t.line) r.line = t.line; if (t.ven) r.ven = t.ven; if (t.noSettle) r.noSettle = true;
      S.recurring.push(r); t.rec = r.id;
    }
    delPhotos(removed);
    committed = true;
    if (t.remindOf) advanceReminders();
    save(); requestPersist();
    if (again) {
      expr = ''; st.note = ''; noteIn.value = ''; st.rep = 'none'; st.inst = 0; photos = []; added.length = 0; removed.length = 0; committed = false;
      draw(); render({ keep: true }); toast('已記一筆，接著記下一筆');
      if (t.rec && t.date < todayStr() && runRecurring()) render({ keep: true });
      return;
    }
    closeSheet(); render({ keep: true }); toast(instR ? `已記第一期，剩下 ${instR.inst.n - 1} 期每月自動記` : isNew ? '已記一筆' : '已更新');
    if (isNew && t.rec && t.date < todayStr() && runRecurring()) render({ keep: true });
  }
  draw();
  root.append(scroll, keypad);
  // keep the chosen account chip visible (e.g. the studio account picked for a settlement transfer)
  const reveal = () => scroll.querySelectorAll('.accs').forEach(box => { const on = box.querySelector('.chip.on'); if (on) box.scrollLeft = Math.max(0, on.offsetLeft - 12); });
  const _draw = draw; draw = () => { _draw(); requestAnimationFrame(reveal); };
  requestAnimationFrame(reveal);
  openSheet(preset.fixed ? '新增固定收支' : isNew ? (copy ? '複製一筆' : '記一筆') : '編輯記錄', root, { tall: true, full: true, raw: true, onClose: () => { if (!committed) delPhotos(added); } });
}

