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
  if (!S.recurring.length) wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: '還沒有固定收支。記帳時在「重複」選每月／每週／每年，例如房租、電信費、訂閱。到期那天打開 App 會自動記入。' })));
  else wrap.append(h('div', { class: 'list' }, S.recurring.map(r => {
    const c = catMap.get(r.cat);
    return h('button', { class: 'li', onclick: () => editRecurring(r) },
      h('span', {}, r.type === 'transfer' ? '🔁' : catGlyph(c)),
      h('span', { class: 'grow' },
        h('div', { text: `${r.type === 'transfer' ? '轉帳' : (c ? c.name : '?')} ${money(r.amount)}${r.note ? '，' + r.note : ''}` }),
        h('div', { class: 'small muted', text: `${FREQ[r.freq]}${r.remind ? '・只提醒' : ''}，${r.active ? '下次 ' + r.next + (r.end ? `，到 ${r.end.slice(0, 7).replace('-', '/')}` : '') : '已結束或暫停'}，${r.type === 'transfer' ? '' : SCOPE[c ? c.scope : 'per'] + '，'}${accName(r.acc)}` })),
      h('span', { class: 'chev', text: '›' }));
  })));
  wrap.append(h('button', { class: 'btn block primary', onclick: () => { openEditor(null); toast('記帳時把「重複」選成每月／每週／每年'); }, text: '＋ 新增固定收支' }));
  return wrap;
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

