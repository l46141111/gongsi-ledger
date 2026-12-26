/* ============ 介面圖示（Phosphor Icons，MIT；on 開頭的是選到時的實心版） ============ */
const ICONS = {
  book: '<path d="M184,112a8,8,0,0,1-8,8H112a8,8,0,0,1,0-16h64A8,8,0,0,1,184,112Zm-8,24H112a8,8,0,0,0,0,16h64a8,8,0,0,0,0-16Zm48-88V208a16,16,0,0,1-16,16H48a16,16,0,0,1-16-16V48A16,16,0,0,1,48,32H208A16,16,0,0,1,224,48ZM48,208H72V48H48Zm160,0V48H88V208H208Z"/>',
  wallet: '<path d="M216,64H56a8,8,0,0,1,0-16H192a8,8,0,0,0,0-16H56A24,24,0,0,0,32,56V184a24,24,0,0,0,24,24H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64Zm0,128H56a8,8,0,0,1-8-8V78.63A23.84,23.84,0,0,0,56,80H216Zm-48-60a12,12,0,1,1,12,12A12,12,0,0,1,168,132Z"/>',
  chart: '<path d="M128,24a8,8,0,0,0-8,8V88a8,8,0,0,0,8,8,32,32,0,1,1-27.72,16,8,8,0,0,0-2.93-10.93l-48.5-28A8,8,0,0,0,37.92,76,104,104,0,1,0,128,24ZM48.09,91.1,83,111.26A48.09,48.09,0,0,0,80,128c0,1.53.08,3,.22,4.52L41.28,143A88.16,88.16,0,0,1,48.09,91.1Zm-2.67,67.31,39-10.44A48.1,48.1,0,0,0,120,175.32v40.31A88.2,88.2,0,0,1,45.42,158.41ZM136,215.63V175.32a48,48,0,0,0,0-94.65V40.36a88,88,0,0,1,0,175.27Z"/>',
  more: '<path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm12-88a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm44,0a12,12,0,1,1-12-12A12,12,0,0,1,184,128Zm-88,0a12,12,0,1,1-12-12A12,12,0,0,1,96,128Z"/>',
  eye: '<path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z"/>',
  eyeoff: '<path d="M53.92,34.62A8,8,0,1,0,42.08,45.38L61.32,66.55C25,88.84,9.38,123.2,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208a127.11,127.11,0,0,0,52.07-10.83l22,24.21a8,8,0,1,0,11.84-10.76Zm47.33,75.84,41.67,45.85a32,32,0,0,1-41.67-45.85ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.16,133.16,0,0,1,25,128c4.69-8.79,19.66-33.39,47.35-49.38l18,19.75a48,48,0,0,0,63.66,70l14.73,16.2A112,112,0,0,1,128,192Zm6-95.43a8,8,0,0,1,3-15.72,48.16,48.16,0,0,1,38.77,42.64,8,8,0,0,1-7.22,8.71,6.39,6.39,0,0,1-.75,0,8,8,0,0,1-8-7.26A32.09,32.09,0,0,0,134,96.57Zm113.28,34.69c-.42.94-10.55,23.37-33.36,43.8a8,8,0,1,1-10.67-11.92A132.77,132.77,0,0,0,231.05,128a133.15,133.15,0,0,0-23.12-30.77C185.67,75.19,158.78,64,128,64a118.37,118.37,0,0,0-19.36,1.57A8,8,0,1,1,106,49.79,134,134,0,0,1,128,48c34.88,0,66.57,13.26,91.66,38.35,18.83,18.83,27.3,37.62,27.65,38.41A8,8,0,0,1,247.31,131.26Z"/>',
  left: '<path d="M168.49,199.51a12,12,0,0,1-17,17l-80-80a12,12,0,0,1,0-17l80-80a12,12,0,0,1,17,17L97,128Z"/>',
  right: '<path d="M184.49,136.49l-80,80a12,12,0,0,1-17-17L159,128,87.51,56.49a12,12,0,1,1,17-17l80,80A12,12,0,0,1,184.49,136.49Z"/>',
  plus: '<path d="M228,128a12,12,0,0,1-12,12H140v76a12,12,0,0,1-24,0V140H40a12,12,0,0,1,0-24h76V40a12,12,0,0,1,24,0v76h76A12,12,0,0,1,228,128Z"/>',
  trash: '<path d="M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z"/>',
  arrow: '<path d="M224.49,136.49l-72,72a12,12,0,0,1-17-17L187,140H40a12,12,0,0,1,0-24H187L135.51,64.48a12,12,0,0,1,17-17l72,72A12,12,0,0,1,224.49,136.49Z"/>',
  on_book: '<path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM80,208H48V48H80Zm96-56H112a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Zm0-32H112a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Z"/>',
  on_wallet: '<path d="M216,64H56a8,8,0,0,1,0-16H192a8,8,0,0,0,0-16H56A24,24,0,0,0,32,56V184a24,24,0,0,0,24,24H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64Zm-36,80a12,12,0,1,1,12-12A12,12,0,0,1,180,144Z"/>',
  on_chart: '<path d="M120,161.94v65.34a4,4,0,0,1-4.46,4,104.28,104.28,0,0,1-84-64.5,4,4,0,0,1,2.69-5.34L97.32,144.5a4,4,0,0,1,4.35,1.66,32.25,32.25,0,0,0,15.59,12A4,4,0,0,1,120,161.94ZM128.06,24A8,8,0,0,0,120,32V88a7.94,7.94,0,0,0,7.87,8,32,32,0,0,1,10.86,62.15,4,4,0,0,0-2.73,3.79v65.34a4,4,0,0,0,4.45,4A104,104,0,0,0,128.06,24Zm-32,101.49a32,32,0,0,1,4.15-13.42l0-.07a8,8,0,0,0-.57-8.87A8.36,8.36,0,0,0,97.18,101L48.85,73.06A8,8,0,0,0,37.92,76,104.12,104.12,0,0,0,25,142.68,4,4,0,0,0,30,146L93.22,129A3.94,3.94,0,0,0,96.1,125.49Z"/>',
  on_more: '<path d="M128,24A104,104,0,1,0,232,128,104.13,104.13,0,0,0,128,24ZM84,140a12,12,0,1,1,12-12A12,12,0,0,1,84,140Zm44,0a12,12,0,1,1,12-12A12,12,0,0,1,128,140Zm44,0a12,12,0,1,1,12-12A12,12,0,0,1,172,140Z"/>',
};
function icon(name) {
  const s = sv('svg', { viewBox: '0 0 256 256', fill: 'currentColor', 'aria-hidden': 'true' });
  s.innerHTML = ICONS[name];
  return s;
}
const numSpan = v => h('span', { class: 'num', text: String(v) });
function periodLabelNode(p) {
  return p.mode === 'year' ? h('span', {}, numSpan(p.y), ' 年') : h('span', {}, numSpan(p.y), ' 年 ', numSpan(p.m), ' 月');
}
function renderTop() {
  const t = $('#topbar');
  if (U.page) {
    t.replaceChildren(h('div', { class: 'top-row' },
      h('button', { class: 'icon-btn', 'aria-label': '返回', onclick: () => { U.page = null; render(); } }, icon('left')),
      h('div', { class: 'top-title', text: PAGE_TITLES[U.page] || '' })));
    return;
  }
  const TITLES = { home: '記帳本', wallet: '錢包', charts: '圖表分析', settings: '更多' };
  const eye = h('button', { class: 'icon-btn', 'aria-label': S.settings.hide ? '顯示金額' : '隱藏金額', title: S.settings.hide ? '顯示金額' : '隱藏金額', onclick: () => { S.settings.hide = !S.settings.hide; save(); render({ keep: true }); } }, icon(S.settings.hide ? 'eyeoff' : 'eye'));
  const row1 = h('div', { class: 'top-row' },
    h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, h('i'), h('i')), h('b', { text: TITLES[U.tab] || '公私分明' })), eye);
  let row2 = null;
  const ct = U.chartTab || 'exp';
  if (U.tab === 'home' || (U.tab === 'charts' && ct !== 'year')) {
    const p = U.period;
    row2 = h('div', { class: 'period' },
      seg([['month', '月'], ['year', '年']], p.mode, v => { p.mode = v; U.f.day = null; if (U.listMode === 'cal' && v === 'year') U.listMode = 'list'; render(); }),
      h('button', { class: 'icon-btn', 'aria-label': '上一期', onclick: () => shiftPeriod(-1) }, icon('left')),
      h('div', { class: 'label' }, periodLabelNode(p), (S.settings.monthStart || 1) > 1 ? h('div', { class: 'small muted', style: { fontWeight: 400 }, text: rangeLabel(periodRange(p)) }) : null),
      h('button', { class: 'icon-btn', 'aria-label': '下一期', onclick: () => shiftPeriod(1) }, icon('right')),
      h('button', { class: 'btn sm', onclick: () => { const f = fiscalOf(todayStr()); p.y = f.y; p.m = f.m; U.f.day = null; render(); }, text: '本期' }));
  } else if (U.tab === 'charts') {
    row2 = h('div', { class: 'period' },
      h('button', { class: 'icon-btn', 'aria-label': '上一年', onclick: () => { U.year--; render(); } }, icon('left')),
      h('div', { class: 'label' }, numSpan(U.year), ' 年度總帳'),
      h('button', { class: 'icon-btn', 'aria-label': '下一年', onclick: () => { U.year++; render(); } }, icon('right')));
  }
  t.replaceChildren(row1, row2 || '');
}
const now = () => new Date();
function shiftPeriod(d) {
  const p = U.period;
  if (p.mode === 'year') p.y += d;
  else { p.m += d; if (p.m > 12) { p.m = 1; p.y++; } if (p.m < 1) { p.m = 12; p.y--; } }
  U.f.day = null; render();
}
function renderTabs() {
  const tabs = [['home', '記帳本', 'book'], ['wallet', '錢包', 'wallet'], ['charts', '圖表分析', 'chart'], ['settings', '更多', 'more']];
  $('#tabs').replaceChildren(...tabs.map(([k, label, ic]) => h('button', {
    class: !U.page && U.tab === k ? 'on' : '', 'aria-current': !U.page && U.tab === k ? 'page' : null,
    onclick: () => { U.tab = k; U.page = null; U.select = null; render(); $('#view').scrollTop = 0; }
  }, h('span', { class: 'ti-wrap' }, icon(!U.page && U.tab === k ? 'on_' + ic : ic)), h('span', { text: label }))));
}
/* iOS 主畫面 App 的已知問題：鍵盤收起後畫面高度沒恢復，下面多一條黑帶、分頁列浮起來。
   鍵盤收起後若高度比之前小，就讓整個畫面重排一次，iOS 會重新量高度 */
(() => {
  const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (!standalone) return;
  let maxH = innerHeight, portrait = innerHeight > innerWidth;
  addEventListener('resize', () => { const p = innerHeight > innerWidth; if (p !== portrait) { portrait = p; maxH = innerHeight; } else maxH = Math.max(maxH, innerHeight); });
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file'; };
  const heal = () => {
    if (typing() || maxH - innerHeight <= 4) return;
    const keep = [...document.querySelectorAll('#view, .sheet-body, .ed-scroll')].map(el => [el, el.scrollTop]);
    document.body.style.display = 'none'; void document.body.offsetHeight; document.body.style.display = '';
    keep.forEach(([el, y]) => { el.scrollTop = y; });
  };
  document.addEventListener('focusout', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) setTimeout(heal, 160); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(heal, 250); });
})();
/* 不讓畫面被雙指或雙擊放大縮小（iOS 會忽略 user-scalable=no，所以擋掉手勢事件） */
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.scale !== undefined && e.scale !== 1) e.preventDefault(); }, { passive: false });
bindSwipe($('#view'));

/* ============ render ============ */
function render(o = {}) {
  reindex();
  if (U.tab === 'list') U.tab = 'home';
  if (U.tab === 'cash' || U.tab === 'year') { U.chartTab = U.tab; U.tab = 'charts'; }
  const y = $('#view').scrollTop;
  renderTop();
  const views = { stocks: viewStocks, lines: viewLines, home: viewHome, wallet: viewWallet, charts: viewCharts, annual: viewAnnual, settings: viewSettings, accounts: viewAccounts, categories: viewCategories, budget: viewBudget, recurring: viewRecurring, backup: viewBackup, templates: viewTemplates, orders: viewOrders };
  const key = U.page || U.tab;
  document.documentElement.classList.toggle('cm-intl', S.settings.colorMode === 'intl');
  $('#view').replaceChildren(views[key]());
  renderTabs();
  $('#fab').hidden = !!U.select;
  if (o.keep) $('#view').scrollTop = y; else if (!o.stay) $('#view').scrollTop = 0;
}

