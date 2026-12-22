"""升級測試：用假資料模擬手機從舊版升到現在這版，資料不能少、數字不能變。
用法（在 repo 根目錄）：python tools/test_upgrade.py [舊版的分支或 commit，預設 origin/main]
需要：pip install playwright，電腦上有 Chrome 或 Edge。只用假資料，不連網。"""
import asyncio, functools, http.server, io, json, os, random, shutil, subprocess, sys, tarfile, tempfile, threading
from datetime import date, timedelta
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
OLD = sys.argv[1] if len(sys.argv) > 1 else 'origin/main'
CHROME = next((c for c in ['/usr/bin/google-chrome', r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'] if os.path.exists(c)), None)
fails = []
def check(name, ok, extra=''):
    print(('✓ ' if ok else '✗ ') + name + ('' if ok else f'　{extra}'))
    if not ok: fails.append(name)

# 在舊版裡造一份什麼都有的假資料
SEED = '''async (seed) => {
  const G = window.__gongsi, S = G.S; let x = seed; const R = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const cat = (s, k) => S.categories.filter(c => c.scope === s && c.kind === k && !c.archived);
  const pick = a => a[Math.floor(R() * a.length)], id = p => p + Math.floor(R() * 1e12).toString(36), day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  S.settings.onboarded = true; S.settings.quoteAt = Date.now();
  const co = { id: 'acc-co', name: '公司戶', type: 'bank', initial: 5000, order: 9, archived: false, closeDay: null, exclude: false, owner: 'biz' }; S.accounts.push(co);
  const card = S.accounts.find(a => a.type === 'credit'); card.closeDay = 17; card.payDay = 2;
  for (let i = 0; i < 600; i++) {
    const biz = R() < .45, inc = R() < .3, tr = R() < .08, c = pick(cat(biz ? 'biz' : 'per', inc ? 'income' : 'expense'));
    const t = { id: id('t'), type: tr ? 'transfer' : inc ? 'income' : 'expense', amount: Math.round(R() * 500000) / 100, acc: pick(S.accounts).id, to: null, cat: tr ? null : c.id, note: pick(['', '測試', 'a,b"c', '分帳\\n換行', '😀']), date: day(Math.floor(R() * 700)), created: 1e12 + i, batch: null, rec: null };
    if (tr) t.to = pick(S.accounts.filter(a => a.id !== t.acc)).id; else if (biz) t.line = pick(S.lines).id;
    S.txns.push(t);
  }
  const png = await (await fetch('icons/icon-192.png')).blob();
  for (let i = 0; i < 3; i++) { await G.idbSet('img:p' + i, png); S.txns[i].photos = ['p' + i]; }
  S.recurring.push({ id: 'r1', type: 'expense', amount: 499, acc: card.id, to: null, cat: cat('per', 'expense')[6].id, note: '電信', freq: 'monthly', day: 5, next: day(70), end: null, active: true });
  S.annual.push({ id: 'a1', name: '年費', amount: 1200, cat: cat('per', 'expense')[0].id, acc: card.id, month: 3, day: 1, remind: true });
  S.goals.push({ id: 'g1', name: '目標', target: 30000, acc: S.accounts[0].id });
  S.budgets.perTotal = 20000; S.budgets.cat[cat('per', 'expense')[0].id] = 6000;
  S.holdings.push({ id: 'h1', sym: 'VOO', name: 'VOO', mkt: 'us', acc: S.accounts[1].id, base: { shares: 1.2345, cost: 600, cur: 'USD', date: day(300) }, dca: { on: true, amount: 3000, days: [14, 28], fee: 0, dp: 4 } });
  await G.flush();
}'''
SNAP = '''() => { const G = window.__gongsi, S = JSON.parse(JSON.stringify(G.S)); const m = {};
  for (const t of S.txns) { const k = t.date.slice(0, 7) + t.type; m[k] = Math.round(((m[k] || 0) + t.amount) * 100) / 100; }
  return { txns: S.txns, accounts: S.accounts, categories: S.categories, recurring: S.recurring, annual: S.annual, goals: S.goals, budgets: S.budgets, lines: S.lines, rules: S.rules, holdings: S.holdings, months: m, settle: JSON.stringify(G.settlement()), owed: S.accounts.map(a => a.type === 'credit' ? JSON.stringify(G.cardOwed(a)) : ''), v: S.v } }'''

def serve(d):
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(s, *a, **k): super().__init__(*a, directory=str(d), **k)
        def log_message(s, *a): pass
        def end_headers(s): s.send_header('Cache-Control', 'no-store'); super().end_headers()
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv
def put_old(d):
    raw = subprocess.run(['git', '-C', str(ROOT), 'archive', OLD], capture_output=True, check=True).stdout
    tarfile.open(fileobj=io.BytesIO(raw)).extractall(d)
def put_new(d):
    for f in ['index.html', 'sw.js', 'manifest.webmanifest', 'quotes-symbols.json']: shutil.copy(ROOT / f, d / f)
    for f in ['icons', 'fonts']: shutil.copytree(ROOT / f, d / f, dirs_exist_ok=True)

async def main():
    tmp = Path(tempfile.mkdtemp()); site = tmp / 'site'; site.mkdir(); put_old(site); srv = serve(site); url = f'http://127.0.0.1:{srv.server_port}/'
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, accept_downloads=True, service_workers='block')
        await ctx.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(url); await pg.wait_for_function('window.__gongsi && window.__gongsi.S')
        await pg.evaluate(SEED, 7); await pg.reload(); await pg.wait_for_function('window.__gongsi && window.__gongsi.S'); await pg.wait_for_timeout(800)
        await pg.evaluate('() => window.__gongsi.flush()')
        old = await pg.evaluate(SNAP); ver = lambda: pg.evaluate("() => fetch('sw.js').then(r => r.text()).then(t => t.match(/gongsi-v([\\d.]+)/)[1])")
        v0 = await ver(); check(f'舊版 {v0} 造好假資料（{len(old["txns"])} 筆，含照片、固定收支、美股）', len(old['txns']) >= 600)
        await pg.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'backup'; G.render(); }")
        async with pg.expect_download() as dl: await pg.get_by_text('匯出備份檔').click()
        bak = tmp / 'old.json'; await (await dl.value).save_as(bak); await pg.wait_for_timeout(400); old = await pg.evaluate(SNAP)

        # 1. 原地升級
        put_new(site); await pg.reload(); await pg.wait_for_function('window.__gongsi && window.__gongsi.S'); await pg.wait_for_timeout(800)
        v1 = await ver(); new = await pg.evaluate(SNAP); print(f'── 原地升級 {v0} → {v1}')
        def same(tag, a, c):
            for k in ['txns', 'accounts', 'categories', 'recurring', 'annual', 'goals', 'budgets', 'lines', 'rules', 'months', 'settle', 'owed']:
                check(f'{tag}：{k} 沒變', a[k] == c[k], json.dumps([a[k], c[k]], ensure_ascii=False)[:300])
        same('升級', old, new)
        n = await pg.evaluate("async () => { let n = 0; for (let i = 0; i < 3; i++) if (await window.__gongsi.idbGet('img:p' + i)) n++; return n; }"); check('升級：憑證照片都在', n == 3, n)
        await pg.reload(); await pg.wait_for_function('window.__gongsi && window.__gongsi.S'); await pg.wait_for_timeout(500)
        check('升級：再打開一次，不會重複升級或重複記帳', (await pg.evaluate(SNAP))['txns'] == new['txns'])

        # 2. 舊備份在新手機還原
        print('── 舊備份在全新的手機還原')
        c2 = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); await c2.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
        p2 = await c2.new_page(); p2.on('pageerror', lambda e: errs.append(str(e))); p2.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await p2.goto(url); await p2.wait_for_function('window.__gongsi && window.__gongsi.S')
        await p2.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'backup'; G.render(); }")
        await p2.locator('input[type=file]').first.set_input_files(str(bak)); await p2.wait_for_timeout(1500)
        same('還原', old, await p2.evaluate(SNAP))
        n = await p2.evaluate("async () => { let n = 0; for (let i = 0; i < 3; i++) if (await window.__gongsi.idbGet('img:p' + i)) n++; return n; }"); check('還原：憑證照片都在', n == 3, n)

        # 3. 錯的檔案不能動到資料
        bad = tmp / 'bad.json'; bad.write_text('{"state": {"txns": 1}}', encoding='utf-8'); before = await p2.evaluate(SNAP)
        await p2.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'backup'; G.render(); }")
        await p2.locator('input[type=file]').first.set_input_files(str(bad)); await p2.wait_for_timeout(400); check('選錯檔案：資料沒有變動', (await p2.evaluate(SNAP)) == before)

        # 4. localStorage 滿了：要存得進 IndexedDB，也要提醒
        print('── 手機空間不夠時')
        r = await pg.evaluate('''async () => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error('QuotaExceededError'); };
          const G = window.__gongsi; G.S.txns[0].note = '滿了也要存'; await G.flush(); await new Promise(r => setTimeout(r, 300)); const t = document.querySelector('#toast').textContent, shown = document.querySelector('#toast').classList.contains('show');
          const saved = JSON.parse(await G.idbGet('state')).txns[0].note; Storage.prototype.setItem = o; await G.flush(); return { t, shown, saved, back: !!localStorage.getItem('gongsi-state') }; }''')
        check('另一份存不進去時，主要那份還是有存', r['saved'] == '滿了也要存', r); check('另一份存不進去時，畫面有提醒', r['shown'] and '備份' in r['t'], r); check('空間恢復後，兩份都有', r['back'], r)

        # 5. 分期：每期加起來要等於總額
        r = await pg.evaluate('() => [[1000,3],[9999,12],[100.5,6],[36,36]].map(([t, n]) => { const q = window.__gongsi.instPlan && window.__gongsi.instPlan(t, n); return q ? Math.round((q.first + q.per * (n - 1)) * 100) / 100 === t : null; })')
        if None not in r: check('分期：每期加起來等於總額', all(r), r)
        # 6. 訂單：成立 → 撥款 → 退款 → 刪掉收入會回到「等撥款」
        print('── 訂單')
        go = "() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'orders'; G.U.ordTab = 'open'; G.render(); }"
        n0 = await pg.evaluate('() => window.__gongsi.S.txns.length')
        async def add(buyer, price, ship):
            await pg.evaluate(go); await pg.get_by_role('button', name='＋ 新增訂單').click(); await pg.get_by_label('買家', exact=True).fill(buyer); await pg.get_by_label('金額', exact=True).fill(str(price)); await pg.get_by_label('運費', exact=True).fill(str(ship))
            await pg.get_by_role('button', name='儲存', exact=True).click(); await pg.wait_for_timeout(250)
        order = lambda who: pg.evaluate("w => { const G = window.__gongsi, o = G.S.orders.find(o => o.buyer === w); return { st: G.orderState(o), paid: G.S.txns.find(t => t.id === o.paidTxn) || null, refunds: (o.refunds || []).length }; }", who)
        await add('甲', 500, 38); check('訂單：新增後是待出貨，還沒記收入', (await order('甲'))['st'] == 'todo' and await pg.evaluate('() => window.__gongsi.S.txns.length') == n0)
        await pg.evaluate(go); await pg.locator('button.li', has_text='甲').first.click(); await pg.get_by_role('button', name='💰 已撥款').click(); await pg.wait_for_timeout(250)
        check('訂單：沒按出貨就按「已撥款」，登記畫面找得到那張單', await pg.get_by_label('實際進帳金額').input_value() == '462', await pg.get_by_label('實際進帳金額').input_value())
        if await pg.get_by_label('實際進帳金額').input_value() == '462':
            await pg.get_by_role('button', name='記成收入').click(); await pg.wait_for_timeout(250); o = await order('甲')
            check('訂單：撥款記成一筆 462 收入', o['st'] == 'done' and o['paid'] and o['paid']['amount'] == 462 and o['paid']['type'] == 'income', o)
            await pg.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'orders'; G.U.ordTab = 'done'; G.render(); }"); await pg.locator('button.li', has_text='甲').first.click(); await pg.get_by_role('button', name='退款給買家').click(); await pg.get_by_label('退款金額').fill('100'); await pg.get_by_role('button', name='記退款').click(); await pg.wait_for_timeout(250)
            check('訂單：退款記成一筆支出，連在訂單上', (await order('甲'))['refunds'] == 1 and await pg.evaluate('() => window.__gongsi.S.txns.length') == n0 + 2)
            await pg.evaluate("() => { const G = window.__gongsi, o = G.S.orders.find(o => o.buyer === '甲'); G.S.txns = G.S.txns.filter(t => t.id !== o.paidTxn); G.render(); }"); check('訂單：刪掉那筆收入，訂單回到等撥款', (await order('甲'))['st'] == 'got')
        check('全程沒有程式錯誤', not errs, errs[:3]); await b.close()
    srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
    print(f'\n{"全部通過" if not fails else str(len(fails)) + " 項沒過：" + "、".join(fails)}'); sys.exit(1 if fails else 0)
asyncio.run(main())
