/* ============ ANNUAL FIXED COSTS (年度固定支出) ============ */
const ANNUAL_TEMPLATES = [
  ['汽車保險', 'per', '保險', '🛡️'], ['汽車強制險', 'per', '保險', '🛡️'], ['機車強制險', 'per', '保險', '🛡️'], ['人壽保險', 'per', '保險', '🛡️'], ['醫療保險', 'per', '保險', '🛡️'],
  ['牌照稅', 'per', '稅費', '🏛️'], ['燃料費', 'per', '稅費', '🏛️'], ['房屋稅', 'per', '稅費', '🏛️'], ['地價稅', 'per', '稅費', '🏛️'], ['所得稅', 'per', '稅費', '🏛️'],
  ['會員年費', 'per', '其他', '🧩'], ['工作室年費（網域、軟體）', 'biz', '其他成本', '🧩']
];
function guessEmoji(n, scope, kind) {
  const rules = [[/進貨|補貨|卡牌/, '📦'], [/運費|物流|郵寄|寄件/, '🚚'], [/手續費|平台費/, '🧾'], [/包材|耗材/, '🛍️'], [/卡拍拍/, '🃏'], [/面交/, '🤝'], [/露天|蝦皮|賣貨便/, '🛒'],
    [/車馬/, '🚕'], [/租屋補助|補助/, '🏠'], [/紅包/, '🧧'], [/生活費/, '🤲'], [/中獎|發票|彩券/, '🎫'], [/退款|退費/, '↩️'], [/回饋/, '💰'], [/工資|薪/, '💼'], [/利息/, '💹'],
    [/ETF|基金|股票|股|投資|理財/, '📈'], [/機車|摩托|加油|油錢/, '🛵'], [/3C|電腦|耳機|相機/, '💻'], [/文具|筆記|筆/, '✏️'], [/美容|美髮|剪髮|保養|化妝/, '💇'], [/家人|孝親|家用/, '👨‍👩‍👧'],
    [/礦物|寶石|石頭/, '💎'], [/社交|聚會|聚餐|交際/, '🥂'], [/捐/, '💝'], [/稅|保險/, '🧾'], [/表演|演唱|音樂|樂團|樂器/, '🎸'], [/代墊|差旅/, '👜'], [/旅行|旅遊|旅/, '🏖️'],
    [/飲食|餐|食|飯|飲|咖啡/, '🍔'], [/交通|車|捷運|公車|高鐵/, '🚌'], [/日用|生活/, '🧴'], [/娛樂|遊戲|抽卡|電影/, '🎮'], [/收藏/, '🎴'], [/房|租|居住|水電|物業/, '🏠'], [/通信|電信|電話|網路|手機/, '📱'],
    [/衣|服飾|鞋/, '👕'], [/教育|學費|課程|補習|學|書|課/, '🎓'], [/醫|藥|診/, '💊'], [/禮|人情/, '🎁'], [/購物/, '🛍️'], [/獎/, '🎓'], [/家/, '🏡']];
  for (const [re, e] of rules) if (re.test(n)) return e;
  return kind === 'income' ? '💰' : scope === 'biz' ? '📦' : '🏷️';
}
function ensureCat(scope, kind, name, emoji) {
  let c = S.categories.find(x => x.scope === scope && x.kind === kind && x.name === name);
  if (!c) { c = { id: uid(), scope, kind, emoji: emoji || guessEmoji(name, scope, kind), name, order: sortedCats(scope, kind, true).length, archived: false }; S.categories.push(c); reindex(); }
  return c.id;
}
const everyOf = a => Math.max(1, +a.every || 1);
function annualNext(a) {
  const td = todayStr(), y = +td.slice(0, 4), ev = everyOf(a);
  let yr = a.lastYear ? Math.max(y, a.lastYear + ev) : y;
  if (yr === y && clampDate(y, a.month, a.day) < td) yr = y + 1;
  return clampDate(yr, a.month, a.day);
}
const daysUntil = d => Math.round((new Date(d) - new Date(todayStr())) / 864e5);
function runAnnual() {
  const td = todayStr(), y = +td.slice(0, 4); let n = 0;
  for (const a of S.annual) {
    if (!a.active || !a.auto || !a.acc || !a.cat) continue;
    const ev = everyOf(a);
    let yy = a.lastYear != null ? a.lastYear + ev : y, g = 0;
    while (yy <= y && g++ < 50) {
      const due = clampDate(yy, a.month, a.day);
      if (due > td) break;
      { S.txns.push({ id: uid(), type: 'expense', amount: a.amount, acc: a.acc, to: null, cat: a.cat, note: a.name, date: due, created: Date.now() + n, batch: null, rec: null, ann: a.id }); n++; }
      a.lastYear = yy; yy += ev;
    }
  }
  if (n) { save(); setTimeout(() => toast(`已自動記入 ${n} 筆年度固定支出`), 500); }
  return n;
}
function annualTotals() {
  const t = { biz: 0, per: 0, byMonth: Array(12).fill(0) };
  for (const a of S.annual) { if (!a.active) continue; const sc = (catMap.get(a.cat) || {}).scope || 'per', per = a.amount / everyOf(a); t[sc] += per; t.byMonth[a.month - 1] += per; }
  t.all = t.biz + t.per;
  return t;
}
function annualRow(a) {
  const c = catMap.get(a.cat); const nx = annualNext(a); const dd = daysUntil(nx);
  const y = +todayStr().slice(0, 4);
  const status = (a.lastYear || 0) >= y && nx.startsWith(String(y + 1)) ? `今年已付，下次 ${nx.slice(0, 4)}/${+nx.slice(5, 7)}/${+nx.slice(8)}` : `${+nx.slice(5, 7)}/${+nx.slice(8)} 到期，還有 ${dd} 天`;
  return h('button', { class: 'li', onclick: () => editAnnual(a) },
    h('span', { class: 'tile', style: { background: `var(--${c ? c.scope : 'per'}-wash)` } }, catGlyph(c, '🗓️')),
    h('span', { class: 'grow' },
      h('div', { class: 'ellip', text: a.name + (a.active ? '' : '（已停用）') }),
      h('div', { class: 'small muted ellip', text: (everyOf(a) > 1 ? `每 ${everyOf(a)} 年，` : '') + status + (a.auto ? '，自動記帳' : '，只提醒') })),
    h('span', { class: 'acc-bal exp', text: money(a.amount) }));
}
function annualSummaryCard() {
  const t = annualTotals();
  const card = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '年度固定支出' }), h('button', { class: 'link', onclick: () => { U.page = 'annual'; render(); }, text: S.annual.length ? '管理' : '新增' })));
  if (!S.annual.length) { card.append(h('p', { class: 'note', style: { marginBottom: 0 }, text: '保險、強制險、牌照稅這類一年付一次的錢，加進來之後會算出每個月要先存多少，到期自動記帳，也會放進現金預測。' })); return card; }
  card.append(h('div', { class: 'kpis' }, kpi('一年合計', money(t.all), 'exp'), kpi('每月要預留', money(Math.ceil(t.all / 12))), kpi('工作室／個人', `${compact(t.biz)}／${compact(t.per)}`)));
  const upcoming = S.annual.filter(a => a.active).sort((x, y) => annualNext(x).localeCompare(annualNext(y))).slice(0, 3);
  card.append(h('div', { class: 'sec-title' }, h('span', { text: '接下來要付' })));
  card.append(h('div', { class: 'list', style: { border: 0 } }, upcoming.map(annualRow)));
  return card;
}
function viewAnnual() {
  const t = annualTotals();
  const wrap = h('div', { class: 'stack' });
  wrap.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '一年固定要付' }), h('span', { class: 'muted small', text: `${S.annual.filter(a => a.active).length} 項` })),
    h('div', { class: 'big exp', text: money(t.all) }),
    h('div', { class: 'kpis' }, kpi('每月要預留', money(Math.ceil(t.all / 12))), kpi('工作室', money(t.biz), t.biz ? 'exp' : ''), kpi('個人', money(t.per), t.per ? 'exp' : '')),
    t.all ? h('div', { class: 'sec-title' }, h('span', { text: '每個月要付多少' })) : null,
    t.all ? columnChart({ labels: [...Array(12)].map((_, i) => (i + 1) + ''), values: t.byMonth.map(r2), color: 'var(--loss-bar)', focus: t.byMonth.indexOf(Math.max(...t.byMonth)), tips: t.byMonth.map((v, i) => [[`${i + 1} 月`], ['要付', money(v)], ['項目', S.annual.filter(a => a.active && a.month === i + 1).map(a => a.name).join('、') || '—']]) }) : null));
  if (S.annual.length) wrap.append(h('div', { class: 'list' }, S.annual.slice().sort((x, y) => annualNext(x).localeCompare(annualNext(y))).map(annualRow)));
  wrap.append(h('button', { class: 'btn block primary', onclick: () => editAnnual(null), text: '＋ 新增年度固定支出' }));
  wrap.append(h('div', { class: 'li-label', text: '常見項目（點一下帶入名稱和類別）' }));
  wrap.append(h('div', { class: 'filters', style: { flexWrap: 'wrap' } }, ANNUAL_TEMPLATES.map(([name, scope, cat, emoji]) =>
    h('button', { class: 'chip', onclick: () => editAnnual(null, { name, cat: ensureCat(scope, 'expense', cat, emoji) }) }, h('span', { class: 'dot ' + scope }), name))));
  wrap.append(h('p', { class: 'note small', text: '到期那天打開 App 會自動記一筆支出（可以改成只提醒）。到期前 30 天會出現在記帳本的提醒，也會算進現金流的 90 天預測。保費每年不一樣的話，付完再到明細改金額就好。' }));
  return wrap;
}
function editAnnual(a, preset = {}) {
  const isNew = !a;
  const td = todayStr(), y = +td.slice(0, 4);
  const st = a ? Object.assign({}, a) : { id: uid(), name: preset.name || '', amount: 0, month: +td.slice(5, 7), day: +td.slice(8), cat: preset.cat || null, acc: null, auto: true, active: true, lastYear: null };
  if (!st.acc) { const l = liveAccounts().find(x => LIQUID.includes(x.type) && x.owner !== 'biz') || liveAccounts()[0]; st.acc = l ? l.id : null; }
  const name = h('input', { value: st.name, placeholder: '例如：機車強制險' });
  const amt = h('input', { type: 'number', inputmode: 'decimal', value: st.amount || '', placeholder: '每年金額' });
  const mon = h('select', {}, [...Array(12)].map((_, i) => h('option', { value: String(i + 1), selected: st.month === i + 1 ? true : null, text: `${i + 1} 月` })));
  const day = h('select', {}, [...Array(31)].map((_, i) => h('option', { value: String(i + 1), selected: st.day === i + 1 ? true : null, text: `${i + 1} 日` })));
  const every = h('select', {}, [1, 2, 3, 5].map(n => h('option', { value: String(n), selected: everyOf(st) === n ? true : null, text: n === 1 ? '每年' : `每 ${n} 年` })));
  const cats = [['per', '個人'], ['biz', '工作室']].flatMap(([s, l]) => sortedCats(s, 'expense').map(c => [c.id, `${l}・${c.emoji} ${c.name}`]));
  if (!st.cat) st.cat = ensureCat('per', 'expense', '保險', '🛡️');
  const cat = h('select', {}, cats.map(([id, l]) => h('option', { value: id, selected: st.cat === id ? true : null, text: l })));
  const acc = h('select', {}, liveAccounts().map(x => h('option', { value: x.id, selected: st.acc === x.id ? true : null, text: `${ACC_EMOJI[x.type]} ${x.name}` })));
  const auto = h('input', { type: 'checkbox', checked: st.auto });
  const active = h('input', { type: 'checkbox', checked: st.active });
  const thisDue = () => clampDate(y, +mon.value, +day.value);
  const paid = h('input', { type: 'checkbox', checked: isNew ? thisDue() < td : (st.lastYear || 0) >= y });
  const paidLabel = h('span', { class: 'grow' });
  const syncPaid = () => { paidLabel.textContent = `${y} 年的已經付過了（${+mon.value}/${+day.value}）`; };
  mon.addEventListener('change', () => { if (isNew) paid.checked = thisDue() < td; syncPaid(); }); day.addEventListener('change', () => { if (isNew) paid.checked = thisDue() < td; syncPaid(); });
  syncPaid();
  openSheet(isNew ? '新增年度固定支出' : '編輯年度固定支出', h('div', {},
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '名稱' }), name), h('label', { class: 'field' }, h('span', { text: '每年金額' }), amt)),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '幾月付' }), mon), h('label', { class: 'field' }, h('span', { text: '幾號' }), day)),
    h('label', { class: 'field' }, h('span', { text: '多久一次（例如強制險買 2 年）' }), every),
    h('label', { class: 'field' }, h('span', { text: '類別（決定算工作室還是個人）' }), cat),
    h('label', { class: 'field' }, h('span', { text: '從哪個帳戶付' }), acc),
    h('label', { class: 'li', style: { padding: '8px 0' } }, auto, h('span', { class: 'grow', text: '到期自動記一筆支出' })),
    h('label', { class: 'li', style: { padding: '8px 0' } }, paid, paidLabel),
    !isNew ? h('label', { class: 'li', style: { padding: '8px 0' } }, active, h('span', { class: 'grow', text: '啟用' })) : null,
    h('div', { class: 'row-btns', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => {
        if (!name.value.trim()) return toast('請輸入名稱');
        if (!(+amt.value > 0)) return toast('請輸入金額');
        Object.assign(st, { name: name.value.trim(), amount: r2(amt.value), month: +mon.value, day: +day.value, every: +every.value, cat: cat.value, acc: acc.value, auto: auto.checked, active: active.checked });
        st.lastYear = paid.checked ? Math.max(st.lastYear || 0, y) : !isNew && st.lastYear != null && st.lastYear < y ? st.lastYear : y - everyOf(st);   // 沒勾：今年要付（每 2 年的不能設成去年付過）
        if (isNew) S.annual.push(st); else Object.assign(a, st);
        save(); closeSheet(); const n = runAnnual(); render({ keep: true }); if (!n) toast('已儲存');
      }, text: '儲存' }),
      !isNew ? h('button', { class: 'btn danger', onclick: () => { if (!confirm(`刪除「${a.name}」？已經記入的支出會保留。`)) return; S.annual = S.annual.filter(x => x.id !== a.id); save(); closeSheet(); render({ keep: true }); }, text: '刪除' }) : null)));
}

