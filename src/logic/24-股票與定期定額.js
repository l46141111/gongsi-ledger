/* ---- 股票庫存與定期定額 ---- */
const qKey = hd => (hd.mkt === 'us' ? 'US:' : 'TW:') + hd.sym;
const fmtShares = n => S.settings.hide ? '••' : (Math.round(n * 1000) / 1000).toLocaleString('zh-TW', { maximumFractionDigits: 3 });
const pct = (x, sign, dp = 1) => S.settings.hide ? '••' : (x > 0 && sign ? '+' : x < 0 ? '−' : '') + (Math.round(Math.abs(x) * 100 * 10 ** dp) / 10 ** dp).toFixed(dp) + '%';
const parseDays = str => [...new Set(String(str || '').split(/[^0-9]+/).map(Number).filter(d => d >= 1 && d <= 31))].sort((a, b) => a - b);
const dcaText = hd => hd.dca && hd.dca.amount > 0 && hd.dca.days.length ? `每月 ${hd.dca.days.join('、')} 號扣 ${money(hd.dca.amount)}${hd.dca.on === false ? '（暫停）' : ''}` : '沒有定期定額';
function nextDay(day) {
  const td = todayStr(), [y, m] = td.split('-').map(Number), c = clampDate(y, m, day);
  return c >= td ? c : clampDate(y, m + 1, day);
}
function applyDCA(hd) {
  S.recurring = S.recurring.filter(r => r.dca !== hd.id);
  const d = hd.dca;
  if (!d || !(d.amount > 0) || !d.days || !d.days.length || !hd.pay) return;
  for (const day of d.days) S.recurring.push({ id: uid(), dca: hd.id, type: 'expense', amount: d.amount, acc: hd.pay, to: null, cat: hd.cat, note: `${hd.sym} 定期定額`, freq: 'monthly', day, next: nextDay(day), end: null, active: d.on !== false });
}
function priceTWD(hd) {
  const q = S.quotes[qKey(hd)]; if (!q || !(q.p > 0)) return null;
  if (hd.mkt !== 'us') return q.p;
  const fx = S.quotes.FX_USDTWD; return fx && fx.p > 0 ? q.p * fx.p : null;
}
function estShares(hd, amount) { const px = priceTWD(hd); return px ? amount / px : null; }
/* 台股定期定額只買整股，零頭退回。照元大 2026/12/7 的扣款結果通知：
   股數 = 扣款金額 ÷ 前一個交易日收盤價（當天的參考價），取整數；
   成交價接近當天的成交均價（成交金額 ÷ 成交股數）；退款 = 扣款 − 股數 × 成交價（捨去小數），沒有另外扣手續費。
   實際成交價不公開，所以用均價估，使用者可依通知改成實際數字。 */
const DCA_FEE = 0;
const dcaWhole = hd => !!hd && hd.mkt !== 'us' && !(hd.dca && hd.dca.whole === false);
/* 美股定期定額：台幣扣款換成美元，扣掉手續費後買小數股（取到小數點後幾位，捨去），剩下的退回。
   自動記帳時用當時的股價和匯率估，使用者可依扣款結果通知改成實際數字。 */
const DCA_US_DP = 5;
/* 照 VOO 12/14 成交通知（申購 NT$1,500 → 成交金額 US$43.00、股數 0.06612、手續費 US$0.04、實扣 NT$1,426）推出來的規則：
   成交金額 = 扣款金額換成美元、先預留一點（匯率和股價變動），取到整數美元；股數 = 成交金額 ÷ 成交價，四捨五入到小數點後 5 位；
   手續費 = 成交金額 × 0.1%（取到分）；實扣台幣 = (成交金額 + 手續費) × 匯率，剩下的退回。預留幾 % 只有一張通知，先用 4%。 */
const DCA_US_RULE = { dp: 5, step: 1, reserve: 4, feePct: 0.1, feeUsd: 0 };
const dcaUSRule = hd => {
  const d = (hd && hd.dca) || {}, R = DCA_US_RULE, n = (v, def) => v != null && v !== '' && +v >= 0 ? +v : def;
  return { dp: dcaUSDp(hd), step: n(d.step, R.step) || R.step, reserve: n(d.reserve, R.reserve), feePct: n(d.feePct, R.feePct), feeUsd: n(d.feeUsd, R.feeUsd) };
};
const ruleKey = r => [r.dp, r.step, r.reserve, r.feePct, r.feeUsd].join('/');
const dcaUS = hd => !!hd && hd.mkt === 'us' && !(hd.dca && hd.dca.whole === false);
const dcaUSDp = hd => hd && hd.dca && hd.dca.dp != null && +hd.dca.dp >= 0 ? Math.min(8, Math.floor(+hd.dca.dp)) : DCA_US_DP;
const dcaUSFee = hd => hd && hd.dca && hd.dca.feeUsd != null && +hd.dca.feeUsd >= 0 ? +hd.dca.feeUsd : 0;
const shTxt = v => (+v).toLocaleString('zh-TW', { maximumFractionDigits: 6 });
function dcaUSPrice(hd, t) {
  const e = t.dcaEst;
  if (e && e.us && e.px > 0 && e.fx > 0) return { px: e.px, fx: e.fx, src: e.src };
  const plan = dcaPlanned(t);
  if (!e && t.sh > 0 && t.fx > 0 && plan > 0) return { px: plan / (t.sh * t.fx), fx: t.fx, src: 'rec' };   // 自動記帳當時的股價
  const q = S.quotes[qKey(hd)], f = S.quotes.FX_USDTWD, qt = q && (q.t || q.at);
  if (q && q.p > 0 && f && f.p > 0 && qt && Math.abs(Date.parse(t.date + 'T12:00:00Z') - qt) < 5 * 864e5) return { px: q.p, fx: t.fx > 0 ? t.fx : f.p, src: 'quote' };
  return null;
}
function dcaUSCalc(planned, px, fx, R) {
  if (typeof R !== 'object') R = Object.assign({}, DCA_US_RULE, { feeUsd: +R || 0, dp: arguments[4] != null ? arguments[4] : DCA_US_RULE.dp });
  const step = R.step > 0 ? R.step : 1;
  let trade = Math.floor(planned / (fx * (1 + R.reserve / 100)) / step + 1e-7) * step;
  const feeOf = v => Math.round((v * R.feePct / 100 + R.feeUsd) * 100) / 100;
  while (trade > 0 && (trade + feeOf(trade)) * fx > planned + 1e-6) trade = trade - step;   // 預留設成 0 時，連手續費也要扣得到
  trade = Math.round(trade * 100) / 100;
  if (!(trade > 0)) return null;
  const k = 10 ** R.dp, shares = Math.round(trade / px * k) / k;
  if (!(shares > 0)) return null;
  const fee = feeOf(trade), usd = Math.round((trade + fee) * 100) / 100;
  return { shares, trade, fee, usd, amount: Math.min(planned, Math.round(usd * fx)) };
}
const dcaFee = hd => hd && hd.dca && hd.dca.fee != null && +hd.dca.fee >= 0 ? +hd.dca.fee : DCA_FEE;
const pxTxt = v => (+v).toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PX_NAME = { avg: '均價', close: '收盤價', open: '開盤價' };
function dcaDayPrice(hd, date) {
  const hs = (S.quotes.HIST || {})[hd.sym]; if (!hs) return null;
  const days = Object.keys(hs).sort(), end = addDays(date, 6), day = days.find(d => d >= date && d <= end);
  if (!day) return null;
  const [o, c, v] = hs[day], pd = days.filter(d => d < day).pop(), ref = pd && hs[pd][1] > 0 ? hs[pd][1] : null;
  const [px, src] = v > 0 ? [v, 'avg'] : c > 0 ? [c, 'close'] : o > 0 ? [o, 'open'] : [null, null];
  return px ? { day, px, src, ref: ref || px, refDay: ref ? pd : null, o, c, v } : null;
}
function dcaCalc(planned, ref, px, fee) {
  const shares = Math.floor((planned - fee) / ref + 1e-9);
  if (!(shares >= 1)) return null;
  const cost = Math.floor(shares * px + 1e-6);
  return { shares, cost, amount: cost + fee };
}
function dcaPlanned(t) {
  if (t.dcaEst && t.dcaEst.planned > 0) return t.dcaEst.planned;
  if (t.dcaPlan > 0) return t.dcaPlan;
  const r = t.rec ? S.recurring.find(x => x.id === t.rec) : null;   // 舊版自動記的扣款
  if (r && r.dca && Math.abs(r.amount - t.amount) < 0.001) return t.amount;
  const hd = S.holdings.find(x => x.id === t.hold);   // 排程被舊版重建過：跟設定的扣款金額一樣就算
  return hd && hd.dca && Math.abs((+hd.dca.amount || 0) - t.amount) < 0.001 ? t.amount : null;
}
function settleDCA() {
  let n = 0;
  for (const t of S.txns) {
    if (!t.hold || t.type !== 'expense' || (t.dcaEst && !t.dcaEst.est)) continue;
    const hd = S.holdings.find(x => x.id === t.hold); if (!hd) continue;
    const planned = dcaPlanned(t); if (!planned) continue;
    if (!dcaWhole(hd) && !dcaUS(hd)) {   // 改回「不只買整股」：還原成扣款金額
      if (t.dcaEst) { const e = t.dcaEst; t.amount = planned; t.sh = e.us && e.px > 0 && e.fx > 0 ? planned / (e.px * e.fx) : estShares(hd, planned); if (e.us) t.fx = e.fx; delete t.dcaEst; delete t.usd; n++; }
      continue;
    }
    if (dcaUS(hd)) {
      const got = dcaUSPrice(hd, t); if (!got) continue;
      const R = dcaUSRule(hd), rk = ruleKey(R), c = dcaUSCalc(planned, got.px, got.fx, R); if (!c) continue;
      const e = t.dcaEst;
      if (e && e.us && e.px === got.px && e.fx === got.fx && e.rk === rk && e.shares === c.shares && t.amount === c.amount) continue;
      t.amount = c.amount; t.sh = c.shares; t.usd = c.usd; t.fx = got.fx;
      t.dcaEst = { planned, us: true, day: t.date, px: got.px, fx: got.fx, src: got.src, fee: c.fee, trade: c.trade, dp: R.dp, rk, shares: c.shares, usd: c.usd, est: true };
      n++; continue;
    }
    const got = dcaDayPrice(hd, t.date); if (!got) continue;
    const fee = dcaFee(hd), c = dcaCalc(planned, got.ref, got.px, fee); if (!c) continue;
    const e = t.dcaEst;
    if (e && e.day === got.day && e.px === got.px && e.ref === got.ref && e.fee === fee && e.shares === c.shares && t.amount === c.amount) continue;
    t.amount = c.amount; t.sh = c.shares;
    t.dcaEst = { planned, day: got.day, px: got.px, src: got.src, ref: got.ref, refDay: got.refDay, fee, shares: c.shares, est: true };
    n++;
  }
  return n;
}
function dcaLabel(t) {
  if (!t.hold) return '';
  const e = t.dcaEst;
  if (e && e.shares) return `${shTxt(e.shares)} 股${e.est ? '（估）' : ''}`;
  const hd = S.holdings.find(x => x.id === t.hold);
  if (dcaUS(hd) && dcaPlanned(t)) return '待股價';
  if (!dcaWhole(hd) || !dcaPlanned(t)) return '';
  return t.date >= addDays(todayStr(), -14) && (!S.quotes.HIST || hasHist(hd)) ? '待股價' : '還沒算整股';
}
/* 定期定額的扣款要連到股票，才會算整股、退零頭。
   找出沒連上的：手動記的、從 Money+ 匯入的、或用一般「固定收支」自動記的扣款，以及設成一般固定收支的定期定額。 */
const dcaMatch = (hd, t) => {
  const d = hd.dca; if (!d || !(d.amount > 0) || !(d.days || []).length) return false;
  if (t.type !== 'expense' || t.hold || t.ven || Math.abs(t.amount - d.amount) > 0.001) return false;
  const day = +t.date.slice(8);
  if (!d.days.some(x => { const k = (day - x + 31) % 31; return k <= 4; })) return false;   // 扣款日或之後幾天（遇到假日順延）
  const c = catMap.get(t.cat), note = (t.note || '').toUpperCase();
  return note.includes(hd.sym.toUpperCase()) || t.cat === hd.cat || !!(c && c.invest) || /定期定額|定額/.test(t.note || '');
};
const recMatch = (hd, r) => {
  const d = hd.dca; if (!d || !(d.amount > 0) || r.dca || r.type !== 'expense' || Math.abs(r.amount - d.amount) > 0.001) return false;
  const c = catMap.get(r.cat), note = (r.note || '').toUpperCase();
  return note.includes(hd.sym.toUpperCase()) || r.cat === hd.cat || !!(c && c.invest) || /定期定額|定額/.test(r.note || '');
};
function dcaStrays() {
  const out = { txns: [], recs: [], dups: [] }, seen = new Set();
  const since = addDays(todayStr(), -400);
  for (const hd of S.holdings) {
    if (!hd.dca || !(hd.dca.amount > 0)) continue;
    const linked = S.txns.filter(t => t.hold === hd.id);
    for (const t of S.txns) {
      if (seen.has(t.id) || t.date < since || !dcaMatch(hd, t)) continue;
      const others = S.holdings.filter(x => x !== hd && dcaMatch(x, t));
      if (others.length && !(t.note || '').toUpperCase().includes(hd.sym.toUpperCase())) continue;   // 好幾支都對得上又看不出是哪支：讓她自己點那筆選
      seen.add(t.id);
      const twin = linked.find(x => Math.abs((new Date(x.date) - new Date(t.date)) / 864e5) <= 3);
      (twin ? out.dups : out.txns).push({ t, hd, twin });
    }
    for (const r of S.recurring) if (r.active && !seen.has(r.id) && recMatch(hd, r)) { seen.add(r.id); out.recs.push({ r, hd, twin: (hd.dca.days || []).length && !hd.dca.days.includes(r.day) }); }
  }
  return out;
}
function linkDCASheet() {
  const st = dcaStrays(), md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  if (!st.txns.length && !st.recs.length && !st.dups.length) return toast('沒有找到還沒連上股票的定期定額扣款');
  const rows = [];
  for (const x of st.txns) rows.push({ kind: 'txn', x, on: true, label: `${md(x.t.date)} ${money(x.t.amount)} → ${x.hd.sym}`, sub: `${accName(x.t.acc)}${x.t.note ? '，' + x.t.note : ''}。連上後依當天股價算整股，零頭從支出扣掉。` });
  for (const x of st.recs) rows.push({ kind: 'rec', x, on: true, label: `固定收支「${x.r.note || catName(x.r.cat)}」每月 ${x.r.day} 號 ${money(x.r.amount)}`, sub: x.twin
    ? `${x.hd.sym} 的定期定額已經設了每月 ${x.hd.dca.days.join('、')} 號自動記，這個固定收支會重複記，勾選就停用它（已經記的會連上股票，不會刪）。`
    : `改由「${x.hd.sym} 定期定額」自動記，才會算整股；這個固定收支會停用，已經記的會連上股票，不會刪。` });
  for (const x of st.dups) rows.push({ kind: 'dup', x, on: false, label: `${md(x.t.date)} ${money(x.t.amount)} 可能重複`, sub: `${md(x.twin.date)} App 已經自動記了一筆 ${x.hd.sym} 扣款。勾選就刪掉這筆（可以復原）。` });
  const checks = rows.map(r => h('input', { type: 'checkbox', checked: r.on }));
  openSheet('定期定額補算整股', h('div', {},
    h('p', { class: 'note', style: { marginTop: 0 }, text: '這些扣款或固定收支沒有連到股票，所以一直記成整筆扣款金額。勾選的會連上，算出買到幾股、零頭退回。' }),
    h('div', { class: 'list' }, rows.map((r, i) => h('label', { class: 'li', style: { alignItems: 'flex-start' } }, checks[i],
      h('span', { class: 'grow' }, h('div', { style: { fontWeight: 600 }, text: r.label }), h('div', { class: 'small muted', text: r.sub }))))),
    h('button', { class: 'btn primary block', style: { marginTop: '12px' }, onclick: async () => {
      await snapshot('定期定額補算前');
      const beforeT = new Map(), beforeR = new Map(), removed = [];
      let n = 0;
      rows.forEach((r, i) => {
        if (!checks[i].checked) return;
        if (r.kind === 'txn') { const t = r.x.t; beforeT.set(t.id, JSON.parse(JSON.stringify(t))); t.hold = r.x.hd.id; t.dcaPlan = t.amount; n++; }
        if (r.kind === 'rec') { const rr = r.x.r; beforeR.set(rr.id, JSON.parse(JSON.stringify(rr))); rr.active = false;
          const hd = r.x.hd; if (!(hd.dca.days || []).length) hd.dca.days = [rr.day];
          if (hd.dca.on === false) hd.dca.on = true;
          const old = S.recurring.filter(x => x.dca === hd.id).map(x => [x.day, x.next]);
          applyDCA(hd);
          for (const x of S.recurring) if (x.dca === hd.id) { const o = old.find(([d]) => d === x.day); const nx = o ? o[1] : (rr.day === x.day ? rr.next : null); if (nx && nx < x.next) x.next = nx; }
          for (const t of S.txns) if (t.rec === rr.id && !t.hold && t.type === 'expense') { beforeT.set(t.id, JSON.parse(JSON.stringify(t))); t.hold = hd.id; t.dcaPlan = t.amount; }
          n++; }
        if (r.kind === 'dup') { removed.push(r.x.t); n++; }
      });
      const gone = new Set(removed.map(t => t.id));
      S.txns = S.txns.filter(t => !gone.has(t.id));
      runRecurring(); const k = settleDCA(); save(); closeSheet(); render({ keep: true });
      toastAction(`已處理 ${n} 項${k ? `，${k} 筆算好整股` : ''}`, '復原', () => {
        S.txns = S.txns.map(t => beforeT.get(t.id) || t).concat(removed);
        S.recurring = S.recurring.map(r => beforeR.get(r.id) || r);
        save(); render({ keep: true }); toast('已復原');
      }, 10000);
      if (!k && n) refreshQuotes(false);
    }, text: '套用勾選的項目' })));
}
/* 這支股票有沒有每天的股價紀錄（算整股要用） */
const hasHist = hd => !!Object.keys((S.quotes.HIST || {})[hd.sym] || {}).length;
const noHistDCA = () => S.quotes.HIST ? S.holdings.filter(hd => dcaWhole(hd) && hd.dca && hd.dca.amount > 0 && !hasHist(hd)) : [];
function dcaAlerts() {
  const out = [];
  const st = dcaStrays(), n = st.txns.length + st.recs.length + st.dups.length;
  if (n) out.push(h('button', { class: 'small alert link', style: { display: 'block', marginTop: '6px', textAlign: 'left' }, onclick: linkDCASheet, text: `⚠️ 有 ${n} 項定期定額沒連到股票，所以沒算股數、退零頭。點這裡補算` }));
  const nh = noHistDCA();
  if (nh.length) out.push(h('div', { class: 'small alert', style: { marginTop: '6px' }, text: `⚠️ ${nh.map(x => x.sym).join('、')} 不在股價清單，App 拿不到每天的股價，沒辦法自動算整股。要把它加進專案的 quotes-symbols.json；在那之前，點扣款那筆照扣款結果通知填股數。` }));
  return out;
}
/* 跟元大的庫存畫面一樣：台股損益先扣掉賣出時的手續費 0.1425% 和證交稅；美股用美元算，不扣費用 */
const TW_SELL_FEE = 0.001425;
const twTax = sym => /B$/.test(sym) ? 0 : /^00/.test(sym) ? 0.001 : 0.003;   // 債券 ETF 免稅、ETF 0.1%、股票 0.3%
const fxNow = () => { const f = S.quotes.FX_USDTWD; return f && f.p > 0 ? f.p : null; };
function holdingStats(hd) {
  const us = hd.mkt === 'us', b = hd.base || { date: '0000-00-00', shares: 0, cost: 0 };
  const q = S.quotes[qKey(hd)] || null, pxL = q && q.p > 0 ? q.p : null, fx = fxNow();
  let shares = +b.shares || 0, cost = +b.cost || 0, buys = 0, est = false;   // cost: 台股台幣、美股美元
  if (us && b.cur === 'TWD') cost = fx ? cost / fx : 0;
  for (const t of S.txns) {
    if (t.hold !== hd.id || t.date <= b.date) continue;
    const add = us ? (t.usd != null ? t.usd : (t.fx || fx) ? t.amount / (t.fx || fx) : 0) : t.amount;
    cost += add; buys++;
    if (t.sh != null) shares += t.sh; else if (pxL) shares += add / pxL;
    if (!t.dcaEst || t.dcaEst.est) est = true;
  }
  let valueL = null, sellCost = 0, plL = null;
  if (pxL != null) {
    if (us) { valueL = Math.round(shares * pxL * 100) / 100; plL = Math.round((valueL - cost) * 100) / 100; }
    else { valueL = Math.floor(shares * pxL + 1e-6); sellCost = Math.floor(valueL * TW_SELL_FEE + 1e-6) + Math.floor(valueL * twTax(hd.sym) + 1e-6); plL = valueL - sellCost - cost; }
  }
  const k = us ? fx : 1;
  const value = valueL != null && k ? valueL * k : null, pl = plL != null && k ? plL * k : null;
  return { shares, cost: k ? cost * k : null, costL: cost, buys, est, px: priceTWD(hd), pxL, q, us, value, valueL, pl, plL, sellCost,
    avg: shares > 0 ? cost / shares : null, ret: plL != null && cost > 0 ? plL / cost : null, day: q && q.prev > 0 ? (q.p - q.prev) / q.prev : null, set: !!hd.base };
}
const usd = (v, sign) => S.settings.hide ? '••' : (sign && v > 0 ? '+' : v < 0 ? '−' : '') + 'US$' + Math.abs(v).toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function stocksValue() { return S.holdings.reduce((a, hd) => { const s = holdingStats(hd); return a + (s.set && s.value != null ? s.value : 0); }, 0); }

/* quotes: public endpoints called from the phone; only ticker symbols leave the device */
async function fetchT(url, ms = 9000) {
  const c = new AbortController(), tm = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
  finally { clearTimeout(tm); }
}
const numOf = x => { const v = parseFloat(String(x == null ? '' : x).replace(/,/g, '')); return isFinite(v) ? v : NaN; };
const mdhm = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function feedURL() {
  if (S.settings.quoteFeed) return S.settings.quoteFeed;
  const host = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  return host.endsWith('.github.io') && seg ? `https://raw.githubusercontent.com/${host.split('.')[0]}/${seg}/quotes/quotes.json` : null;
}
const QUOTES = {
  async feed(tw, us) {
    const url = feedURL(); if (!url) return {};
    const j = await (await fetchT(`${url}?t=${Math.floor(Date.now() / 60000)}`)).json(), out = {};
    const when = q => q.close ? `${new Date(q.t).getMonth() + 1}/${new Date(q.t).getDate()} 收盤` : mdhm(q.t);
    for (const x of tw) { const q = (j.tw || {})[x]; if (q && q.p > 0) out['TW:' + x] = { p: q.p, prev: q.prev || null, t: q.t, when: when(q), src: q.src || '證交所', name: q.name || '' }; }
    for (const x of us) { const q = (j.us || {})[x]; if (q && q.p > 0) out['US:' + x] = { p: q.p, prev: q.prev || null, t: q.t, when: when(q), src: q.src || '' }; }
    const fx = (j.fx || {}).USDTWD; if (fx && fx.p > 0) out.FX_USDTWD = { p: fx.p, t: fx.t, src: fx.src || '' };
    const ht = (j.hist || {}).tw || {}, hist = {};
    for (const x of tw) if (ht[x] && typeof ht[x] === 'object') hist[x] = ht[x];
    return { quotes: out, hist };
  },
  async twLive(syms) {
    const ch = syms.flatMap(x => [`tse_${x}.tw`, `otc_${x}.tw`]).join('|');
    const j = await (await fetchT(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(ch)}&json=1&delay=0&_=${Date.now()}`)).json();
    const out = {}, first = x => numOf(String(x || '').split('_')[0]);
    for (const m of j.msgArray || []) {
      const y = numOf(m.y); let p = numOf(m.z);
      if (!(p > 0)) { const b = first(m.b), a = first(m.a); p = b > 0 && a > 0 ? (a + b) / 2 : b > 0 ? b : a > 0 ? a : y; }
      if (m.c && p > 0) { const t = +m.tlong || Date.now(); out[m.c] = { p, prev: y > 0 ? y : null, t, when: mdhm(t), src: '證交所', name: m.n || '' }; }
    }
    return out;
  },
  async twClose(syms) {
    const j = await (await fetchT('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL', 15000)).json();
    const want = new Set(syms), out = {};
    for (const r of Array.isArray(j) ? j : []) if (want.has(r.Code)) {
      const p = numOf(r.ClosingPrice), ch = numOf(r.Change), d = String(r.Date || '');
      const when = /^\d{7}$/.test(d) ? `${+d.slice(3, 5)}/${+d.slice(5, 7)} 收盤` : '最近收盤';
      if (p > 0) out[r.Code] = { p, prev: isFinite(ch) ? r2(p - ch) : null, t: Date.now(), when, src: '證交所', name: r.Name || '' };
    }
    return out;
  },
  async usStooq(syms) {
    const txt = await (await fetchT(`https://stooq.com/q/l/?s=${syms.map(x => x.toLowerCase() + '.us').join('+')}&f=sd2t2ohlcv&h&e=csv`)).text();
    const rows = txt.trim().split(/\r?\n/).map(l => l.split(','));
    const head = (rows.shift() || []).map(x => x.trim().toLowerCase()), ix = k => head.indexOf(k), out = {};
    for (const r of rows) {
      const sym = String(r[ix('symbol')] || '').replace(/\.us$/i, '').toUpperCase(), p = numOf(r[ix('close')]), d = String(r[ix('date')] || '');
      if (sym && p > 0) out[sym] = { p, prev: null, t: Date.now(), when: /^\d{4}-\d{2}-\d{2}$/.test(d) ? `美東 ${+d.slice(5, 7)}/${+d.slice(8)}` : '', src: 'Stooq' };
    }
    return out;
  },
  async usFinnhub(syms, key) {
    const out = {};
    for (const x of syms) {
      const j = await (await fetchT(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(x)}&token=${encodeURIComponent(key)}`)).json();
      if (j && j.c > 0) { const t = j.t ? j.t * 1000 : Date.now(); out[x] = { p: j.c, prev: j.pc > 0 ? j.pc : null, t, when: mdhm(t), src: 'Finnhub' }; }
    }
    return out;
  },
  async fx() {
    try {
      const j = await (await fetchT('https://open.er-api.com/v6/latest/USD')).json();
      if (j && j.rates && j.rates.TWD > 0) return { p: j.rates.TWD, t: Date.now(), src: 'ExchangeRate-API' };
    } catch (e) { /* try the next source */ }
    const j = await (await fetchT('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json')).json();
    if (j && j.usd && j.usd.twd > 0) return { p: j.usd.twd, t: Date.now(), src: 'currency-api' };
    throw new Error('no fx');
  }
};
async function refreshQuotes(manual) {
  if (U.quoting || !S.holdings.length) return;
  U.quoting = true; if (manual) render({ keep: true });
  const tw = [...new Set(S.holdings.filter(x => x.mkt !== 'us').map(x => x.sym))];
  const us = [...new Set(S.holdings.filter(x => x.mkt === 'us').map(x => x.sym))];
  const got = {}, fail = [], at = Date.now();
  let hist = null, settled = 0;
  const put = (pre, o) => { for (const [k, v] of Object.entries(o)) got[pre + k] = Object.assign(v, { at }); };
  try {
    // 1) the prices file the repo's GitHub Action keeps updated (works around the exchanges' missing CORS)
    try { const f = await QUOTES.feed(tw, us); put('', f.quotes || {}); hist = f.hist || null; } catch (e) { /* fall back to direct sources */ }
    // 2) direct sources from the phone for anything still missing
    const twMiss = tw.filter(x => !got['TW:' + x]);
    if (twMiss.length) {
      try { put('TW:', await QUOTES.twLive(twMiss)); } catch (e) { /* usually blocked by CORS */ }
      const miss = twMiss.filter(x => !got['TW:' + x]);
      if (miss.length) try { put('TW:', await QUOTES.twClose(miss)); } catch (e) { /* reported below */ }
    }
    if (us.length) {
      const usMiss = us.filter(x => !got['US:' + x]);
      if (usMiss.length) try { put('US:', await QUOTES.usStooq(usMiss)); } catch (e) { /* try Finnhub */ }
      const miss = us.filter(x => !got['US:' + x]);
      if (miss.length && S.settings.finnhub) try { put('US:', await QUOTES.usFinnhub(miss, S.settings.finnhub)); } catch (e) { /* reported below */ }
      if (!got.FX_USDTWD) try { got.FX_USDTWD = Object.assign(await QUOTES.fx(), { at }); } catch (e) { fail.push('美元匯率'); }
    }
  } finally {
    for (const x of tw) if (!got['TW:' + x]) fail.push(x);
    for (const x of us) if (!got['US:' + x]) fail.push(x);
    Object.assign(S.quotes, got);
    if (hist) {
      const H = S.quotes.HIST = S.quotes.HIST || {}, keep = addDays(todayStr(), -120);
      for (const [x, days] of Object.entries(hist)) {
        const m = H[x] = Object.assign(H[x] || {}, days);
        for (const d of Object.keys(m)) if (d < keep || !Array.isArray(m[d])) delete m[d];
      }
    }
    settled = settleDCA();
    for (const hd of S.holdings) { const q = got[qKey(hd)]; if (q && q.name && !hd.name) hd.name = q.name; }
    S.settings.quoteAt = Date.now(); S.settings.quoteFail = fail;
    U.quoting = false; save();
    if (settled || (U.tab === 'wallet' && !U.page) || U.page === 'stocks') render({ keep: true });
    const st = settled ? `，${settled} 筆定期定額已依當天股價估算股數` : '';
    if (manual) toast(fail.length ? `${fail.join('、')} 抓不到，先顯示上次的價格` : '股價已更新' + st);
    else if (settled) toast(`${settled} 筆定期定額已依當天股價估算股數`);
  }
}
function stocksCard() {
  if (!S.holdings.length) return null;
  const card = h('section', { class: 'card', 'aria-label': '股票' });
  card.append(h('div', { class: 'card-head' }, h('span', { class: 'tag', text: '股票' }),
    h('span', { style: { display: 'flex', gap: '16px' } },
      h('button', { class: 'link', disabled: U.quoting ? true : null, onclick: () => refreshQuotes(true), text: U.quoting ? '更新中…' : '更新股價' }),
      h('button', { class: 'link', onclick: () => { U.page = 'stocks'; render(); }, text: '設定' }))));
  const all = S.holdings.map(hd => [hd, holdingStats(hd)]);
  const ready = all.filter(([, x]) => x.set && x.value != null);
  if (ready.length) {
    const tv = ready.reduce((a, [, x]) => a + x.value, 0), tc = ready.reduce((a, [, x]) => a + x.cost, 0), tp = ready.reduce((a, [, x]) => a + x.pl, 0), cls = tp < 0 ? 'neg' : tp > 0 ? 'pos' : '';
    card.append(h('div', { class: 'kpis' }, kpi('市值', money(Math.round(tv))), kpi('未實現損益', money(Math.round(tp), { sign: true }), cls), kpi('報酬率', tc > 0 ? pct(tp / tc, true, 2) : '—', cls)));
  }
  const p2 = v => S.settings.hide ? '••' : (+v).toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sgn = v => v < 0 ? 'neg' : v > 0 ? 'pos' : '';
  const amt = (x, v, sign) => x.us ? usd(v, sign) : money(Math.round(v), sign ? { sign: true } : undefined);
  card.append(h('div', { class: 'tbl-wrap stocks-tbl', style: { marginTop: '8px' } }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', { text: '代號' }), h('th', {}, '股價', h('br'), h('small', { text: '均價' })), h('th', {}, '市值', h('br'), h('small', { text: '成本' })), h('th', {}, '損益', h('br'), h('small', { text: '報酬率' })))),
    h('tbody', {}, all.map(([hd, x]) => h('tr', { class: 'clickable', onclick: () => editHolding(hd) },
      h('td', {}, h('div', { style: { fontWeight: 650 }, text: hd.sym }), h('div', { class: 'small muted', text: x.set ? `${x.est ? '約 ' : ''}${x.us ? (S.settings.hide ? '••' : (Math.round(x.shares * 1e5) / 1e5).toLocaleString('zh-TW', { maximumFractionDigits: 5 })) : fmtShares(x.shares)} 股` : '還沒填股數' })),
      h('td', {}, h('div', { class: x.day != null ? sgn(x.day) : '', text: x.pxL != null ? (x.us ? 'US$' : '') + p2(x.pxL) : '—' }), x.set && x.avg != null ? h('div', { class: 'small muted', text: (x.us ? 'US$' : '') + p2(x.avg) }) : null),
      x.set && x.valueL != null ? h('td', {}, h('div', { text: amt(x, x.valueL) }), h('div', { class: 'small muted', text: amt(x, x.costL) })) : h('td', { class: 'muted', text: '—' }),
      x.set && x.plL != null ? h('td', {}, h('div', { class: sgn(x.plL), text: amt(x, x.plL, true) }), x.ret != null ? h('div', { class: 'small ' + (sgn(x.ret) || 'muted'), text: pct(x.ret, true, 2) }) : null)
        : h('td', {}, h('span', { class: 'small link', text: x.set ? '—' : '填庫存' }))))))));
  if (all.some(([hd, x]) => x.set && !x.us)) card.append(h('div', { class: 'small muted', style: { marginTop: '6px' }, text: '台股損益已先扣掉賣出時的手續費 0.1425% 和證交稅，跟元大的算法一樣。美股用美元，上面的合計用今天的匯率換成台幣。' }));
  const qs = all.map(([, x]) => x.q).filter(Boolean), fx = S.quotes.FX_USDTWD;
  const whens = [...new Set(all.map(([hd, x]) => x.q && x.q.when ? `${hd.sym} ${x.q.when}` : null).filter(Boolean))];
  const info = [];
  if (whens.length) info.push('股價 ' + whens.join('，'));
  if (S.holdings.some(x => x.mkt === 'us') && fx) info.push(`美元 ${fx.p.toFixed(2)}`);
  if (info.length) card.append(h('div', { class: 'small muted', style: { marginTop: '6px' }, text: info.join('；') }));
  const fail = S.settings.quoteFail || [];
  if (fail.length && !U.quoting) card.append(h('div', { class: 'small alert', style: { marginTop: '4px' }, text: `${fail.join('、')} 這次抓不到${qs.length ? '，顯示的是上次的價格' : ''}` }));
  if (all.some(([, x]) => x.buys)) card.append(h('div', { class: 'small muted', style: { marginTop: '4px' }, text: '台股定期定額依前一天收盤價算股數、當天均價估成交價，零頭退回不算支出；跟扣款結果通知不同時，點那筆記錄改成實際數字。' }));
  card.append(...dcaAlerts());
  const up = S.recurring.filter(r => r.dca && r.active && r.next).sort((a, b) => a.next.localeCompare(b.next));
  if (up.length) {
    const d = up[0].next, same = up.filter(r => r.next === d);
    card.append(h('div', { class: 'small', style: { marginTop: '6px' } }, h('span', { class: 'muted', text: `下次扣款 ${+d.slice(5, 7)}/${+d.slice(8)}：` }), same.map(r => { const hd = S.holdings.find(x => x.id === r.dca); return `${hd ? hd.sym : ''} ${money(r.amount)}`; }).join('、')));
  }
  return card;
}
function viewStocks() {
  const wrap = h('div', { class: 'stack' });
  wrap.append(h('div', { class: 'card' }, h('p', { class: 'note', style: { margin: 0 }, text: '把定期定額的股票或 ETF 加進來，扣款日打開 App 會自動記一筆支出。台股只買整股：等證交所有當天股價，就估算買到幾股、把零頭從支出扣掉。美股買小數股：用當時的股價和匯率估算股數，零頭一樣扣掉。偶爾打開證券 App 看庫存，把股數和成本改成實際的數字。' })));
  { const al = dcaAlerts(); if (al.length) wrap.append(h('div', { class: 'card' }, ...al)); }
  if (!S.holdings.length && S.recurring.some(r => r.active && r.type === 'expense' && /定期定額|定額/.test(r.note || ''))) wrap.append(h('div', { class: 'card' }, h('p', { class: 'note small alert', style: { margin: 0 }, text: '你的固定收支裡有定期定額，但這裡還沒有加股票，所以扣款不會算整股。按下面「新增股票」填好代號、扣款日和金額，存檔後會問你要不要把那個固定收支轉過來。' })));
  if (S.holdings.length) wrap.append(h('div', { class: 'list' }, S.holdings.map(hd => {
    const x = holdingStats(hd);
    return h('button', { class: 'li', onclick: () => editHolding(hd) },
      h('span', { class: 'tile', style: { background: hd.mkt === 'us' ? 'rgba(37,125,224,.14)' : 'rgba(220,60,60,.13)' }, text: hd.mkt === 'us' ? '美' : '台' }),
      h('span', { class: 'grow' }, h('div', { text: `${hd.sym}${hd.name ? ' ' + hd.name : ''}` }), h('div', { class: 'small muted', text: dcaText(hd) + (x.set ? `，${x.buys ? '約 ' : ''}${fmtShares(x.shares)} 股` : '，還沒填股數') })),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('right')));
  })));
  wrap.append(h('button', { class: 'btn block primary', onclick: () => editHolding(null), text: '＋ 新增股票' }));
  const key = h('input', { value: S.settings.finnhub || '', placeholder: '選填', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  wrap.append(h('div', { class: 'card' },
    h('div', { style: { fontWeight: 650, marginBottom: '6px' }, text: '股價從哪裡來' }),
    h('p', { class: 'note small', style: { marginTop: 0 }, text: '這個 App 的 GitHub 專案會定時抓股價（台股盤中每 20 分鐘、美股盤中每 30 分鐘，來源是證交所、櫃買中心、Yahoo Finance），App 再去讀那份檔案。要加清單以外的股票，改專案裡的 quotes-symbols.json。只會讀取股價，你的帳務不會離開這支手機。股價僅供參考，以證券 App 為準。' }),
    h('label', { class: 'field' }, h('span', { text: '美股一直抓不到時才需要：Finnhub 免費金鑰' }), key),
    h('button', { class: 'btn', onclick: () => { S.settings.finnhub = key.value.trim(); save(); toast('已儲存'); refreshQuotes(true); }, text: '儲存並更新股價' })));
  return wrap;
}
function editHolding(hd0) {
  const isNew = !hd0;
  const live = S.accounts.filter(a => LIQUID.includes(a.type) && !a.archived);
  const hd = hd0 ? JSON.parse(JSON.stringify(hd0)) : { id: uid(), sym: '', mkt: 'tw', name: '', base: null, pay: (live.find(a => a.type === 'bank') || live[0] || {}).id, cat: null, dca: { days: [], amount: 0, on: true } };
  if (!hd.dca) hd.dca = { days: [], amount: 0, on: true };
  const sym = h('input', { value: hd.sym, placeholder: '例如 0050、VOO', autocapitalize: 'characters', autocomplete: 'off' });
  const name = h('input', { value: hd.name || '', placeholder: '選填，抓到股價會自動帶入' });
  let mkt = hd.mkt || 'tw', twOpts = null, usOpts = null, costLbl = null, cost = null;
  const mktSeg = h('div', { class: 'ed-top' });
  const drawMkt = () => {
    mktSeg.replaceChildren(seg([['tw', '台股'], ['us', '美股']], mkt, v => { mkt = v; drawMkt(); }, 'wide'));
    if (twOpts) twOpts.hidden = mkt === 'us';
    if (usOpts) usOpts.hidden = mkt !== 'us';
    if (costLbl) { costLbl.textContent = mkt === 'us' ? '總成本（美元）' : '持有成本（台幣）'; cost.placeholder = mkt === 'us' ? '例如 846.88' : '例如 39713'; }
  };
  drawMkt();
  const whole = h('input', { type: 'checkbox', checked: hd.dca.whole !== false });
  const feeIn = h('input', { type: 'number', inputmode: 'numeric', min: '0', step: '1', value: hd.dca.fee != null ? hd.dca.fee : DCA_FEE });
  twOpts = h('div', { hidden: mkt === 'us' ? true : null },
    h('label', { class: 'li', style: { padding: '8px 0' } }, whole, h('span', { class: 'grow' }, h('div', { text: '只買整股，零頭退回' }), h('div', { class: 'small muted', text: '記實際花掉的錢，不是扣款金額' }))),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '另外扣的手續費（元）' }), feeIn), h('span')),
    h('p', { class: 'note small', style: { margin: '0 0 4px' }, text: '照元大的扣款結果通知：股數 = 扣款金額 ÷ 前一天收盤價（取整數），成交價接近當天均價，剩下的退回。實際成交價不公開，App 用證交所的均價估；跟通知不同時，點那筆記錄改成實際數字。' }));
  const usWhole = h('input', { type: 'checkbox', checked: hd.dca.whole !== false });
  const dpSel = h('select', { 'aria-label': '買到小數點後幾位' }, [0, 1, 2, 3, 4, 5, 6].map(k => h('option', { value: k, selected: dcaUSDp(hd) === k ? true : null, text: k ? `小數點後 ${k} 位` : '只買整股' })));
  const feeUs = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: hd.dca.feeUsd != null ? hd.dca.feeUsd : '', placeholder: '0', 'aria-label': '另加手續費（美元）' });
  const R0 = dcaUSRule(hd);
  const stepSel = h('select', { 'aria-label': '成交金額取到' }, [[1, '整數美元'], [0.01, '美分']].map(([v, l]) => h('option', { value: v, selected: R0.step === v ? true : null, text: l })));
  const resIn = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: R0.reserve, 'aria-label': '預留幾 %' });
  const feePctIn = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: R0.feePct, 'aria-label': '手續費 %' });
  usOpts = h('div', { hidden: mkt !== 'us' ? true : null },
    h('label', { class: 'li', style: { padding: '8px 0' } }, usWhole, h('span', { class: 'grow' }, h('div', { text: '算買到的股數，零頭退回' }), h('div', { class: 'small muted', text: '記實際花掉的錢，不是扣款金額' }))),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '股數算到' }), dpSel), h('label', { class: 'field' }, h('span', { text: '成交金額取到' }), stepSel)),
    h('div', { class: 'fgrid3' }, h('label', { class: 'field' }, h('span', { text: '預留 %' }), resIn), h('label', { class: 'field' }, h('span', { text: '手續費 %' }), feePctIn), h('label', { class: 'field' }, h('span', { text: '另加（美元）' }), feeUs)),
    h('p', { class: 'note small', style: { margin: '0 0 4px' }, text: '照成交通知的算法：台幣扣款換成美元、先預留一點，取到整數美元當成交金額；股數 = 成交金額 ÷ 成交價（四捨五入）；手續費照 %；實扣 = (成交金額 + 手續費) × 匯率，剩下的退回。App 用當時的股價和匯率估，跟通知不同時，點那筆記錄照通知填。' }));
  const x0 = holdingStats(hd0 || hd);
  const shares = h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: hd.base ? hd.base.shares : '', placeholder: hd.base && x0.buys ? `App 估算現在約 ${Math.round(x0.shares * 1000) / 1000}` : '例如 120' });
  const fx0 = fxNow(), b0 = hd.base;
  cost = h('input', { type: 'number', inputmode: 'decimal', value: b0 ? (hd.mkt === 'us' && b0.cur === 'TWD' && fx0 ? Math.round(b0.cost / fx0 * 100) / 100 : b0.cost) : '' });
  costLbl = h('span'); drawMkt();
  const bdate = h('input', { type: 'date', value: todayStr() });
  const days = h('input', { value: hd.dca.days.join(', '), placeholder: '例如 7, 21', inputmode: 'numeric' });
  const amt = h('input', { type: 'number', inputmode: 'decimal', value: hd.dca.amount || '', placeholder: '台幣，例如 1600' });
  const pay = h('select', {}, live.map(a => h('option', { value: a.id, selected: hd.pay === a.id ? true : null, text: `${ACC_EMOJI[a.type]} ${a.name}` })));
  const cats = S.categories.filter(c => c.scope === 'per' && c.kind === 'expense' && !c.archived);
  const defCat = hd.cat || (cats.find(c => c.name === 'ETF') || {}).id || '';
  const cat = h('select', {}, cats.some(c => c.name === 'ETF') ? null : h('option', { value: '', text: '📈 ETF（新增這個類別）' }), cats.map(c => h('option', { value: c.id, selected: defCat === c.id ? true : null, text: `${c.emoji} ${c.name}` })));
  const on = h('input', { type: 'checkbox', checked: hd.dca.on !== false });
  const body = h('div', {},
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '代號' }), sym), h('div', { class: 'field' }, h('span', { text: '市場' }), mktSeg)),
    h('label', { class: 'field' }, h('span', { text: '名稱' }), name),
    h('div', { style: { fontWeight: 650, margin: '14px 0 4px' }, text: '目前庫存（看證券 App）' }),
    h('p', { class: 'note small', style: { margin: '0 0 8px' }, text: '照證券 App 的庫存畫面填股數和成本（美股填美元），才算得出市值和損益。這天之後的定期定額會自動加上去；想校正時再填一次今天的數字。' }),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '股數' }), shares), h('label', { class: 'field' }, costLbl, cost)),
    h('label', { class: 'field' }, h('span', { text: '這是哪天的數字' }), bdate),
    h('div', { style: { fontWeight: 650, margin: '14px 0 4px' }, text: '定期定額' }),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '每月扣款日' }), days), h('label', { class: 'field' }, h('span', { text: '每次扣多少' }), amt)),
    h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: '從哪個帳戶扣' }), pay), h('label', { class: 'field' }, h('span', { text: '記成哪個類別' }), cat)),
    h('label', { class: 'li', style: { padding: '8px 0' } }, on, h('span', { class: 'grow', text: '扣款日自動記一筆支出' })),
    twOpts, usOpts,
    h('div', { class: 'row-btns', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => {
        const sy = sym.value.trim().toUpperCase().replace(/\.(TW|TWO|US)$/i, '');
        if (!/^[0-9A-Z.\-]{1,10}$/.test(sy)) return toast('請輸入股票代號，例如 0050 或 VOO');
        const dl = parseDays(days.value), a = r2(amt.value);
        if (dl.length && !(a > 0)) return toast('請填每次扣多少');
        if (a > 0 && !dl.length) return toast('請填每月扣款日，例如 7, 21');
        const changedSym = sy !== hd.sym || mkt !== hd.mkt;
        hd.sym = sy; hd.mkt = mkt; hd.name = name.value.trim(); hd.pay = pay.value;
        hd.cat = cat.value || ensureCat('per', 'expense', 'ETF', '📈');
        { const hc = S.categories.find(c => c.id === hd.cat); if (hc) hc.invest = true; }
        hd.dca = mkt === 'us'
          ? { days: dl, amount: dl.length ? a : 0, on: on.checked, whole: usWhole.checked, dp: +dpSel.value, feeUsd: feeUs.value.trim() === '' ? 0 : Math.max(0, +feeUs.value), step: +stepSel.value, reserve: Math.max(0, +resIn.value || 0), feePct: Math.max(0, +feePctIn.value || 0), fee: hd.dca.fee }
          : { days: dl, amount: dl.length ? a : 0, on: on.checked, whole: whole.checked, fee: feeIn.value.trim() === '' ? DCA_FEE : Math.max(0, +feeIn.value) };
        const shv = shares.value.trim(), cv = cost.value.trim();
        const prevB = hd0 && hd0.base ? hd0.base : null;
        if (shv === '' && cv === '') hd.base = null;
        else if (!prevB || +shv !== +prevB.shares || +cv !== +prevB.cost || bdate.value !== todayStr() || (prevB.cur || 'TWD') !== (mkt === 'us' ? 'USD' : 'TWD')) hd.base = { date: bdate.value || todayStr(), shares: +shv || 0, cost: +cv || 0, cur: mkt === 'us' ? 'USD' : 'TWD' };
        if (isNew) S.holdings.push(hd); else Object.assign(hd0, hd);
        const target = isNew ? hd : hd0;
        const pend = S.recurring.filter(r => r.dca === target.id && r.active && r.next && r.next < todayStr()).map(r => [r.day, r.next]);   // 還沒記的過去扣款不要因為改設定就跳過
        applyDCA(target);
        for (const r of S.recurring) if (r.dca === target.id) { const o = pend.find(([d]) => d === r.day); if (o && o[1] < r.next) r.next = o[1]; }
        runRecurring(); settleDCA(); save(); closeSheet(); render({ keep: true }); toast('已儲存');
        { const st = dcaStrays(); if (st.txns.length + st.recs.length + st.dups.length) setTimeout(linkDCASheet, 350); }
        if (changedSym) { S.settings.quoteAt = 0; refreshQuotes(false); }
      }, text: '儲存' }),
      !isNew ? h('button', { class: 'btn danger', onclick: () => {
        if (!confirm(`移除「${hd0.sym}」？已經記下的扣款記錄會保留。`)) return;
        S.holdings = S.holdings.filter(x => x.id !== hd0.id); S.recurring = S.recurring.filter(r => r.dca !== hd0.id);
        save(); closeSheet(); render({ keep: true });
      }, text: '移除' }) : null));
  openSheet(isNew ? '新增股票' : `${hd.sym} 庫存與定期定額`, body);
}

