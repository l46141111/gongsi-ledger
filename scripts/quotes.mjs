// Fetches reference prices for the app. Runs in GitHub Actions (server side, so the
// exchanges' missing CORS headers don't matter) and prints quotes.json to stdout.
// Each source is optional: anything that fails keeps the previous value.
import { readFile } from 'node:fs/promises';

const repo = process.env.GITHUB_REPOSITORY || '';
const list = JSON.parse(await readFile(new URL('../quotes-symbols.json', import.meta.url), 'utf8'));
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: '*/*' };
const errs = [];
const log = (...a) => { console.error(...a); errs.push(a.join(' ').slice(0, 160)); };

async function get(url, type = 'json', ms = 20000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { headers: HEADERS, signal: c.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return type === 'json' ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}
const num = x => { const v = parseFloat(String(x ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(v) ? v : NaN; };
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

let prev = {};
if (repo) try { prev = await get(`https://raw.githubusercontent.com/${repo}/quotes/quotes.json?t=${Date.now()}`); } catch (e) { log('no previous quotes.json:', e.message); }
const out = { updated: new Date().toISOString(), tw: { ...(prev.tw || {}) }, us: { ...(prev.us || {}) }, fx: { ...(prev.fx || {}) } };
const fresh = { tw: new Set(), us: new Set() };
// Daily prices per Taiwan symbol, so the app can work out how many whole shares a 定期定額
// order bought: hist.tw[sym]['YYYY-MM-DD'] = [open, close, average] (average = turnover / volume).
const HIST_V = 2;
const firstHist = !prev.histDay || prev.histV !== HIST_V;
const hist = { tw: JSON.parse(JSON.stringify((prev.hist || {}).tw || {})) };
const setHist = (sym, day, i, v) => { if (!(v > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return; const h = hist.tw[sym] ||= {}; const r = h[day] ||= [null, null, null]; r[i] = v; };
const taipei = new Date(Date.now() + 8 * 3600e3), tpDay = taipei.toISOString().slice(0, 10), tpHour = taipei.getUTCHours() + taipei.getUTCMinutes() / 60;
const otc = new Set();

/* ---- Taiwan: TWSE realtime (listed + OTC), then the official daily closes ---- */
try {
  for (const part of chunks(list.tw, 20)) {
    const ch = part.flatMap(s => [`tse_${s}.tw`, `otc_${s}.tw`]).join('|');
    const j = await get(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(ch)}&json=1&delay=0&_=${Date.now()}`);
    const first = x => num(String(x || '').split('_')[0]);
    for (const m of j.msgArray || []) {
      const y = num(m.y); let p = num(m.z);
      if (!(p > 0)) { const b = first(m.b), a = first(m.a); p = b > 0 && a > 0 ? (a + b) / 2 : b > 0 ? b : a > 0 ? a : y; }
      const d = String(m.d || ''), tm = String(m.t || '');
      const t = /^\d{8}$/.test(d) && /^\d{2}:\d{2}/.test(tm) ? Date.parse(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T${tm.slice(0, 8)}+08:00`) : (+m.tlong || Date.now());
      if (m.c && p > 0) { out.tw[m.c] = { p, prev: y > 0 ? y : null, t, name: m.n || '', src: '證交所' }; fresh.tw.add(m.c); }
      if (m.c && m.ex === 'otc') otc.add(m.c);
      const day = /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : '';
      if (m.c && day) { setHist(m.c, day, 0, num(m.o)); if (tm >= '13:30') setHist(m.c, day, 1, num(m.z)); }
    }
  }
} catch (e) { log('TWSE realtime failed:', e.message); }
const twMiss = list.tw.filter(s => !fresh.tw.has(s));
if (twMiss.length) {
  try {
    const j = await get('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL');
    for (const r of j) if (twMiss.includes(r.Code)) {
      const p = num(r.ClosingPrice), ch = num(r.Change);
      if (p > 0) { out.tw[r.Code] = { p, prev: Number.isFinite(ch) ? +(p - ch).toFixed(4) : null, t: Date.now(), close: true, name: r.Name || '', src: '證交所收盤' }; fresh.tw.add(r.Code); }
    }
  } catch (e) { log('TWSE daily failed:', e.message); }
  try {
    const j = await get('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes');
    for (const r of j) { const code = r.SecuritiesCompanyCode; if (!twMiss.includes(code) || fresh.tw.has(code)) continue;
      const p = num(r.Close), ch = num(r.Change);
      if (p > 0) { out.tw[code] = { p, prev: Number.isFinite(ch) ? +(p - ch).toFixed(4) : null, t: Date.now(), close: true, name: r.CompanyName || '', src: '櫃買中心收盤' }; fresh.tw.add(code); } }
  } catch (e) { log('TPEx daily failed:', e.message); }
}

/* ---- Taiwan daily open/close: once a day after the close, from the official monthly table ---- */
if (firstHist || (prev.histDay !== tpDay && tpHour >= 14)) {
  const ym = (y, m) => `${y}${String(m).padStart(2, '0')}01`;
  const y = taipei.getUTCFullYear(), m = taipei.getUTCMonth() + 1;
  const months = [ym(y, m)];
  if (taipei.getUTCDate() <= 7 || firstHist) months.push(m === 1 ? ym(y - 1, 12) : ym(y, m - 1));
  let ok = 0;
  for (const sym of list.tw.filter(s => !otc.has(s))) for (const mo of months) {
    try {
      const j = await get(`https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${mo}&stockNo=${sym}&response=json`);
      if (j.stat !== 'OK') continue;
      const f = j.fields || [], io = f.indexOf('開盤價'), ic = f.indexOf('收盤價'), iv = f.indexOf('成交股數'), ia = f.indexOf('成交金額');
      for (const r of j.data || []) {
        const [ry, rm, rd] = String(r[0]).split('/').map(Number);
        if (!(ry > 0)) continue;
        const day = `${ry + 1911}-${String(rm).padStart(2, '0')}-${String(rd).padStart(2, '0')}`;
        setHist(sym, day, 0, num(r[io])); setHist(sym, day, 1, num(r[ic]));
        const vol = num(r[iv]), amt = num(r[ia]);
        if (vol > 0 && amt > 0) setHist(sym, day, 2, Math.round(amt / vol * 1000) / 1000);
      }
      ok++;
    } catch (e) { log(`TWSE history ${sym} failed:`, e.message); }
    await new Promise(r => setTimeout(r, 2500)); // the exchange blocks rapid repeat requests
  }
  // before 14:00 Taipei only the previous trading days are final, so fetch again after today's close
  if (ok) out.histDay = tpHour >= 14 ? tpDay : new Date(Date.parse(tpDay) - 864e5).toISOString().slice(0, 10);
  if (ok) out.histV = HIST_V;
} else if (prev.histDay) { out.histDay = prev.histDay; out.histV = prev.histV; }
const keepFrom = new Date(Date.now() - 100 * 864e5).toISOString().slice(0, 10);
for (const h of Object.values(hist.tw)) for (const day of Object.keys(h)) if (day < keepFrom) delete h[day];
out.hist = hist;

/* ---- US: several public quote endpoints, first one that answers wins ---- */
const US_SOURCES = [
  ['CNBC', async s => {
    const j = await get(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(s)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`);
    const q = ((j.FormattedQuoteResult || {}).FormattedQuote || [])[0] || {};
    const p = num(q.last), ch = num(q.change), pc = num(q.previous_day_closing);
    if (p > 0) return { p, prev: pc > 0 ? pc : (Number.isFinite(ch) ? +(p - ch).toFixed(4) : null), t: Date.parse(q.last_time) || Date.now() };
  }],
  ['Nasdaq', async s => {
    const j = await get(`https://api.nasdaq.com/api/quote/${encodeURIComponent(s)}/info?assetclass=etf`);
    const d = (j.data || {}).primaryData || {};
    const p = num(d.lastSalePrice), ch = num(d.netChange);
    if (p > 0) return { p, prev: Number.isFinite(ch) ? +(p - ch).toFixed(4) : null, t: Date.now() };
  }],
  ['Yahoo', async s => {
    for (const host of ['query1', 'query2']) {
      try {
        const j = await get(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=1d&interval=1d`);
        const m = j.chart.result[0].meta;
        if (m.regularMarketPrice > 0) return { p: m.regularMarketPrice, prev: m.chartPreviousClose || m.previousClose || null, t: (m.regularMarketTime || 0) * 1000 || Date.now() };
      } catch (e) { if (host === 'query2') throw e; }
    }
  }]
];
for (const s of list.us) {
  for (const [src, fn] of US_SOURCES) {
    try { const q = await fn(s); if (q) { out.us[s] = { ...q, src }; fresh.us.add(s); break; } }
    catch (e) { log(`${src} ${s} failed:`, e.message); }
  }
}
const usMiss = list.us.filter(s => !fresh.us.has(s));
if (usMiss.length) try {
  const txt = await get(`https://stooq.com/q/l/?s=${usMiss.map(s => s.toLowerCase() + '.us').join('+')}&f=sd2t2ohlcv&h&e=csv`, 'text');
  const rows = txt.trim().split(/\r?\n/).map(l => l.split(','));
  const head = rows.shift().map(x => x.trim().toLowerCase()), ix = k => head.indexOf(k);
  for (const r of rows) {
    const s = String(r[ix('symbol')] || '').replace(/\.us$/i, '').toUpperCase(), p = num(r[ix('close')]);
    if (s && p > 0) { out.us[s] = { p, prev: null, t: Date.now(), close: true, src: 'Stooq' }; fresh.us.add(s); }
  }
} catch (e) { log('Stooq failed:', e.message); }

/* ---- USD/TWD ---- */
try {
  const j = await get('https://open.er-api.com/v6/latest/USD');
  if (j.rates && j.rates.TWD > 0) out.fx.USDTWD = { p: j.rates.TWD, t: (j.time_last_update_unix || 0) * 1000 || Date.now(), src: 'ExchangeRate-API' };
  else throw new Error('no TWD rate');
} catch (e) {
  log('ExchangeRate-API failed:', e.message);
  try {
    const j = await get('https://query1.finance.yahoo.com/v8/finance/chart/TWD%3DX?range=1d&interval=1d');
    const m = j.chart.result[0].meta;
    if (m.regularMarketPrice > 0) out.fx.USDTWD = { p: m.regularMarketPrice, t: (m.regularMarketTime || 0) * 1000 || Date.now(), src: 'Yahoo' };
  } catch (e2) { log('Yahoo FX failed:', e2.message); }
}

console.error(`TW ${fresh.tw.size}/${list.tw.length} fresh, US ${fresh.us.size}/${list.us.length} fresh, FX ${out.fx.USDTWD ? out.fx.USDTWD.p : 'none'}`);
out.log = [...new Set(errs)].slice(0, 30);
if (!fresh.tw.size && !fresh.us.size && !Object.keys(prev).length) process.exitCode = 1;
process.stdout.write(JSON.stringify(out));
