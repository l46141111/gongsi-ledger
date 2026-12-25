/* ============ IMPORT (Money+ CSV) ============ */
const IMP = { name: null, rows: null, header: null, hi: 0, map: {}, accMap: {}, rates: {}, skipDup: true, done: null, showMap: false, showRules: false };
const FIELDS = [
  ['date', '日期', true, ['日期', '時間', '日期時間', '交易日期', '記帳日期', '账单日期', 'date', 'time', 'datetime']],
  ['type', '類型（支出/收入/轉帳）', false, ['類型', '收支', '收支類型', '交易類型', '帳單類型', '类型', 'type']],
  ['category', '類別', true, ['類別', '分類', '一級分類', '主分類', '類別名稱', '分类', '一级分类', 'category']],
  ['sub', '子類別', false, ['子類別', '子分類', '二級分類', '子分类', '二级分类', 'subcategory']],
  ['amount', '金額', true, ['金額', '金额', '數額', 'amount']],
  ['account', '帳戶（轉帳時是轉出帳戶）', true, ['帳戶', '賬戶', '账户', '帳戶名稱', '支付帳戶', '轉出帳戶', '付款帳戶', '转出账户', 'account']],
  ['to', '轉入帳戶', false, ['轉入帳戶', '目標帳戶', '收款帳戶', '转入账户', 'to account', 'toaccount']],
  ['member', '成員', false, ['成員', '成员', 'member']],
  ['scope', '公私（工作室／個人，有的話直接採用）', false, ['公私', '歸屬', 'scope']],
  ['currency', '貨幣（外幣會換算成台幣）', false, ['貨幣', '幣別', '币种', '貨幣種類', 'currency']],
  ['note', '備註', false, ['備註', '备注', '說明', '描述', 'note', 'memo', 'remark']]
];
async function readText(file) {
  const buf = await file.arrayBuffer(); const u8 = new Uint8Array(buf);
  if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
  if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
  const t = new TextDecoder('utf-8').decode(buf);
  if (t.includes('\uFFFD')) { try { const b = new TextDecoder('big5').decode(buf); if (!b.includes('\uFFFD')) return b; } catch (_) {} }
  return t;
}
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [',', '\t', ';'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
const normH = s => String(s || '').toLowerCase().replace(/[\s_\-（）()]/g, '');
function guessMapping(header) {
  const map = {}; const used = new Set(); const H = header.map(normH);
  for (const [k, , , syn] of FIELDS) { const i = H.findIndex((x, j) => !used.has(j) && syn.some(s => normH(s) === x)); if (i >= 0) { map[k] = i; used.add(i); } }
  for (const [k, , , syn] of FIELDS) { if (map[k] != null) continue; const i = H.findIndex((x, j) => !used.has(j) && syn.some(s => x.includes(normH(s)))); if (i >= 0) { map[k] = i; used.add(i); } }
  return map;
}
/* the header row can sit below a summary block (Money+ puts 匯出統計 first), so score every early row */
function findHeader(rows) {
  let best = -1, bestScore = 0;
  for (let i = 0; i < Math.min(80, rows.length); i++) {
    const H = rows[i].map(normH);
    const score = FIELDS.filter(([, , , syn]) => H.some(x => syn.some(sy => normH(sy) === x))).length;
    if (score > bestScore) { best = i; bestScore = score; }
  }
  return bestScore >= 3 ? best : 0;
}
const MISSING_ACC = '（已刪除的帳戶）';
const isTWD = c => !c || /^(TWD|NTD|NT\$?|台幣|新台幣)$/i.test(c.trim());
/* Money+ summary lines read like: 支出,JPY 29 筆 · ¥57717；TWD 4355 筆 · NT$1295798；約合：NT$1307341.40 */
function guessRates(rows, hi) {
  const rates = {};
  for (const r of rows.slice(0, hi)) {
    const line = r.join(',');
    const m = line.match(/約合[:：]?\s*NT\$?\s*([\d,.]+)/); if (!m) continue;
    const approx = parseFloat(m[1].replace(/,/g, ''));
    const parts = [...line.matchAll(/([A-Z]{3})\s*\d+\s*筆\s*·\s*[^\d-]*([\d,.]+)/g)].map(x => [x[1], parseFloat(x[2].replace(/,/g, ''))]);
    const twd = parts.filter(([c]) => isTWD(c)).reduce((a, [, v]) => a + v, 0);
    const foreign = parts.filter(([c]) => !isTWD(c));
    if (foreign.length === 1 && foreign[0][1] > 0 && !rates[foreign[0][0]]) rates[foreign[0][0]] = Math.round((approx - twd) / foreign[0][1] * 10000) / 10000;
  }
  return rates;
}
function parseDateStr(s) {
  s = String(s || '').trim(); let m;
  if ((m = s.match(/(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/))) return clampOk(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})/))) return clampOk(+m[1], +m[2], +m[3]);
  if ((m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return clampOk(+m[3], +m[1], +m[2]);
  if ((m = s.match(/^(?:民國)?\s*(\d{2,3})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/)) && +m[1] >= 79 && +m[1] <= 189) return clampOk(+m[1] + 1911, +m[2], +m[3]);   // 民國年（銀行對帳單常用）
  return null;
}
function clampOk(y, m, d) { if (m < 1 || m > 12 || d < 1 || y < 1990 || y > 2100 || d > lastDay(y, m)) return null; return `${y}-${pad(m)}-${pad(d)}`; }
function parseAmount(s) {
  let c = String(s || '').trim(); let neg = false;
  if (/^\(.*\)$/.test(c)) { neg = true; c = c.slice(1, -1); }
  c = c.replace(/[−–—]/g, '-').replace(/[,\s$＄元]|NT|TWD/gi, '');
  if (!/^[-+]?\d*\.?\d+$/.test(c)) return null;
  const v = parseFloat(c); return neg ? -v : v;
}
function detectType(s, amt) {
  s = String(s || '').toLowerCase().trim();
  if (s) { if (/退款|退貨|退费|退費|refund/.test(s)) return 'refund'; if (/轉|转|transfer/.test(s)) return 'transfer'; if (/支出|expense|花費|消費/.test(s)) return 'expense'; if (/收入|income/.test(s)) return 'income'; return null; }
  return amt < 0 ? 'expense' : 'income';
}
function guessAccType(n) {
  if (/現金|现金|錢包|钱包|cash|日幣|日圓|外幣|美金|jpy|usd/i.test(n)) return 'cash';
  if (/line ?pay|街口|悠遊|一卡通|icash|全支付|全盈|pi ?錢包|apple ?pay|電子/i.test(n)) return 'ewallet';
  if (/信用|卡$|card|visa|master|jcb/i.test(n)) return 'credit';
  if (/證券|证券|股|投資|投资|基金/i.test(n)) return 'stock';
  if (/銀行|银行|郵局|邮局|帳戶|元大|國泰|中信|台新|玉山|富邦|永豐|台銀|臺銀|土銀|合庫|華南|彰銀|第一|兆豐|上海|凱基|將來|樂天|渣打|匯豐|星展|聯邦|遠東|新光|王道|台企|陽信|bank/i.test(n)) return 'bank';
  return 'other';
}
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
function ruleMatch(r, x) {
  let any = false;
  if (r.kind && r.kind !== x.type) return false;
  if (r.cat && r.cat.trim()) { any = true; const c = r.cat.trim(); if (x.cat !== c && x.parent !== c) return false; }
  if (r.member && r.member.trim()) { any = true; if (x.member !== r.member.trim()) return false; }
  if (r.noteHas && r.noteHas.trim()) { any = true; const ks = splitList(r.noteHas).map(k => k.toLowerCase()); const n = x.note.toLowerCase(); if (!ks.some(k => n.includes(k))) return false; }
  if (r.noteEmpty) { any = true; if (x.note) return false; }
  if (r.amounts && r.amounts.trim()) { any = true; const as = splitList(r.amounts).map(Number).filter(v => !isNaN(v)); if (!as.includes(x.amt)) return false; }
  if (r.before && r.before.trim()) { any = true; if (!(x.date < r.before.trim())) return false; }
  return any;
}
function buildImport() {
  const out = [], skipped = {};
  const skip = why => { skipped[why] = (skipped[why] || 0) + 1; };
  const rows = IMP.rows.slice(IMP.hi + 1);
  const map = IMP.map;
  for (const r of rows) {
    const get = f => map[f] != null && map[f] >= 0 ? String(r[map[f]] == null ? '' : r[map[f]]).trim() : '';
    const date = parseDateStr(get('date'));
    if (!date) { skip('日期無法辨識'); continue; }
    let amt = parseAmount(get('amount'));
    if (amt == null) { skip('金額無法辨識'); continue; }
    const typeRaw = get('type');
    let type = detectType(typeRaw, amt);
    if (!type) { skip(`類型「${typeRaw}」不支援`); continue; }
    amt = r2(Math.abs(amt));
    if (!amt) { skip('金額是 0'); continue; }
    const cur = get('currency').toUpperCase();
    let fx = '';
    if (!isTWD(cur)) {
      const rate = +IMP.rates[cur];
      if (!(rate > 0)) { skip(`${cur} 沒有填匯率`); continue; }
      fx = `${cur} ${amt.toLocaleString('zh-TW')}`; amt = Math.round(amt * rate);
    }
    let refund = false;
    if (type === 'refund') { type = 'expense'; refund = true; }
    let acc = get('account'), to = get('to');
    if (type === 'transfer') {
      if (!to) { const parts = acc.split(/\s*(?:→|->|=>|＞|>|⇒)\s*/); if (parts.length === 2) { acc = parts[0].trim(); to = parts[1].trim(); } }
      if (!acc && !to) { skip('轉帳缺少帳戶'); continue; }
      if (!to) to = MISSING_ACC; if (!acc) acc = MISSING_ACC;
    }
    if (!acc) acc = '未指定帳戶';
    const main = get('category'), sub = get('sub');
    const cat = sub || main || '未分類';
    const x = { date, type, amt, acc, to, cat, parent: sub ? main : '', note: get('note'), member: get('member'), scope: 'per', target: cat };
    if (refund) { x.amt = -amt; x.note = ('退款 ' + x.note).trim(); }
    if (fx) x.note = (x.note + `（${fx}）`).trim();
    const sc = get('scope');
    if (type !== 'transfer') {
      if (/工作室|公|biz|business/i.test(sc)) x.scope = 'biz';
      else if (/個人|私|per|personal/i.test(sc)) x.scope = 'per';
      else { const ri = S.rules.findIndex(rl => ruleMatch(rl, x)); if (ri >= 0) { const rl = S.rules[ri]; x.rule = ri; x.scope = rl.scope; x.line = rl.scope === 'biz' && lineIdx.has(rl.line) ? rl.line : ''; x.target = (rl.target || '').trim() || cat; } }
      if (x.scope === 'biz' && !x.line) x.line = (S.lines[0] || {}).id || '';
    }
    out.push(x);
  }
  const key = (d, ty, a, an, n) => [d, ty, a, an, n].join('|');
  const existing = new Set(S.txns.map(t => key(t.date, t.type, r2(t.amount), accName(t.acc), t.note || '')));
  let dup = 0; for (const x of out) { x.dup = existing.has(key(x.date, x.type, x.amt, x.acc, x.note)); if (x.dup) dup++; }
  return { out, skipped, dup };
}
function viewImport() {
  const wrap = h('div', { class: 'stack' });
  if (IMP.done) {
    const d = IMP.done; const bal = balances();
    const inputs = [];
    wrap.append(h('section', { class: 'card' },
      h('h2', { text: `✅ 已匯入 ${d.n} 筆` }),
      h('p', { class: 'note', text: '最後一步：把每個帳戶校正成「現在實際的餘額」（看銀行 App、卡片帳單、錢包）。App 會自動回推起始餘額，之後的餘額就會對得上。不知道的可以先空著。' }),
      h('div', {}, d.accIds.filter(id => accMap.has(id)).map(id => {
        const a = accMap.get(id); const inp = h('input', { type: 'number', inputmode: 'decimal', placeholder: `目前算出 ${r2(bal.get(id) || 0)}` });
        inputs.push([a, inp]);
        return h('label', { class: 'field' }, h('span', { text: `${ACC_EMOJI[a.type]} ${a.name}（App 算出 ${money(bal.get(id) || 0)}）` }), inp);
      })),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary', onclick: () => {
          const b2 = balances(); let n = 0;
          for (const [a, inp] of inputs) if (inp.value !== '') { a.initial = r2((+a.initial || 0) + (+inp.value - (b2.get(a.id) || 0))); n++; }
          save(); toast(n ? `已校正 ${n} 個帳戶` : '沒有填任何帳戶'); IMP.done = null; U.page = null; U.tab = 'home'; render();
        }, text: '套用並回到記帳本' }),
        h('button', { class: 'btn', onclick: () => { IMP.done = null; U.page = null; U.tab = 'home'; render(); }, text: '稍後再校正' }))));
    const used = new Set(S.txns.flatMap(t => [t.acc, t.to]));
    const unused = S.accounts.filter(a => !used.has(a.id) && !(+a.initial) && !S.recurring.some(r => r.acc === a.id || r.to === a.id || r.ven === a.id) && !S.annual.some(x => x.acc === a.id) && !S.holdings.some(x => x.pay === a.id));
    if (unused.length) wrap.append(h('section', { class: 'card' },
      h('h2', { text: '沒用到的帳戶' }),
      h('p', { class: 'note small', style: { marginTop: 0 }, text: `${unused.map(a => a.name).join('、')} 沒有任何記錄，可能是 App 一開始內建的範例帳戶。` }),
      h('button', { class: 'btn block', onclick: () => { if (!confirm(`刪除 ${unused.map(a => a.name).join('、')}？`)) return; const ids = new Set(unused.map(a => a.id)); S.accounts = S.accounts.filter(a => !ids.has(a.id)); save(); render({ keep: true }); toast(`已刪除 ${ids.size} 個帳戶`); }, text: '刪除這些帳戶' })));
    return wrap;
  }
  const file = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    if (/\.(xlsx?|numbers)$/i.test(f.name)) return toast('這是試算表檔，請在 Money+ 選擇匯出 CSV');
    try {
      const rows = parseCSV(await readText(f));
      if (rows.length < 2) throw new Error('檔案裡沒有資料');
      IMP.name = f.name; IMP.rows = rows; IMP.hi = findHeader(rows); IMP.header = rows[IMP.hi]; IMP.map = guessMapping(IMP.header); IMP.accMap = {};
      IMP.rates = guessRates(rows, IMP.hi);
      render({ stay: true });
    } catch (err) { toast('讀取失敗：' + err.message); }
  } });
  wrap.append(h('section', { class: 'card' },
    h('h2', { text: '1. 選擇 Money+ 匯出的 CSV' }),
    h('p', { class: 'note', text: '在 Money+ 把帳單匯出成 CSV，存到「檔案」，再從這裡選。每筆會依下面的規則自動分成工作室或個人，匯入後還能在明細裡用「選取多筆」修正，也可以整批撤銷。' }),
    h('button', { class: 'btn primary block', onclick: () => file.click(), text: IMP.name ? `📄 ${IMP.name}（重新選擇）` : '📂 選擇 CSV 檔' }), file));

  if (IMP.rows) {
    const header = IMP.header;
    const sample = IMP.rows.slice(IMP.hi + 1, IMP.hi + 4);
    const colOpts = cur => [h('option', { value: '-1', text: '（沒有這欄）' }), ...header.map((c, i) => h('option', { value: String(i), selected: cur === i ? true : null, text: `${c || '第' + (i + 1) + '欄'}${sample[0] && sample[0][i] ? '：' + String(sample[0][i]).slice(0, 14) : ''}` }))];
    const missing = FIELDS.filter(([k, , req]) => req && IMP.map[k] == null).map(([, l]) => l);
    const showMap = IMP.showMap || missing.length;
    const mapped = FIELDS.filter(([k]) => IMP.map[k] != null).map(([k, l]) => `${l.replace(/（.*）/, '')} ← ${header[IMP.map[k]]}`);
    wrap.append(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { style: { margin: 0 }, text: '2. 欄位對應' }), missing.length ? null : h('button', { class: 'link', onclick: () => { IMP.showMap = !IMP.showMap; render({ keep: true }); }, text: showMap ? '收起' : '修改' })),
      h('p', { class: 'note small', text: `共 ${IMP.rows.length - IMP.hi - 1} 列。` + (missing.length ? '有欄位沒對應到，請手動選。' : `已自動對應：${mapped.join('、')}`) }),
      !showMap ? null : FIELDS.map(([k, label, req]) => h('label', { class: 'field' }, h('span', { text: label + (req ? ' *' : '') }),
        h('select', { onchange: e => { const v = +e.target.value; if (v < 0) delete IMP.map[k]; else IMP.map[k] = v; render({ keep: true }); } }, colOpts(IMP.map[k])))),
      !showMap ? null : h('div', { class: 'tbl-wrap' }, h('table', { class: 'mini-table' }, h('thead', {}, h('tr', {}, header.map(c => h('th', { text: c })))), h('tbody', {}, sample.map(r => h('tr', {}, header.map((_, i) => h('td', { text: r[i] || '' }))))))))) ;

    if (missing.length) { wrap.append(rulesCard(null), h('div', { class: 'banner' }, '⚠️ ', `還缺：${missing.join('、')}`)); return wrap; }

    const curCol = IMP.map.currency;
    if (curCol != null) {
      const curs = [...new Set(IMP.rows.slice(IMP.hi + 1).map(r => String(r[curCol] || '').trim().toUpperCase()).filter(c => !isTWD(c)))];
      if (curs.length) wrap.append(h('section', { class: 'card' },
        h('h2', { text: '外幣匯率' }),
        h('p', { class: 'note small', style: { marginTop: 0 }, text: '有外幣的記錄會換算成台幣，原本的外幣金額會寫在備註裡。' + (curs.some(c => IMP.rates[c]) ? '已經從 Money+ 的匯出統計算出它用的匯率，不對可以改。' : '') }),
        curs.map(c => h('label', { class: 'field' }, h('span', { text: `1 ${c} ＝ 幾元台幣` }),
          h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: IMP.rates[c] || '', placeholder: '例如 0.21', onchange: e => { IMP.rates[c] = +e.target.value; render({ keep: true }); } })))));
    }
    const res = buildImport();
    wrap.append(rulesCard(res));
    const accNames = [...new Set(res.out.flatMap(x => x.type === 'transfer' ? [x.acc, x.to] : [x.acc]))];
    wrap.append(h('section', { class: 'card' },
      h('h2', { text: '4. 帳戶對應' }),
      h('p', { class: 'note small', style: { marginTop: 0 }, text: '同名的會自動對到現有帳戶，其他會新增。' }),
      accNames.map(n => {
        const low = x => x.toLowerCase().replace(/\s/g, '');
        const exist = S.accounts.find(a => a.name === n) || S.accounts.find(a => !a.archived && low(n).length >= 2 && low(a.name).includes(low(n)));
        if (IMP.accMap[n] == null) IMP.accMap[n] = exist && n !== MISSING_ACC ? exist.id : 'new';
        return h('label', { class: 'field' }, h('span', { text: n }),
          h('select', { onchange: e => { IMP.accMap[n] = e.target.value; } },
            h('option', { value: 'new', selected: IMP.accMap[n] === 'new' ? true : null, text: `＋ 新增「${n}」（${ACC_TYPES[guessAccType(n)]}）` }),
            liveAccounts().map(a => h('option', { value: a.id, selected: IMP.accMap[n] === a.id ? true : null, text: `對到：${a.name}` }))));
      })));

    // preview buckets
    const buckets = new Map();
    for (const x of res.out) { if (IMP.skipDup && x.dup) continue; const k = x.type === 'transfer' ? 'tr' : `${x.scope}|${x.line || ''}|${x.type}|${x.target}`; const b = buckets.get(k) || { scope: x.scope, line: x.line, type: x.type, target: x.target, n: 0, sum: 0 }; b.n++; b.sum += x.amt; buckets.set(k, b); }
    const list = [...buckets.values()].sort((a, b) => (a.type === 'transfer') - (b.type === 'transfer') || a.scope.localeCompare(b.scope) || String(a.line).localeCompare(String(b.line)) || a.type.localeCompare(b.type) || b.sum - a.sum);
    const n = res.out.filter(x => !(IMP.skipDup && x.dup)).length;
    const dates = res.out.map(x => x.date).sort();
    const bizSum = res.out.filter(x => x.scope === 'biz' && x.type !== 'transfer' && !(IMP.skipDup && x.dup));
    wrap.append(h('section', { class: 'card' },
      h('h2', { text: '5. 預覽' }),
      h('p', { class: 'note', style: { marginTop: 0 } }, `可匯入 ${n} 筆（${dates[0] || '—'} ～ ${dates[dates.length - 1] || '—'}），其中工作室 ${bizSum.length} 筆。`,
        Object.keys(res.skipped).length ? h('span', { class: 'alert', text: ` 略過：${Object.entries(res.skipped).map(([k, v]) => `${k} ${v} 筆`).join('、')}。` }) : null),
      res.dup ? h('label', { class: 'li', style: { padding: '6px 0' } }, h('input', { type: 'checkbox', checked: IMP.skipDup, onchange: e => { IMP.skipDup = e.target.checked; render({ keep: true }); } }), h('span', { class: 'grow', text: `略過 ${res.dup} 筆看起來已經存在的記錄` })) : null,
      h('div', { class: 'tbl-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['歸屬', '匯入後類別', '筆數', '金額'].map(x => h('th', { text: x })))),
        h('tbody', {}, list.map(b => h('tr', {},
          h('td', {}, b.type === 'transfer' ? h('span', { class: 'scope-mini' }, h('span', { class: 'dot tr' }), '轉帳') : h('span', { class: 'scope-mini' }, h('span', { class: 'dot ' + b.scope }), `${b.scope === 'biz' && multiLine() ? lineName(b.line) : SCOPE[b.scope]}${KIND[b.type]}`)),
          h('td', { text: b.type === 'transfer' ? '—' : b.target }), h('td', { text: String(b.n) }), h('td', { text: money(b.sum) })))))),
      h('button', { class: 'btn primary block', style: { marginTop: '12px' }, disabled: n ? null : true, onclick: () => doImport(res), text: `匯入 ${n} 筆` })));
  }
  if (S.imports.length) wrap.append(h('section', { class: 'card' },
    h('h2', { text: '匯入紀錄' }),
    h('div', {}, S.imports.slice().reverse().map(im => h('div', { class: 'acc-row' },
      h('span', { class: 'grow' }, h('div', { class: 'ellip', text: im.file || '匯入' }), h('div', { class: 'small muted', text: `${new Date(im.at).toLocaleString('zh-TW')}，${im.count} 筆` })),
      h('button', { class: 'btn sm danger', onclick: () => undoImport(im), text: '撤銷' }))))));
  return wrap;
}
function ruleText(r) {
  const c = [];
  if (r.kind) c.push(r.kind === 'income' ? '收入' : '支出'); if (r.cat) c.push(`類別「${r.cat}」`); if (r.noteHas) c.push(`備註含「${r.noteHas}」`); if (r.noteEmpty) c.push('沒備註');
  if (r.amounts) c.push(`金額 ${r.amounts}`); if (r.before) c.push(`${r.before} 以前`); if (r.member) c.push(`成員「${r.member}」`);
  const ln = r.scope === 'biz' && multiLine() && lineIdx.has(r.line) ? '・' + lineName(r.line) : '';
  return `${c.join(' 且 ') || '（沒有條件，不會生效）'} → ${SCOPE[r.scope]}${ln}${r.target ? '・' + r.target : '（類別不變）'}`;
}
function rulesCard(res) {
  const hits = {}; let fallback = 0;
  if (res) for (const x of res.out) { if (x.type === 'transfer') continue; if (x.rule != null) hits[x.rule] = (hits[x.rule] || 0) + 1; else fallback++; }
  const card = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', { style: { margin: 0 }, text: '3. 公私規則' }), h('button', { class: 'link', onclick: () => { IMP.showRules = !IMP.showRules; render({ keep: true }); }, text: IMP.showRules ? '收起' : '編輯規則' })),
    h('p', { class: 'note small', text: '由上往下比對，第一條符合的就採用。都不符合的算「個人」，類別沿用 Money+ 的。規則會記住，下次匯入照用。' }));
  if (!IMP.showRules) {
    card.append(h('div', {}, S.rules.map((r, i) => h('div', { class: 'acc-row', style: { alignItems: 'flex-start' } },
      h('span', { class: 'dot ' + r.scope, style: { marginTop: '6px' } }),
      h('span', { class: 'grow small', text: ruleText(r) }),
      res ? h('span', { class: 'small muted tnum', text: `${hits[i] || 0} 筆` }) : null)),
      res ? h('div', { class: 'acc-row' }, h('span', { class: 'dot per' }), h('span', { class: 'grow small muted', text: '其他 → 個人（類別不變）' }), h('span', { class: 'small muted tnum', text: `${fallback} 筆` })) : null));
    return card;
  }
  S.rules.forEach((r, i) => {
    const upd = (k, v) => { r[k] = v; save(); render({ keep: true }); };
    const inp = (k, ph, type) => h('input', { type: type || 'text', value: r[k] || '', placeholder: ph, onchange: e => upd(k, e.target.value) });
    card.append(h('div', { class: 'rule' },
      h('div', { class: 'small muted', style: { marginBottom: '6px', display: 'flex', justifyContent: 'space-between' } }, `規則 ${i + 1}`,
        h('span', {},
          h('button', { class: 'link', style: { marginRight: '12px' }, onclick: () => { if (i) { [S.rules[i - 1], S.rules[i]] = [S.rules[i], S.rules[i - 1]]; save(); render({ keep: true }); } }, text: '↑' }),
          h('button', { class: 'link', style: { color: 'var(--danger)' }, onclick: () => { S.rules.splice(i, 1); save(); render({ keep: true }); }, text: '刪除' }))),
      h('div', { class: 'fgrid' },
        h('label', { class: 'field' }, h('span', { text: '收支' }), h('select', { onchange: e => upd('kind', e.target.value) }, [['', '支出和收入'], ['expense', '只看支出'], ['income', '只看收入']].map(([v, l]) => h('option', { value: v, selected: (r.kind || '') === v ? true : null, text: l })))),
        h('label', { class: 'field' }, h('span', { text: 'Money+ 類別是' }), inp('cat', '例如 卡牌牌')),
        h('label', { class: 'field' }, h('span', { text: '備註包含（逗號分隔）' }), inp('noteHas', '例如 clove, jtcc')),
        h('label', { class: 'field' }, h('span', { text: '金額是（逗號分隔）' }), inp('amounts', '例如 60, 120')),
        h('label', { class: 'field' }, h('span', { text: '日期早於' }), inp('before', '', 'date')),
        h('label', { class: 'field' }, h('span', { text: '成員是' }), inp('member', '例如 工作室')),
        h('label', { class: 'field', style: { flexDirection: 'row', alignItems: 'center', gap: '8px', paddingTop: '18px' } }, h('input', { type: 'checkbox', checked: r.noteEmpty, onchange: e => upd('noteEmpty', e.target.checked) }), h('span', { text: '備註是空的' }))),
      h('div', { class: 'rule-res' }, h('span', { text: '→' }),
        seg([['biz', '工作室', 'biz'], ['per', '個人', 'per']], r.scope, v => upd('scope', v), 'scope'),
        r.scope === 'biz' && multiLine() ? h('select', { style: { width: 'auto' }, onchange: e => upd('line', e.target.value) }, S.lines.map(l => h('option', { value: l.id, selected: (r.line || S.lines[0].id) === l.id ? true : null, text: `${l.emoji} ${l.name}` }))) : null,
        h('input', { value: r.target || '', placeholder: '類別（空白＝沿用原類別）', onchange: e => upd('target', e.target.value) }))));
  });
  card.append(h('div', { class: 'row-btns' },
    h('button', { class: 'btn sm', onclick: () => { S.rules.push(rule({ line: (S.lines[0] || {}).id || '' })); save(); render({ keep: true }); }, text: '＋ 新增規則' }),
    h('button', { class: 'btn sm', onclick: () => { if (confirm('恢復成預設規則？')) { S.rules = defaultRules(); save(); render({ keep: true }); } }, text: '恢復預設' })));
  return card;
}
function doImport(res) {
  snapshot('匯入 Money+ 前');
  const batch = uid();
  const accIds = {}; const createdAcc = [], createdCat = [];
  const names = [...new Set(res.out.flatMap(x => x.type === 'transfer' ? [x.acc, x.to] : [x.acc]))];
  for (const name of names) {
    const sel = IMP.accMap[name];
    if (sel && sel !== 'new' && accMap.has(sel)) accIds[name] = sel;
    else { const miss = name === MISSING_ACC; const a = { id: uid(), name, type: miss ? 'other' : guessAccType(name), initial: 0, order: S.accounts.length, archived: miss, closeDay: null, exclude: miss, owner: 'per' }; S.accounts.push(a); accIds[name] = a.id; createdAcc.push(a.id); }
  }
  const ck = (s, k, n) => `${s}|${k}|${n}`;
  const catIdx = new Map(S.categories.map(c => [ck(c.scope, c.kind, c.name), c.id]));
  let n = 0; const base = Date.now();
  for (const x of res.out) {
    if (IMP.skipDup && x.dup) continue;
    let cat = null;
    if (x.type !== 'transfer') {
      const key = ck(x.scope, x.type, x.target); cat = catIdx.get(key);
      if (!cat) { const c = { id: uid(), scope: x.scope, kind: x.type, emoji: guessEmoji(x.target, x.scope, x.type), name: x.target, order: sortedCats(x.scope, x.type, true).length, archived: false }; S.categories.push(c); catIdx.set(key, c.id); cat = c.id; createdCat.push(c.id); reindex(); }
    }
    const tx = { id: uid(), type: x.type, amount: x.amt, acc: accIds[x.acc], to: x.type === 'transfer' ? accIds[x.to] : null, cat, note: x.note, date: x.date, created: base + n, batch, rec: null };
    if (x.type !== 'transfer' && x.scope === 'biz' && x.line) tx.line = x.line;
    S.txns.push(tx);
    n++;
  }
  S.imports.push({ id: batch, at: Date.now(), file: IMP.name, count: n, createdAcc, createdCat, ed: 1 });
  save(); requestPersist();
  IMP.done = { batch, n, accIds: [...new Set(Object.values(accIds))] };
  IMP.rows = null; IMP.name = null;
  render(); toast(`已匯入 ${n} 筆`);
}
/* 匯入後動過的記錄：手動或批次改過（ed），或後來才加上的照片、代墊、股票連結等（匯入時不會有這些） */
const touched = t => !!(t.ed || t.fix || t.hold || t.ven || t.noSettle || t.remindOf || t.inv || t.inst || t.order || t.orders || (t.photos && t.photos.length));
function undoImport(im) {
  const mine = S.txns.filter(t => t.batch === im.id), keep = mine.filter(touched), gone = mine.length - keep.length;
  if (!confirm(`撤銷「${im.file || '匯入'}」？會刪除這次匯入的 ${gone} 筆記錄。${keep.length ? `你改過的 ${keep.length} 筆會留下來。` : ''}${im.ed ? '' : '這次匯入比較早：更新 App 以前改過金額、類別、帳戶或備註的，認不出來，會一起刪。'}刪之前會先在手機留一份快照。`)) return;
  snapshot('撤銷匯入前');
  for (const t of keep) { t.batch = null; delete t.ed; }   // 留下來的變成一般記錄
  S.txns = S.txns.filter(t => t.batch !== im.id);
  const usedAcc = new Set([...S.txns.flatMap(t => [t.acc, t.to]), ...S.recurring.flatMap(r => [r.acc, r.to]), ...S.holdings.map(x => x.pay), ...S.annual.map(a => a.acc)]);
  const usedCat = new Set([...S.txns.map(t => t.cat), ...S.recurring.map(r => r.cat), ...S.holdings.map(x => x.cat), ...S.annual.map(a => a.cat)]);
  S.accounts = S.accounts.filter(a => !(im.createdAcc || []).includes(a.id) || usedAcc.has(a.id));
  S.categories = S.categories.filter(c => !(im.createdCat || []).includes(c.id) || usedCat.has(c.id));
  S.imports = S.imports.filter(x => x.id !== im.id);
  save(); render({ keep: true }); toast(keep.length ? `已撤銷，你改過的 ${keep.length} 筆留著` : '已撤銷');
}

/* ============ 手機裡的自動快照 ============
   每天第一次打開、還原、匯入、補算、清除之前，先把整份資料存一份在這支手機（IndexedDB 的 snap:*）。
   照片不另外複製：快照還原後，已經刪掉的照片不會回來。 */
const SNAP_KEEP = { daily: 7, other: 8 };
async function snapList() { const x = await idbGet('snap:index').catch(() => null); return Array.isArray(x) ? x : []; }
let snapQ = Promise.resolve();   // 一份一份存：同時存兩份會互相蓋掉清單
function snapshot(reason, daily, pre) {
  if (readOnly || !S) return Promise.resolve(null);
  const json = pre || JSON.stringify(S), n = pre ? JSON.parse(pre).txns.length : S.txns.length, at = Date.now(), key = 'snap:' + at + '-' + uid();   // 先同步存下現在的樣子：呼叫的地方接著就會改資料
  return snapQ = snapQ.then(() => snapWrite(key, json, { key, at, reason, n, daily: !!daily }));
}
async function snapWrite(key, json, item) {
  try {
    await idbSet(key, json);
    const idx = [item, ...(await snapList())];
    const keep = [], drop = []; let d = 0, o = 0;
    for (const x of idx) ((x.daily ? ++d <= SNAP_KEEP.daily : ++o <= SNAP_KEEP.other) ? keep : drop).push(x);
    await idbSet('snap:index', keep);
    for (const x of drop) await idbDel(x.key).catch(() => {});
    return key;
  } catch (e) { console.warn('snapshot', e); return null; }
}
async function dailySnapshot(pre) {
  if (readOnly || !S || !S.txns.length) return;
  const td = todayStr(), idx = await snapList();
  if (!idx.some(x => x.daily && ds(new Date(x.at)) === td)) await snapshot('每天自動', true, pre);
}
const keepLock = next => { next.settings.lock = (S && S.settings.lock) || null; return next; };   // App 鎖跟著這支手機走：還原舊資料不會把舊密碼帶回來（不然忘記密碼的人還原後又被鎖住）
async function restoreSnapshot(x) {
  const raw = await idbGet(x.key).catch(() => null);
  if (!raw) return toast('這份快照讀不到了');
  const st = JSON.parse(raw);
  if (!confirm(`還原成 ${new Date(x.at).toLocaleString('zh-TW')} 的快照（${st.txns.length} 筆記錄）？目前的資料會先另存一份快照，之後還可以改回來。`)) return;
  await snapshot('還原快照前');
  abNewSlot();
  S = keepMail(keepLock(migrate(st))); reindex(); await flush(); render(); toast('已還原快照');
}
async function snapCard() {
  const idx = await snapList();
  const box = h('section', { class: 'card' },
    h('h2', { text: '手機裡的自動快照' }),
    h('p', { class: 'note', text: '每天第一次打開 App，以及還原、匯入、補算、清除資料之前，會自動在這支手機留一份快照。手機壞掉或 App 被刪掉時快照也會不見，所以還是要記得備份。' }));
  if (!idx.length) box.append(h('div', { class: 'small muted', text: '還沒有快照。' }));
  else box.append(h('div', { class: 'list' }, idx.map(x => h('div', { class: 'li' },
    h('span', { class: 'grow' }, h('div', { text: new Date(x.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '　' + x.reason }), h('div', { class: 'small muted', text: `${x.n} 筆記錄` })),
    h('button', { class: 'btn sm', onclick: () => restoreSnapshot(x), text: '還原' }),
    h('button', { class: 'btn sm danger', 'aria-label': '刪除這份快照', onclick: async () => {
      if (!confirm('刪除這份快照？')) return;
      await idbDel(x.key).catch(() => {}); await idbSet('snap:index', (await snapList()).filter(y => y.key !== x.key)); render({ keep: true });
    }, text: '刪除' })))));
  return box;
}
/* 列出 IndexedDB 的 key；清除資料時用來保留快照 */
function idbKeys() {
  return idbRetry((db, ok, bad) => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => ok(q.result || []); q.onerror = () => bad(q.error); });
}
async function idbClearExcept(keepPrefixes) {
  const keys = await idbKeys();
  for (const k of keys) if (!keepPrefixes.some(p => String(k).startsWith(p))) await idbDel(k);
}

