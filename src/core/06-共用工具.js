/* ============ helpers ============ */
const SVGNS = 'http://www.w3.org/2000/svg';
const $ = (s, r = document) => r.querySelector(s);
const APP_VERSION = '2.18.0';   // 跟 sw.js 的 VERSION 一起改
/* 賣貨管道專用的類別圖示；其他類別用 emoji 對應的圖示 */
const CAT_ICONS = { kpp: GLYPHS.gavel, handoff: GLYPHS.handoff, meet: GLYPHS.users, myship: GLYPHS.store, c2c: GLYPHS.c2c };
const catSVG = k => glyphSVG(CAT_ICONS[k]);
const CAT_ICON_NAMES = { kpp: '卡拍拍', handoff: '轉交', meet: '面交', myship: '賣貨便', c2c: '匯款後店到店' };
function catGlyph(c, fallback = '❔') {
  if (c && c.icon && CAT_ICONS[c.icon]) { const g = document.createElement('span'); g.className = 'cg'; g.innerHTML = catSVG(c.icon); return g; }
  const e = c ? c.emoji : fallback, g = glyphText(String(e || ''));
  return g ? g[0] : document.createTextNode(e);
}
/* 列表左邊的圖示：工作室藍色方形、個人橘色圓形 */
const catTile = (c, fallback) => h('span', { class: 'tile ' + (c ? c.scope : 'none') }, catGlyph(c, fallback));
const accTile = a => h('span', { class: 'acc-ic' + (a.owner === 'biz' ? ' biz' : '') }, ACC_EMOJI[a.type] || '👛');
/* 開頭是 emoji 的字換成圖示；下拉選單和 SVG 裡放不了圖，照原樣 */
function putText(el, v) {
  const s = String(v), g = el.tagName === 'OPTION' || el.namespaceURI === SVGNS ? null : glyphText(s);
  if (g) el.append(...g); else el.append(document.createTextNode(s));
}
function build(el, a, kids) {
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') putText(el, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    if (c instanceof Node) el.append(c); else putText(el, c);
  }
  return el;
}
// Optional children (cond ? node : null) are skipped everywhere, not printed as "null".
for (const m of ['append', 'prepend', 'replaceChildren']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...k) { return orig.apply(this, k.filter(c => c != null && c !== false)); };
}
const h = (tag, a, ...kids) => build(document.createElement(tag), a, kids);
const sv = (tag, a, ...kids) => build(document.createElementNS(SVGNS, tag), a, kids);
const pad = n => String(n).padStart(2, '0');
const ds = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ds(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const r2 = n => Math.round((+n || 0) * 100) / 100;
const ym = (y, m) => `${y}-${pad(m)}`;
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const clampDate = (y, m, d) => { while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`; };
const splitList = s => String(s || '').split(/[,，、;；]/).map(x => x.trim()).filter(Boolean);

const ACC_TYPES = { cash: '現金', bank: '銀行', credit: '信用卡', ewallet: '電子支付', stock: '股票投資', venture: '投資項目（借出、入股）', receivable: '應收款', payable: '應付款', other: '其他' };
const ACC_EMOJI = { cash: '💵', bank: '🏦', credit: '💳', ewallet: '📱', stock: '📈', venture: '🤝', receivable: '📥', payable: '📤', other: '👛' };
const SCOPE = { biz: '工作室', per: '個人' };
const KIND = { expense: '支出', income: '收入', transfer: '轉帳' };
const FREQ = { none: '不重複', weekly: '每週', monthly: '每月', yearly: '每年' };

