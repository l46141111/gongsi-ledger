/* ============ icons (inline SVG, constant markup only) ============ */
const ICONS = {
  home: '<rect x="3" y="6.5" width="9.5" height="13" rx="2"/><rect x="12" y="4.5" width="9.5" height="13" rx="2" transform="rotate(9 16.75 11)"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="17.5" r="1.2" fill="currentColor" stroke="none"/>',
  year: '<path d="M5.5 19.5v-7M11 19.5V5M16.5 19.5v-10M3 19.5h18"/>',
  settings: '<path d="M4 7h9M18 7h2M4 17h3M12 17h8"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.2h9l1-12.2M10.2 10.5v5.5M13.8 10.5v5.5"/>',
  left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeoff: '<path d="M3.5 3.5l17 17M9.8 6.3A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.4 7.6C3.9 9.3 2.5 12 2.5 12s3.5 6 9.5 6c1.6 0 3-.4 4.2-1"/><path d="M10 10a2.8 2.8 0 0 0 4 4"/>',
  arrow: '<path d="M1.5 6h12M9.5 2l4 4-4 4"/>',
  cash: '<path d="M3 9c2.5-3 5.5 3 9 0s6.5-3 9 0M3 15.5c2.5-3 5.5 3 9 0s6.5-3 9 0"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M15.5 14.5h2.5"/>',
  chart: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/><path d="M12 4v4.6M19.4 15l-4.2-1.6"/>',
  more: '<circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>'
};
function icon(name, vb) {
  const s = sv('svg', { viewBox: vb || '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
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
  }, h('span', { class: 'ti-wrap' }, icon(ic)), h('span', { text: label }))));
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
$('#view').addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', $('#view').scrollTop > 4), { passive: true });

/* ============ render ============ */
function render(o = {}) {
  reindex();
  if (U.tab === 'list') U.tab = 'home';
  if (U.tab === 'cash' || U.tab === 'year') { U.chartTab = U.tab; U.tab = 'charts'; }
  const y = $('#view').scrollTop;
  renderTop();
  const views = { stocks: viewStocks, lines: viewLines, home: viewHome, wallet: viewWallet, charts: viewCharts, annual: viewAnnual, settings: viewSettings, accounts: viewAccounts, categories: viewCategories, budget: viewBudget, recurring: viewRecurring, import: viewImport, backup: viewBackup, templates: viewTemplates, orders: viewOrders, einv: viewEinv };
  const key = U.page || U.tab;
  document.body.classList.toggle('home', key === 'home' || key === 'wallet');
  if (key === 'home' || key === 'wallet') {   // 深色底帶延伸到標題列下方 150px（扣掉瀏海那段）
    const tb = $('#topbar'), safe = Math.max(0, parseFloat(getComputedStyle(tb).paddingTop) - 8);
    document.body.style.setProperty('--band-h', Math.max(0, 150 - (tb.offsetHeight - safe)) + 'px');
  }
  document.documentElement.classList.toggle('cm-intl', S.settings.colorMode === 'intl');
  $('#view').replaceChildren(views[key]());
  renderTabs();
  $('#fab').hidden = !!U.page || U.tab === 'settings' || !!U.select;
  if (o.keep) $('#view').scrollTop = y; else if (!o.stay) $('#view').scrollTop = 0;
}

