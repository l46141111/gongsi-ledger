/* ============ transaction row ============ */
/* 記錄向左滑出「刪除」；刪了可以按提示上的「復原」 */
const SW_W = 84;
let openSwipe = null, swipeState = null;
function closeSwipe() { if (!openSwipe) return; const r = openSwipe.querySelector('.txn'); if (r) r.style.transform = ''; openSwipe.classList.remove('open'); openSwipe = null; }
function deleteTxn(t) {
  const i = S.txns.findIndex(x => x.id === t.id); if (i < 0) return;
  const [gone] = S.txns.splice(i, 1); save(); closeSwipe(); render({ keep: true });
  const c = catMap.get(gone.cat);
  let undone = false;
  toastAction(`已刪除 ${gone.type === 'transfer' ? '轉帳' : (c ? c.name : '')} ${money(gone.amount)}`, '復原', () => { undone = true; S.txns.splice(Math.min(i, S.txns.length), 0, gone); save(); render({ keep: true }); });
  setTimeout(() => { if (!undone && gone.photos) delPhotos(gone.photos); }, 7000);
}
function bindSwipe(root) {
  root.addEventListener('touchstart', e => {
    const wrap = e.target.closest('.swipe');
    if (e.target.closest('.sw-del')) return;
    if (!wrap || U.select) { closeSwipe(); swipeState = null; return; }
    if (openSwipe && openSwipe !== wrap) closeSwipe();
    const p = e.touches[0];
    swipeState = { wrap, row: wrap.querySelector('.txn'), x0: p.clientX, y0: p.clientY, x: 0, mode: null, base: wrap.classList.contains('open') ? -SW_W : 0 };
  }, { passive: true });
  root.addEventListener('touchmove', e => {
    const s = swipeState; if (!s) return;
    const p = e.touches[0], dx = p.clientX - s.x0, dy = p.clientY - s.y0;
    if (!s.mode) { if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) s.mode = 'h'; else if (Math.abs(dy) > 8) s.mode = 'v'; }
    if (s.mode !== 'h') return;
    e.preventDefault();
    s.x = Math.max(-SW_W - 36, Math.min(0, s.base + dx));
    s.row.style.transition = 'none'; s.row.style.transform = `translateX(${s.x}px)`;
  }, { passive: false });
  const end = () => {
    const s = swipeState; swipeState = null; if (!s || s.mode !== 'h') return;
    s.row.style.transition = '';
    if (s.x < -SW_W / 2) { s.row.style.transform = `translateX(${-SW_W}px)`; s.wrap.classList.add('open'); openSwipe = s.wrap; }
    else { s.row.style.transform = ''; s.wrap.classList.remove('open'); if (openSwipe === s.wrap) openSwipe = null; }
    s.wrap.dataset.swiped = '1'; setTimeout(() => { delete s.wrap.dataset.swiped; }, 400);
  };
  root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
}
function txnRow(t, o = {}) {
  const c = t.type === 'transfer' ? null : catMap.get(t.cat);
  const scope = t.type === 'transfer' ? 'tr' : scopeOf(t);
  const title = t.type === 'transfer' ? '轉帳' : (c ? c.name : '（已刪除類別）');
  const accTxt = t.type === 'transfer' ? `${accName(t.acc)} → ${accName(t.to)}` : accName(t.acc);
  const sepId = t.type !== 'transfer' ? sepOf(t) : null;
  const inv = isInvest(t);
  const scopeLbl = scope === 'tr' ? null : sepId ? `另計・${accName(sepId).replace(/工作室$/, '')}` : inv ? '投資' : scope === 'biz' && multiLine() ? `工作室・${lineName(lineOf(t))}` : SCOPE[scope];
  const amtTxt = t.type === 'expense' ? money(-t.amount, { sign: t.amount < 0 }) : t.type === 'income' ? money(t.amount, { sign: true }) : money(t.amount);
  const sel = U.select;
  const row = h('button', {
    class: 'txn', onclick: e => {
      const w = e.currentTarget.parentElement;
      if (w && (w.dataset.swiped || w.classList.contains('open'))) { closeSwipe(); return; }
      if (openSwipe) { closeSwipe(); return; }
      if (sel) { sel.has(t.id) ? sel.delete(t.id) : sel.add(t.id); render({ keep: true }); }
      else openEditor(t);
    }
  },
    sel ? h('span', { class: 'chk' + (sel.has(t.id) ? ' on' : ''), text: sel.has(t.id) ? '✓' : '' }) : null,
    h('span', { class: 'ic ' + (scope === 'tr' ? '' : scope) }, t.type === 'transfer' ? '🔁' : catGlyph(c)),
    h('span', { class: 'grow' },
      h('div', { class: 'ellip' }, title, t.rec ? h('span', { class: 'muted small', text: ' ↻' }) : null, t.photos && t.photos.length ? h('span', { class: 'muted small', text: ` 📎${t.photos.length}` }) : null),
      h('div', { class: 'sub' },
        o.showDate ? h('span', { text: t.date.slice(5).replace('-', '/') }) : null,
        scopeLbl ? h('span', { class: 'sc' }, h('span', { class: 'dot ' + (sepId ? 'sep' : inv ? 'inv' : scope) }), scopeLbl) : null,
        t.note || t.hold ? h('span', { class: 'nt', text: [t.note, dcaLabel(t)].filter(Boolean).join(' ') }) : null)),
    h('span', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', minWidth: 0 } },
      h('span', { class: 'amt ' + (t.type === 'income' ? 'inc' : t.type === 'expense' ? (t.amount < 0 ? 'inc' : 'exp') : ''), text: amtTxt }),
      h('span', { class: 'acc', text: accTxt })));
  if (sel || o.noSwipe) return row;
  return h('div', { class: 'swipe' }, h('button', { class: 'sw-del', type: 'button', 'aria-label': '刪除這筆', onclick: () => deleteTxn(t) }, icon('trash'), h('span', { text: '刪除' })), row);
}

