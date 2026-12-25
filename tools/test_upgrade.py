"""升級測試：用假資料模擬手機從舊版升到現在這版，資料不能少、數字不能變。
用法（在 repo 根目錄）：python tools/test_upgrade.py [舊版的分支或 commit，預設找版本號不一樣的上一版]
需要：pip install playwright，電腦上有 Chrome 或 Edge。只用假資料，不連網。"""
import asyncio, http.server, io, json, os, re, shutil, subprocess, sys, tarfile, tempfile, threading
from datetime import date, timedelta
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
def version_at(ref):
    r = subprocess.run(['git', '-C', str(ROOT), 'show', f'{ref}:sw.js'], capture_output=True, text=True, encoding='utf-8'); m = re.search(r"gongsi-v([\d.]+)", r.stdout); return m and m[1]
def last_release():
    now = re.search(r"gongsi-v([\d.]+)", (ROOT / 'sw.js').read_text(encoding='utf-8'))[1]
    for c in subprocess.run(['git', '-C', str(ROOT), 'log', '--first-parent', '--format=%h', 'origin/main'], capture_output=True, text=True).stdout.split():
        if version_at(c) not in (None, now): return c
    return 'origin/main'
OLD = sys.argv[1] if len(sys.argv) > 1 else last_release()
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
    (ROOT / '.shots').mkdir(exist_ok=True)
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
        async with pg.expect_download() as dl: await pg.get_by_role('button', name=re.compile('匯出備份檔|備份到 iPhone')).click()   # 2.14 改了名字
        bak = tmp / 'old.json'; await (await dl.value).save_as(bak); await pg.wait_for_timeout(400); old = await pg.evaluate(SNAP)

        # 1. 原地升級
        put_new(site); await pg.reload(); await pg.wait_for_function('window.__gongsi && window.__gongsi.S'); await pg.wait_for_timeout(800)
        v1 = await ver(); new = await pg.evaluate(SNAP); print(f'── 原地升級 {v0} → {v1}')
        def same(tag, a, c):
            for k in ['txns', 'accounts', 'categories', 'recurring', 'annual', 'goals', 'budgets', 'lines', 'rules', 'months', 'settle', 'owed']:
                check(f'{tag}：{k} 沒變', a[k] == c[k], json.dumps([a[k], c[k]], ensure_ascii=False)[:300])
        same('升級', old, new)
        n = await pg.evaluate("async () => { let n = 0; for (let i = 0; i < 3; i++) if (await window.__gongsi.idbGet('img:p' + i)) n++; return n; }"); check('升級：憑證照片都在', n == 3, n)
        snaps = await pg.evaluate("async v => { const L = (await window.__gongsi.snapList()).filter(x => x.reason.startsWith('更新到 v' + v)); return { n: L.length, same: L.length ? JSON.parse(await window.__gongsi.idbGet(L[0].key)).txns.length : 0 }; }", v1)
        check('升級：自動留了一份升級前的快照', snaps['n'] == 1 and snaps['same'] == len(old['txns']), snaps)
        await pg.reload(); await pg.wait_for_function('window.__gongsi && window.__gongsi.S'); await pg.wait_for_timeout(500)
        check('升級：再打開一次，不會重複升級或重複記帳', (await pg.evaluate(SNAP))['txns'] == new['txns'])
        check('升級：再打開一次，不會重複留升級快照', await pg.evaluate("async v => (await window.__gongsi.snapList()).filter(x => x.reason.startsWith('更新到 v' + v)).length", v1) == 1)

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
        await pg.evaluate(go); await pg.locator('button.li-main', has_text='甲').first.click(); await pg.get_by_role('button', name='💰 已撥款').click(); await pg.wait_for_timeout(250)
        check('訂單：沒按出貨就按「已撥款」，登記畫面找得到那張單', await pg.get_by_label('實際進帳金額').input_value() == '462', await pg.get_by_label('實際進帳金額').input_value())
        if await pg.get_by_label('實際進帳金額').input_value() == '462':
            await pg.get_by_role('button', name='記成收入').click(); await pg.wait_for_timeout(250); o = await order('甲')
            check('訂單：撥款記成一筆 462 收入', o['st'] == 'done' and o['paid'] and o['paid']['amount'] == 462 and o['paid']['type'] == 'income', o)
            await pg.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'orders'; G.U.ordTab = 'done'; G.render(); }"); await pg.locator('button.li-main', has_text='甲').first.click(); await pg.get_by_role('button', name='退款給買家').click(); await pg.get_by_label('退款金額').fill('100'); await pg.get_by_role('button', name='記退款').click(); await pg.wait_for_timeout(250)
            check('訂單：退款記成一筆支出，連在訂單上', (await order('甲'))['refunds'] == 1 and await pg.evaluate('() => window.__gongsi.S.txns.length') == n0 + 2)
            await pg.evaluate("() => { const G = window.__gongsi, o = G.S.orders.find(o => o.buyer === '甲'); G.S.txns = G.S.txns.filter(t => t.id !== o.paidTxn); G.render(); }"); check('訂單：刪掉那筆收入，訂單回到等撥款', (await order('甲'))['st'] == 'got')

        # 7. 忘記密碼：先存上鎖的備份檔 → 清空 → 用原本的密碼還原，而且不會又被鎖住
        print('── 忘記密碼')
        c3 = await b.new_context(viewport={'width': 375, 'height': 667}, accept_downloads=True, service_workers='block'); await c3.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
        p3 = await c3.new_page(); p3.on('pageerror', lambda e: errs.append(str(e))); p3.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        ready = lambda: p3.wait_for_function('window.__gongsi && window.__gongsi.S')
        await p3.goto(url); await ready()
        await p3.evaluate(SEED, 11)
        await p3.evaluate("""async () => { const S = window.__gongsi.S, salt = 'salt', d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '1357')); S.settings.lock = { salt, hash: [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''), cred: null }; await window.__gongsi.flush(); }""")
        await p3.reload(); await ready(); await p3.wait_for_selector('#lock'); await p3.wait_for_timeout(500); b4 = await p3.evaluate(SNAP)
        await p3.get_by_role('button', name='忘記密碼').click(); wipe = p3.get_by_role('button', name='2. 清除這支手機上的資料'); save_ = p3.get_by_role('button', name='1. 存下備份檔')
        check('忘記密碼：還沒存備份檔，不能按清除', await wipe.is_disabled())
        await p3.wait_for_function("() => !document.querySelector('#forgot .btn.primary').disabled"); await p3.screenshot(path=str(ROOT / '.shots' / 'forgot.png'))
        async with p3.expect_download() as dl: await save_.click()
        lk = tmp / 'locked.json'; await (await dl.value).save_as(lk); raw = lk.read_text(encoding='utf-8')
        check('忘記密碼：備份檔是加密的，看不到內容', '"txns"' not in raw and '公司戶' not in raw and json.loads(raw)['kind'] == 'locked' and 'hash' not in raw)
        await wipe.click(); await p3.wait_for_selector('#lock', state='detached'); e = await p3.evaluate("async () => ({ n: window.__gongsi.S.txns.length, snaps: (await window.__gongsi.snapList()).length, img: !!(await window.__gongsi.idbGet('img:p0')) })")
        check('忘記密碼：清空後沒有留下記錄、快照、照片', e == {'n': 0, 'snaps': 0, 'img': False}, e)
        async def unlock_file(pin):
            await p3.locator('input[type=file]').first.set_input_files(str(lk)); await p3.wait_for_timeout(300)
            for k in pin: await p3.locator('.pinpad').get_by_role('button', name=k, exact=True).click()
            await p3.get_by_role('button', name='確定', exact=True).click(); await p3.wait_for_timeout(1800)
        await unlock_file('9999'); check('忘記密碼：密碼不對打不開，資料不變', await p3.evaluate('() => window.__gongsi.S.txns.length') == 0 and '密碼不對' in await p3.locator('#toast').text_content())
        await unlock_file('1357'); af = await p3.evaluate(SNAP); check('忘記密碼：用原本的密碼還原，記錄都回來', af['txns'] == b4['txns'] and af['settle'] == b4['settle'] and af['accounts'] == b4['accounts'])
        check('忘記密碼：照片也回來', await p3.evaluate("async () => !!(await window.__gongsi.idbGet('img:p0'))"))
        await p3.reload(); await ready(); await p3.wait_for_timeout(500); check('忘記密碼：還原後不會又被舊密碼鎖住', await p3.locator('#lock').count() == 0)

        # 8. 用 Face ID 換新密碼（Chrome 的模擬驗證器；iPhone 的 Face ID 要實機看）
        print('── 用 Face ID 換新密碼')
        c4 = await b.new_context(viewport={'width': 375, 'height': 667}, service_workers='block'); await c4.route(lambda u: 'localhost' not in u, lambda r: r.abort())
        p4 = await c4.new_page(); p4.on('pageerror', lambda e: errs.append(str(e))); p4.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        cdp = await c4.new_cdp_session(p4); await cdp.send('WebAuthn.enable')
        auth = (await cdp.send('WebAuthn.addVirtualAuthenticator', {'options': {'protocol': 'ctap2', 'transport': 'internal', 'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True}}))['authenticatorId']
        face = lambda ok: cdp.send('WebAuthn.setUserVerified', {'authenticatorId': auth, 'isUserVerified': ok})
        ready4 = lambda: p4.wait_for_function('window.__gongsi && window.__gongsi.S')
        async def type_pin(box, pin):
            for ch in pin: await p4.locator(box).get_by_role('button', name=ch, exact=True).click()
        async def new_pin(a, c):
            for x in (a, c):
                await type_pin('.sheet .pinpad', x); await p4.locator('.sheet').get_by_role('button', name='確定').click(); await p4.wait_for_timeout(350)
        lock = lambda: p4.evaluate('() => window.__gongsi.S.settings.lock')
        page_ = lambda: p4.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = null; G.render(); }")
        await p4.goto(f'http://localhost:{srv.server_port}/'); await ready4(); await p4.evaluate(SEED, 7); await p4.reload(); await ready4(); await p4.wait_for_timeout(500); await page_()
        await p4.get_by_text('App 鎖、Face ID', exact=True).click(); await p4.get_by_role('button', name='開啟 App 鎖').click(); await p4.wait_for_timeout(350); await new_pin('1357', '1357'); await p4.wait_for_function('() => (window.__gongsi.S.settings.lock || {}).cred')
        L0 = await lock(); n0 = await p4.evaluate('() => window.__gongsi.S.txns.length'); await p4.evaluate('() => window.__gongsi.flush()')
        await face(False); await p4.reload(); await ready4(); await p4.wait_for_selector('#lock'); await p4.wait_for_timeout(600)
        await p4.get_by_role('button', name='忘記密碼').click(); await p4.wait_for_timeout(300); await p4.screenshot(path=str(ROOT / '.shots' / 'forgot-faceid.png'))
        go = p4.locator('#forgot').get_by_role('button', name='用 Face ID 換新密碼')
        await go.click(); await p4.wait_for_timeout(800); check('Face ID 沒通過：還是鎖著，密碼沒變', await p4.locator('#lock').count() == 1 and await lock() == L0)
        await face(True); await go.click(); await p4.wait_for_selector('#lock', state='detached'); await p4.wait_for_timeout(350)
        await new_pin('2468', '2469'); check('兩次輸入不一樣：密碼沒變', await lock() == L0)
        await p4.evaluate('() => window.__gongsi.flush()'); await face(False); await p4.reload(); await ready4(); await p4.wait_for_selector('#lock'); await p4.wait_for_timeout(600)
        await p4.get_by_role('button', name='忘記密碼').click(); await face(True); await go.click(); await p4.wait_for_selector('#lock', state='detached'); await p4.wait_for_timeout(350); await new_pin('2468', '2468'); await p4.wait_for_timeout(300)
        L1 = await lock(); check('換好新密碼：雜湊和鹽都換了，Face ID 留著，記錄沒少', L1['hash'] != L0['hash'] and L1['salt'] != L0['salt'] and L1['cred'] == L0['cred'] and await p4.evaluate('() => window.__gongsi.S.txns.length') == n0)
        await p4.evaluate('() => window.__gongsi.flush()'); await face(False); await p4.reload(); await ready4(); await p4.wait_for_selector('#lock'); await p4.wait_for_timeout(600)
        await type_pin('#lock .pinpad', '1357'); await p4.wait_for_timeout(300); check('舊密碼打不開了', await p4.locator('#lock').count() == 1)
        for _ in range(4): await p4.locator('#lock').get_by_role('button', name='⌫').click()
        await type_pin('#lock .pinpad', '2468'); await p4.wait_for_timeout(300); check('新密碼打得開', await p4.locator('#lock').count() == 0)
        # 9. 撤銷匯入：匯入後改過的留下來，其他刪掉
        print('── 撤銷匯入')
        c5 = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); await c5.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
        p5 = await c5.new_page(); p5.on('pageerror', lambda e: errs.append(str(e))); said = []
        p5.on('dialog', lambda d: (said.append(d.message), asyncio.ensure_future(d.accept())))
        await p5.goto(url); await p5.wait_for_function('window.__gongsi && window.__gongsi.S'); await p5.evaluate(SEED, 5); await p5.reload(); await p5.wait_for_function('window.__gongsi && window.__gongsi.S'); await p5.wait_for_timeout(500)
        n5 = await p5.evaluate('() => window.__gongsi.S.txns.length'); csv = tmp / 'mp.csv'
        csv.write_text('日期,類型,金額,帳戶,分類,備註\n' + ''.join(f'2026/06/{i + 1:02d},支出,{100 + i},測試錢包,測試類別,匯入{i}\n' for i in range(8)), encoding='utf-8-sig')
        go5 = lambda s: p5.evaluate("s => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = s; G.render(); }", s)
        async def bring():
            await go5('import'); await p5.locator('input[type=file][accept*=csv]').set_input_files(str(csv)); await p5.get_by_role('button', name='匯入 8 筆').click(); await p5.wait_for_timeout(400); await p5.get_by_role('button', name='稍後再校正').click()
        async def undo5():
            said.clear(); await go5('import'); await p5.get_by_role('button', name='撤銷', exact=True).first.click(); await p5.wait_for_timeout(400)
        left = lambda: p5.evaluate("() => window.__gongsi.S.txns.filter(t => /^匯入/.test(t.note) || t.note === '改備註').map(t => [t.note, t.batch, t.ed || 0, t.amount])")
        await bring(); check('匯入 8 筆', await p5.evaluate('() => window.__gongsi.S.txns.length') == n5 + 8)
        async def edit(note, new):   # 打開編輯畫面，改備註（或原樣）存回去
            await p5.evaluate("n => { const G = window.__gongsi; G.U.tab = 'home'; G.U.page = null; G.render(); G.openEditor(G.S.txns.find(t => t.note === n)); }", note); await p5.wait_for_timeout(350)
            if new: await p5.get_by_label('備註', exact=True).fill(new)
            await p5.get_by_role('button', name='儲存變更').click(); await p5.wait_for_timeout(400)
        await edit('匯入0', '改備註'); await edit('匯入1', None)
        st = {x[0]: x[2] for x in await left()}; check('只有真的改過的才有記號', st['改備註'] == 1 and st['匯入1'] == 0, st)
        await p5.evaluate("() => { const f = n => window.__gongsi.S.txns.find(t => t.note === n); f('匯入2').photos = ['zz']; }")
        await undo5(); L = await left(); check('撤銷匯入：改過的 2 筆留下、其他 6 筆刪掉、原本的記錄沒少', sorted(x[0] for x in L) == ['匯入2', '改備註'] and all(x[1] is None and x[2] == 0 for x in L) and await p5.evaluate('() => window.__gongsi.S.txns.length') == n5 + 2, L)
        check('確認視窗寫對筆數', '刪除這次匯入的 6 筆' in said[0] and '改過的 2 筆會留下來' in said[0] and '認不出來' not in said[0], said)
        check('留下的記錄用到的帳戶、類別還在', await p5.evaluate("() => { const S = window.__gongsi.S; return S.txns.every(t => S.accounts.some(a => a.id === t.acc) && (!t.cat || S.categories.some(c => c.id === t.cat))); }"))
        await p5.evaluate("() => { const S = window.__gongsi.S; S.txns = S.txns.filter(t => !/^匯入|改備註/.test(t.note)); }")
        await bring(); await p5.evaluate("() => { delete window.__gongsi.S.imports.at(-1).ed; }"); await undo5()
        check('更早以前的匯入：先講明認不出來，沒改過的照舊刪光', '認不出來' in said[0] and await p5.evaluate('() => window.__gongsi.S.txns.length') == n5, said)
        # 8. 提醒按得掉、公司帳結得清
        print('── 提醒和公司帳')
        c6 = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block', accept_downloads=True); await c6.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
        p6 = await c6.new_page(); p6.set_default_timeout(6000); p6.on('pageerror', lambda e: errs.append(str(e))); said6 = []
        p6.on('dialog', lambda d: (said6.append(d.message), asyncio.ensure_future(d.accept('test-pass-1')))); await p6.goto(url); await p6.wait_for_function('window.__gongsi && window.__gongsi.S')
        D = lambda n: (date.today() + timedelta(days=n)).isoformat()
        await p6.evaluate("""([pay, close, d0, dm1, dm9, d1, d2, d20]) => { const G = window.__gongsi, S = G.S, c = (s, k, n) => S.categories.find(x => x.scope === s && x.kind === k && x.name === n).id, A = n => S.accounts.find(a => a.name === n);
          S.accounts.push({ id: 'co', name: '公司戶', type: 'bank', initial: 0, order: 9, archived: false, owner: 'biz' }); const card = A('信用卡'), bank = A('元大銀行'); card.payDay = +pay.slice(8); card.closeDay = +close.slice(8);
          const add = (id, o) => S.txns.push(Object.assign({ id, to: null, cat: null, note: '', created: 1e12, batch: null, rec: null }, o));
          add('old', { type: 'expense', amount: 1000, acc: card.id, cat: c('per', 'expense', '餐飲'), date: dm9 }); add('new', { type: 'expense', amount: 300, acc: card.id, cat: c('per', 'expense', '餐飲'), date: d0 });
          add('inc', { type: 'income', amount: 5000, acc: bank.id, cat: c('biz', 'income', '卡拍拍'), date: dm1 });
          S.recurring.push({ id: 'r1', type: 'expense', amount: 9000, acc: bank.id, to: null, cat: c('per', 'expense', '居住'), note: '房租', freq: 'monthly', day: +d1.slice(8), next: d1, end: null, active: true, remind: true }, { id: 'r2', type: 'expense', amount: 499, acc: bank.id, to: null, cat: c('per', 'expense', '電信網路'), note: '電信費', freq: 'monthly', day: +d2.slice(8), next: d2, end: null, active: true });
          S.annual.push({ id: 'a1', name: '強制險', amount: 1200, cat: c('per', 'expense', '其他'), acc: bank.id, month: +d20.slice(5, 7), day: +d20.slice(8), auto: false, active: true, lastYear: null });
          for (const [id, cat, st] of [['o1', '卡拍拍', 'todo'], ['o2', '賣貨便', 'got']]) S.orders.push({ id, cat: c('biz', 'income', cat), buyer: id, item: '', price: 500, ship: 0, fee: 20, cost: 300, date: dm9, status: st, sentAt: dm9, gotAt: st === 'got' ? '2020-01-01' : null, created: 1 });
          G.render(); return G.flush(); }""", [D(3), D(-5), D(0), D(-1), D(-9), D(1), D(2), D(20)])
        st6 = lambda: p6.evaluate("() => { const S = window.__gongsi.S; return { t: S.txns.length, r: S.recurring, a: S.annual, o: S.orders, z: S.settings.settleZero || null }; }")
        rem = lambda: p6.evaluate("() => window.__gongsi.reminders().map(x => x.title)")
        n0 = await rem(); check('提醒：六種都有出現', len(n0) == 6, n0)
        check('卡費：只算這期要繳的，結帳後新刷的不算', await p6.evaluate("() => window.__gongsi.reminders()[0].amt") == 1000)
        base = await st6()
        await p6.get_by_role('button', name='信用卡費：已繳').click(); await p6.locator('.sheet .li', has_text='元大銀行').click(); await p6.wait_for_timeout(120)
        tr = await p6.evaluate("() => { const S = window.__gongsi.S, t = S.txns.at(-1); return [t.type, t.amount, S.accounts.find(a => a.id === t.acc).name, S.accounts.find(a => a.id === t.to).name]; }"); gone = '信用卡費' not in await rem()
        await p6.get_by_role('button', name='復原').click(); await p6.wait_for_timeout(120); check('卡費「已繳」選帳戶：補記一筆轉帳、提醒消失，復原後都回來', tr == ['transfer', 1000, '元大銀行', '信用卡'] and gone and await rem() == n0 and await st6() == base, tr)
        async def tap(label, gone):
            press = lambda: p6.get_by_role('button', name=label).click()
            await press(); await (p6.get_by_text('只關掉提醒', exact=False).first.click() if '卡費' in label else asyncio.sleep(0)); await p6.wait_for_timeout(120); a = await rem(); ok = not any(gone in x for x in a) and len(a) == len(n0) - 1
            await p6.get_by_role('button', name='復原').click(); await p6.wait_for_timeout(120); back = await rem() == n0 and await st6() == base
            check(f'提醒「{gone}」：按了消失，按復原又回來、資料一樣', ok and back, [a, await rem()])
            await press(); await (p6.get_by_text('只關掉提醒', exact=False).first.click() if '卡費' in label else asyncio.sleep(0)); await p6.wait_for_timeout(80); n0.remove(next(x for x in n0 if gone in x)); base.clear(); base.update(await st6())
        for lb, g in [('信用卡費：已繳', '信用卡費'), ('房租：已付', '房租'), ('電信費：知道了', '電信費'), ('待出貨 1 張：都寄了', '待出貨'), ('強制險：已付', '強制險')]: await tap(lb, g)
        await p6.get_by_role('button', name='已入帳').click(); await p6.get_by_text('只標成已撥款').click(); await p6.wait_for_timeout(120)
        s = await st6(); check('賣貨便撥款：記過的收入不會重複記，提醒全部清空', await rem() == [] and s['t'] == 3, await rem())
        await p6.reload(); await p6.wait_for_function('window.__gongsi && window.__gongsi.S'); check('重新打開後，按掉的提醒不會跑回來', await rem() == [], await rem())
        await p6.evaluate("() => { const G = window.__gongsi; G.U.tab = 'wallet'; G.render(); }"); due = lambda: p6.evaluate('() => window.__gongsi.settlement().due'); bal6 = await due()
        for how, add in [('幫我補記一筆', 1), ('直接結清', 0)]:
            await p6.get_by_role('button', name='已經轉好了', exact=True).click(); await p6.get_by_role('button', name=how).click(); await p6.wait_for_timeout(120); z = [await due(), (await st6())['t'] - 3]
            await p6.get_by_role('button', name='復原').click(); await p6.wait_for_timeout(120); check(f'公司帳「{how}」：變成 0，復原後跟原本一樣', bal6 == 5000 and z == [0, add] and await due() == bal6 and (await st6())['t'] == 3, [bal6, z, await due()])
        # 每週的提醒按過「已付」又自己記一筆：下週還是要提醒
        wk = await p6.evaluate("""async ([d0, d7]) => { const G = window.__gongsi, S = G.S, keep = JSON.stringify(S.recurring), n = S.txns.length, cat = S.categories.find(c => c.name === '交通').id, acc = S.accounts[0].id;
          S.recurring = [{ id: 'w', type: 'expense', amount: 200, acc, to: null, cat, note: '', freq: 'weekly', day: 1, next: d0, end: null, active: true, remind: true }]; G.reminders()[0].done();
          S.txns.push({ id: 'wt', type: 'expense', amount: 200, acc, to: null, cat, note: '', date: d0, created: Date.now() }); G.runRecurring(); const r = S.recurring[0].next;
          S.recurring = [{ id: 'q', type: 'transfer', amount: 5, acc, to: 'co', cat: null, note: '', freq: 'monthly', day: 1, next: d0, end: null, active: true, noSettle: true }]; G.runRecurring(); const q = S.txns.at(-1).noSettle;
          S.txns.length = n; S.recurring = JSON.parse(keep); await G.flush(); return [r === d7, q]; }""", [D(0), D(7)]); check('每週提醒：按過已付又自己記，下週照樣提醒；固定轉帳會記得「不算公私往來」', wk == [True, True], wk)
        # 固定收支：第一次的日期還沒到，先不記帳
        await p6.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'recurring'; G.render(); }"); await p6.get_by_text('＋ 新增固定收支').click(); await p6.get_by_text('只提醒我').click()
        await p6.get_by_role('button', name='娛樂').first.click(); await p6.get_by_role('button', name='9', exact=True).click(); await p6.get_by_label('日期').fill(D(4)); await p6.get_by_role('button', name='儲存').click(); await p6.wait_for_timeout(150)
        s = await st6(); check('新增固定收支：只存設定，不會先記一筆', s['t'] == 3 and s['r'][-1]['next'] == D(4) and s['r'][-1].get('remind') is True and s['r'][-1]['amount'] == 9, s['r'][-1])
        # 舊的 GitHub 備份檔還讀得回來；手機上留下的金鑰會清掉
        txt = await p6.evaluate("async () => { const G = window.__gongsi, salt = new Uint8Array(16).fill(7), st = JSON.parse(JSON.stringify(G.S)); st.txns = st.txns.slice(0, 2); return G.cloudSeal(await G.cloudDeriveKey('test-pass-1', salt, 310000), salt, 310000, { state: st }); }")
        cf = tmp / 'ledger.json'; cf.write_text(txt, encoding='utf-8'); await p6.evaluate("async () => { const G = window.__gongsi; await G.idbSet('cloud:cfg', { token: 'x' }); G.U.page = 'backup'; G.render(); }")
        await p6.locator('input[type=file]').first.set_input_files(str(cf)); await p6.wait_for_timeout(1500); check('以前的 GitHub 備份檔：輸入密碼還原得回來', (await st6())['t'] == 2, said6)
        await p6.reload(); await p6.wait_for_function('window.__gongsi && window.__gongsi.S'); await p6.wait_for_timeout(400); check('手機上不會留著舊的 GitHub 金鑰', not await p6.evaluate("() => window.__gongsi.idbGet('cloud:cfg')"))
        check('備份頁和設定頁都沒有 GitHub', await p6.evaluate("() => { const G = window.__gongsi; return ['backup', null, 'stocks'].every(p => { G.U.tab = 'settings'; G.U.page = p; G.render(); return !/GitHub/i.test(document.querySelector('#view').textContent); }); }"))
        check('全程沒有程式錯誤', not errs, errs[:3]); await b.close()
    srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
    print(f'\n{"全部通過" if not fails else str(len(fails)) + " 項沒過：" + "、".join(fails)}'); sys.exit(1 if fails else 0)
asyncio.run(main())
