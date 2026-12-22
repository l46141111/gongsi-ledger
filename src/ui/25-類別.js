/* ----- categories ----- */
function viewCategories() {
  const [scope, kind] = U.catTab.split('-');
  const wrap = h('div', { class: 'stack' });
  wrap.append(seg([['biz-expense', '工作室支出', 'biz'], ['biz-income', '工作室收入', 'biz'], ['per-expense', '個人支出', 'per'], ['per-income', '個人收入', 'per']], U.catTab, v => { U.catTab = v; render({ stay: true }); }, 'wide scope'));
  const cats = sortedCats(scope, kind, true);
  const count = id => S.txns.filter(t => t.cat === id).length;
  wrap.append(h('div', { class: 'list' }, cats.length ? cats.map((c, i) => h('div', { class: 'li' },
    h('span', { style: { fontSize: '20px' } }, catGlyph(c)),
    h('button', { class: 'grow', style: { textAlign: 'left' }, onclick: () => editCategory(c) },
      h('div', { text: c.name + (c.archived ? '（已封存）' : '') }), h('div', { class: 'small muted', text: `${count(c.id)} 筆` })),
    h('button', { class: 'icon-btn', 'aria-label': '上移', onclick: () => { swapOrder(cats, i, i - 1); save(); render({ keep: true }); }, text: '↑' }),
    h('button', { class: 'icon-btn', 'aria-label': '下移', onclick: () => { swapOrder(cats, i, i + 1); save(); render({ keep: true }); }, text: '↓' }))) : h('div', { class: 'empty', text: '沒有類別' })));
  wrap.append(h('button', { class: 'btn block primary', onclick: () => editCategory(null, scope, kind), text: '＋ 新增類別' }));
  wrap.append(h('p', { class: 'note small', text: '公私是跟著類別走的：把類別移到另一邊，它底下的記錄會一起移過去。匯入後如果有重複的類別，可以用「合併到」整理。' }));
  return wrap;
}
function editCategory(c, scope, kind) {
  const isNew = !c;
  const body = h('div');
  const emoji = h('input', { value: c ? c.emoji : '🏷️', maxlength: 4, style: { fontSize: '22px', textAlign: 'center' } });
  let icon = c && c.icon && CAT_ICONS[c.icon] ? c.icon : null;
  const iconRow = h('div', { class: 'icon-pick' });
  const drawIcons = () => iconRow.replaceChildren(
    h('button', { type: 'button', class: 'ip' + (!icon ? ' on' : ''), 'aria-label': '用 emoji', onclick: () => { icon = null; drawIcons(); } }, h('span', { class: 'ip-e', text: emoji.value.trim() || '🏷️' })),
    ...Object.keys(CAT_ICONS).map(k => h('button', { type: 'button', class: 'ip' + (icon === k ? ' on' : ''), 'aria-label': CAT_ICON_NAMES[k], title: CAT_ICON_NAMES[k], onclick: () => { icon = k; drawIcons(); } }, catGlyph({ icon: k }))));
  drawIcons(); emoji.addEventListener('input', drawIcons);
  const name = h('input', { value: c ? c.name : '' });
  const where = h('select', {}, [['biz-expense', '工作室・支出'], ['biz-income', '工作室・收入'], ['per-expense', '個人・支出'], ['per-income', '個人・收入']].map(([v, l]) => h('option', { value: v, selected: v === (c ? c.scope + '-' + c.kind : scope + '-' + kind) ? true : null, text: l })));
  const n = c ? S.txns.filter(t => t.cat === c.id).length : 0;
  let merge = null;
  if (c) {
    const others = S.categories.filter(x => x.id !== c.id && x.kind === c.kind);
    merge = h('select', {}, h('option', { value: '', text: '（不合併）' }), others.map(x => h('option', { value: x.id, text: `${SCOPE[x.scope]}・${x.emoji} ${x.name}` })));
  }
  const arch = h('input', { type: 'checkbox', checked: c ? c.archived : false });
  const invChk = h('input', { type: 'checkbox', checked: !!(c && c.invest) });
  body.append(
    h('div', { class: 'fgrid', style: { gridTemplateColumns: '72px 1fr' } }, h('label', { class: 'field' }, h('span', { text: '圖示' }), emoji), h('label', { class: 'field' }, h('span', { text: '名稱' }), name)),
    h('div', { class: 'field' }, h('span', { text: '或用畫好的賣貨管道圖示' }), iconRow),
    h('label', { class: 'field' }, h('span', { text: '歸屬' }), where),
    c ? h('label', { class: 'field' }, h('span', { text: `合併到另一個類別（這個類別的 ${n} 筆會移過去，然後刪除這個類別）` }), merge) : null,
    h('label', { class: 'li', style: { padding: '8px 0' } }, invChk, h('span', { class: 'grow' }, h('div', { text: '這是投資（例如 ETF），不算進支出' }), h('div', { class: 'small muted', text: '帳戶餘額照扣，但收支、圖表、預算都不算；現金流列在「買進股票、投資」' }))),
    c ? h('label', { class: 'li', style: { padding: '8px 0' } }, arch, h('span', { class: 'grow', text: '封存（記帳時不顯示，舊記錄保留）' })) : null,
    h('div', { class: 'row-btns', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => {
        const nm = name.value.trim(); if (!nm) return toast('請輸入名稱');
        const [s, k] = where.value.split('-');
        if (c && merge.value) {
          const target = catMap.get(merge.value);
          if (!confirm(`把「${c.name}」的 ${n} 筆合併到「${target.name}」（${SCOPE[target.scope]}）？`)) return;
          S.txns.forEach(t => { if (t.cat === c.id) t.cat = target.id; });
          if (+S.budgets.cat[c.id] > 0 && !(+S.budgets.cat[target.id] > 0)) S.budgets.cat[target.id] = S.budgets.cat[c.id];
          delete S.budgets.cat[c.id];
          S.recurring.forEach(r => { if (r.cat === c.id) r.cat = target.id; });
          S.holdings.forEach(x => { if (x.cat === c.id) x.cat = target.id; });
          S.annual.forEach(x => { if (x.cat === c.id) x.cat = target.id; });
          S.budgets.custom.forEach(cb => { if ((cb.cats || []).includes(c.id)) cb.cats = [...new Set(cb.cats.map(id => id === c.id ? target.id : id))]; });
          S.categories = S.categories.filter(x => x.id !== c.id);
          save(); closeSheet(); render({ keep: true }); toast('已合併'); return;
        }
        if (c && k !== c.kind && n) return toast('有記錄的類別不能在收入和支出之間互換');
        if (c && s !== c.scope && n && !confirm(`「${nm}」的 ${n} 筆記錄會一起改成${SCOPE[s]}，確定？`)) return;
        if (isNew) S.categories.push(Object.assign({ id: uid(), scope: s, kind: k, emoji: emoji.value.trim() || '🏷️', name: nm, order: sortedCats(s, k, true).length, archived: false }, icon ? { icon } : {}));
        else { Object.assign(c, { scope: s, kind: k, emoji: emoji.value.trim() || '🏷️', name: nm, archived: arch.checked }); if (icon) c.icon = icon; else delete c.icon; }
        { const cc = isNew ? S.categories[S.categories.length - 1] : c; if (invChk.checked && k === 'expense') cc.invest = true; else delete cc.invest; }
        save(); closeSheet(); render({ keep: true }); toast('已儲存');
      }, text: '儲存' }),
      c ? h('button', { class: 'btn danger', onclick: () => {
        if (n) return toast('有記錄的類別不能刪除，可以封存或合併');
        if (S.recurring.some(r => r.cat === c.id) || S.holdings.some(x => x.cat === c.id) || S.annual.some(x => x.cat === c.id)) return toast('固定收支、定期定額或年度支出還在用這個類別，先改掉或改成封存');
        if (!confirm(`刪除類別「${c.name}」？`)) return;
        S.categories = S.categories.filter(x => x.id !== c.id);
        S.budgets.custom.forEach(cb => { if (cb.cats) cb.cats = cb.cats.filter(id => id !== c.id); }); delete S.budgets.cat[c.id];
        save(); closeSheet(); render({ keep: true });
      }, text: '刪除' }) : null));
  openSheet(isNew ? '新增類別' : '編輯類別', body);
}

