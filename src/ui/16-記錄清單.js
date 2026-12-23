/* ============ LIST ============ */
function filteredList(ignoreDay) {
  const f = U.f;
  const q = f.q.trim().toLowerCase();
  const [ra, rb] = periodRange(U.period);
  return S.txns.filter(t => {
    if (t.date < ra || t.date > rb) return false;
    if (f.scope === 'transfer' && t.type !== 'transfer') return false;
    if ((f.scope === 'biz' || f.scope === 'per') && (t.type === 'transfer' ? !(ownerOf(t.acc) === f.scope || ownerOf(t.to) === f.scope) : scopeOf(t) !== f.scope)) return false;
    if (f.cat && t.cat !== f.cat) return false;
    if (f.line && (t.type === 'transfer' || scopeOf(t) !== 'biz' || lineOf(t) !== f.line)) return false;
    if (f.acc && t.acc !== f.acc && t.to !== f.acc) return false;
    if (!ignoreDay && f.day && t.date !== f.day) return false;
    if (q) {
      const hay = [t.note, t.type === 'transfer' ? '轉帳' : catName(t.cat), accName(t.acc), t.to ? accName(t.to) : '', String(t.amount)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function calendar(list) {
  const [a, b] = periodRange(U.period); const ws = S.settings.weekStart || 0;
  const byDay = {};
  for (const t of list) { const v = byDay[t.date] = byDay[t.date] || { e: 0, i: 0 }; if (sepOf(t) || isInvest(t)) continue; if (t.type === 'expense') v.e += t.amount; else if (t.type === 'income') v.i += t.amount; }
  const names = '日一二三四五六';
  const g = h('div', { class: 'cal' }, [...Array(7)].map((_, i) => h('div', { class: 'wd', text: names[(i + ws) % 7] })));
  const lead = (new Date(a + 'T00:00:00').getDay() - ws + 7) % 7;
  for (let i = 0; i < lead; i++) g.append(h('div', { class: 'd empty' }));
  const td = todayStr();
  for (let key = a, guard = 0; key <= b && guard < 40; key = addDays(key, 1), guard++) {
    const v = byDay[key]; const d = +key.slice(8);
    const k = key;
    g.append(h('button', { class: 'd' + (k === td ? ' today' : '') + (U.f.day === k ? ' sel' : ''), onclick: () => { U.f.day = U.f.day === k ? null : k; render({ keep: true }); } },
      h('span', { class: 'n', text: d === 1 && k !== a ? `${+k.slice(5, 7)}/1` : String(d) }),
      v && v.e ? h('span', { class: 'e', text: compact(-v.e) }) : null,
      v && v.i ? h('span', { class: 'i', text: '+' + compact(v.i) }) : null));
  }
  return g;
}
/* 批次修改：先記下原本的樣子，toast 上給「復原」 */
function bulkUndo(sel) {
  const before = new Map(S.txns.filter(t => sel.has(t.id)).map(t => [t.id, JSON.parse(JSON.stringify(t))]));
  return msg => toastAction(msg, '復原', () => { S.txns = S.txns.map(t => before.get(t.id) || t); save(); render({ keep: true }); toast('已復原'); }, 10000);
}
function selectBar(list) {
  const sel = U.select;
  const ids = () => [...sel];
  return h('div', { class: 'selbar' },
    h('span', { class: 'small', style: { flex: 'none', marginRight: '4px' }, text: `已選 ${sel.size}` }),
    h('button', { class: 'btn sm', onclick: () => { if (sel.size === list.length) sel.clear(); else list.forEach(t => sel.add(t.id)); render({ keep: true }); }, text: sel.size === list.length && list.length ? '全不選' : '全選' }),
    h('button', { class: 'btn sm', disabled: !sel.size, onclick: () => pickCategory(id => {
      const c = catMap.get(id); let n = 0, skip = 0; const undo = bulkUndo(sel);
      for (const t of S.txns) if (sel.has(t.id)) { if (t.type === c.kind) { t.cat = id; if (c.scope !== 'biz') delete t.line; if (t.batch) t.ed = 1; n++; } else skip++; }
      save(); U.select = null; render({ keep: true }); undo(`已改 ${n} 筆${skip ? `，${skip} 筆收支類型不同沒改` : ''}`);
    }, null, true), text: '改類別' }),
    multiLine() ? h('button', { class: 'btn sm', disabled: !sel.size, onclick: () => pickLine(id => {
      let n = 0, skip = 0; const undo = bulkUndo(sel); for (const t of S.txns) if (sel.has(t.id)) { if (t.type !== 'transfer' && scopeOf(t) === 'biz') { t.line = id; if (t.batch) t.ed = 1; n++; } else skip++; }
      save(); U.select = null; render({ keep: true }); undo(`已改 ${n} 筆的事業線${skip ? `，${skip} 筆不是工作室的沒改` : ''}`);
    }), text: '改事業線' }) : null,
    h('button', { class: 'btn sm', disabled: !sel.size, onclick: () => pickAccount(id => {
      let n = 0, skip = 0; const undo = bulkUndo(sel);
      for (const t of S.txns) if (sel.has(t.id)) { if (t.type === 'transfer' && t.to === id) skip++; else { t.acc = id; if (t.batch) t.ed = 1; n++; } }   // 轉帳的轉出、轉入不能變成同一個帳戶
      save(); U.select = null; render({ keep: true }); undo(`已改 ${n} 筆的帳戶${skip ? `，${skip} 筆轉帳的轉入就是這個帳戶，沒改` : ''}`);
    }), text: '改帳戶' }),
    h('button', { class: 'btn sm danger', disabled: !sel.size, onclick: () => {
      if (!confirm(`確定刪除 ${sel.size} 筆記錄？刪除後 10 秒內可以按「復原」。`)) return;
      const set = new Set(ids()), before = S.txns.slice(), gone = S.txns.filter(t => set.has(t.id));
      S.txns = S.txns.filter(t => !set.has(t.id)); save(); U.select = null; render({ keep: true });
      let undone = false;
      toastAction(`已刪除 ${gone.length} 筆`, '復原', () => { undone = true; const now = new Set(S.txns.map(t => t.id)); S.txns = before.filter(t => set.has(t.id) || now.has(t.id)).concat(S.txns.filter(t => !before.includes(t))); save(); render({ keep: true }); toast('已復原'); }, 10000);
      setTimeout(() => { if (!undone) gone.forEach(t => delPhotos(t.photos)); }, 12000);
    }, text: '刪除' }));
}
function pickCategory(onPick, scopeOnly, both) {
  const body = h('div');
  const groups = [['biz', 'expense'], ['biz', 'income'], ['per', 'expense'], ['per', 'income']].filter(([s]) => !scopeOnly || s === scopeOnly);
  for (const [s, k] of groups) {
    const cats = sortedCats(s, k);
    if (!cats.length) continue;
    body.append(h('div', { class: 'lbl' }, h('span', { class: 'dot ' + s, style: { marginRight: '6px' } }), `${SCOPE[s]}・${KIND[k]}`));
    body.append(h('div', { class: 'cats' }, cats.map(c => h('button', { class: 'cat', onclick: () => { closeSheet(); onPick(c.id); } }, h('span', { class: 'e' }, catGlyph(c)), h('span', { class: 'nm', text: c.name })))));
  }
  openSheet(both ? '改成哪個類別？' : '選擇類別', body);
}
function pickLine(onPick) {
  openSheet('選擇事業線', h('div', { class: 'list' }, S.lines.map(l => h('button', { class: 'li', onclick: () => { closeSheet(); onPick(l.id); } },
    h('span', { class: 'tile', style: { background: 'var(--biz-wash)' }, text: l.emoji }), h('span', { class: 'grow', text: l.name })))));
}
function pickAccount(onPick) {
  const bal = balances();
  openSheet('選擇帳戶', h('div', { class: 'list' }, liveAccounts().map(a => h('button', { class: 'li', onclick: () => { closeSheet(); onPick(a.id); } },
    h('span', { text: ACC_EMOJI[a.type] }), h('span', { class: 'grow', text: a.name }), h('span', { class: 'muted tnum', text: money(bal.get(a.id) || 0) })))));
}

