/* ============ helpers ============ */
const SVGNS = 'http://www.w3.org/2000/svg';
const $ = (s, r = document) => r.querySelector(s);
const APP_VERSION = '2.17.0';   // 跟 sw.js 的 VERSION 一起改
/* 自己畫的類別圖示（賣貨管道）；沒有的類別照舊用 emoji */
const CG_F = 'var(--cg-fill, rgba(37,125,224,.16))';
const CAT_ICONS = {
  // 卡拍拍：一張卡牌＋拍賣槌
  kpp: `<rect x="2.8" y="6.6" width="10.4" height="14.2" rx="2" transform="rotate(-8 8 13.7)" fill="${CG_F}"/>
        <path d="M8.2 11.2l1.6 2.6-1.6 2.6-1.6-2.6z"/>
        <g transform="translate(15.6 6.4) rotate(-45)"><rect x="-4.2" y="-1.9" width="8.4" height="3.8" rx="1.1" fill="var(--surface,#fff)"/><path d="M0 1.9v6.6"/></g>
        <path d="M15.2 21h6"/>`,
  // 轉交：包裹＋從一邊交到另一邊的箭頭
  handoff: `<path d="M3.5 9.5c2.5-5 14.5-5 17 0"/><path d="M20.5 9.5l.3-3.4M20.5 9.5l-3.3-.8"/>
        <rect x="7" y="11.5" width="10" height="8.5" rx="1.6" fill="${CG_F}"/><path d="M12 11.5v3.4M10.4 11.5h3.2"/>`,
  // 面交：兩個人碰面
  meet: `<circle cx="7.5" cy="7.5" r="2.7" fill="${CG_F}"/><circle cx="16.5" cy="7.5" r="2.7" fill="${CG_F}"/>
        <path d="M2.8 19.5v-1.2a4.7 4.7 0 0 1 9.4 0v1.2M11.8 19.5v-1.2a4.7 4.7 0 0 1 9.4 0v1.2"/>`,
  // 賣貨便：便利商店店面＋包裹
  myship: `<path d="M4.5 10.2V20h9"/><path d="M19.5 10.2V12"/>
        <path d="M3.2 10.2l1.6-5.2h14.4l1.6 5.2z" fill="${CG_F}"/><path d="M8 10.2V5M12 10.2V5M16 10.2V5"/>
        <path d="M7.4 20v-4.6h3.2V20"/>
        <rect x="13.4" y="14" width="7.6" height="6.4" rx="1.2" fill="var(--surface,#fff)"/><path d="M17.2 14v2.4"/>`,
  // 匯款後店到店：先匯款（錢幣）再寄到店
  c2c: `<circle cx="7.2" cy="7.2" r="4.4" fill="${CG_F}"/><path d="M8.6 5.6c-.4-.5-1-.7-1.6-.7-.9 0-1.6.5-1.6 1.2 0 1.6 3.4.8 3.4 2.4 0 .7-.7 1.2-1.7 1.2-.7 0-1.3-.3-1.7-.8M7.1 4.2v.7M7.1 9.9v.7"/>
        <path d="M11.8 4.6c3.6.2 5.8 2 6.4 5"/><path d="M18.2 9.6l1.2-2.6M18.2 9.6l-2.6-1"/>
        <path d="M12.6 15.2l1-3.4h7.2l1 3.4z" fill="${CG_F}"/><path d="M13.4 15.2V21h6.8v-5.8"/><path d="M15.6 21v-2.8h2.4V21"/>`,
};
const catSVG = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CAT_ICONS[k]}</svg>`;
const CAT_ICON_NAMES = { kpp: '卡拍拍', handoff: '轉交', meet: '面交', myship: '賣貨便', c2c: '匯款後店到店' };
function catGlyph(c, fallback = '❔') {
  if (c && c.icon && CAT_ICONS[c.icon]) { const g = document.createElement('span'); g.className = 'cg'; g.innerHTML = catSVG(c.icon); return g; }
  return document.createTextNode(c ? c.emoji : fallback);
}
function build(el, a, kids) {
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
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

