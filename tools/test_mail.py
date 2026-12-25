"""自動記訂單測試：用編的信走一遍設定、新單、併單、出貨、取貨、撥款、還原。不連網，不用真的信箱。
用法（在 repo 根目錄）：python tools/test_mail.py"""
import asyncio, http.server, json, os, subprocess, sys, threading, time, urllib.request
from pathlib import Path
from datetime import datetime, timedelta, timezone
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent; SHOT = ROOT / '.shots'; SHOT.mkdir(exist_ok=True)
CHROME = next((c for c in ['/usr/bin/google-chrome', '/opt/pw-browsers/chromium', r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'] if os.path.exists(c)), None)
TW = timezone(timedelta(hours=8)); fails = []
def check(name, ok, extra=''):
    print(('✓ ' if ok else '✗ ') + name + ('' if ok else f'　{extra}'))
    if not ok: fails.append(name)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(s, *a): pass

NOW = datetime.now(TW).replace(hour=12, minute=0, second=0, microsecond=0) - timedelta(days=1)   # 都用昨天以前的時間，不會跑到未來
at = lambda d, h=0: int((NOW - timedelta(days=d) + timedelta(hours=h)).timestamp() * 1000)
day = lambda d: (NOW - timedelta(days=d)).strftime('%Y-%m-%d')
nid = [0]
def mail(frm, subject, body, t, **k): nid[0] += 1; return dict({'id': f'm{nid[0]}', 'from': frm, 'subject': subject, 'body': body, 'at': t}, **k)
def kpp(kind, key, items, total, t, **k):
    sub = {'new': '取貨付款訂單已生成, 等待您出貨', 'unpaid': '買家已拍下, 等待付款', 'paid': '買家已付款, 等待您出貨', 'done': '買家已完成訂單, 款項已計入餘額', 'cancel': '訂單已由買家取消'}[kind]
    rows = ''.join(f'<table><tr><td><div style="\n font-size: 13px;">{n}</div></td></tr></table><table><tr><td><div>{v}</div></td></tr></table><table><tr><td><div>{p}元 x {q}</div></td></tr></table>' for n, v, p, q in items)
    return mail('service@kapaipai.tw', '[交易通知]' + sub, f'<!doctype html><html><head><title></title><style>a {{ color: red }}</style></head><body><div>[交易通知]{sub}</div><div>說明文字。</div><a href="https://example.test/ck1/{nid[0]}/2?e={key}%2Bx" style="\n color: white" target="_blank"> 查看訂單 </a>{rows}<div>因信件大小限制，僅顯示前30項商品</div><div>總價: {total}</div><a href="https://example.test/x?e=same">管理訂閱</a></body></html>', t, **k)
def prints(orders, t): return mail('service@kapaipai.tw', '卡拍拍出貨單列印', ' -----\n工具: https://example.test/x.zip\n-----\n\n以下是您當前尚未出貨訂單的出貨單列印URL:\n' + ''.join(f'\n訂單 {n}\n買家 90000{i} {b} 商品總額 {p}元\n' + ('https://example.test/p\n' if i % 2 else '未建立物流\n') for i, (n, b, p) in enumerate(orders)), t, type='text/plain')
def ship(no, shop, item, price, fee, t):
    return mail('no-reply@sp88.com', '賣貨便：訂單成立通知', f'<p>親愛的會員，您好：</p><table><tr><td>訂單編號：</td> <td>&nbsp;<a href="https://example.test/o">{no}</a></td></tr><tr><td>賣場名稱：</td><td>&nbsp;<a href=\'https://example.test/s\'>{shop}</a></td></tr><tr><td>收件者資訊：</td><td>&nbsp;測*試<br>&nbsp;假門市 (假地址) 0900***000</td></tr></table><table><tr><td>商品名稱</td><td>單價</td><td>數量</td><td>小計</td></tr><tr><td>{item}</td><td>${price:,}</td><td>1</td><td>${price:,}</td></tr><tr><td>商品總額：</td><td>NT${price:,}&nbsp;</td></tr><tr><td>運費：</td><td>NT${fee}&nbsp;</td></tr><tr><td>訂單總額：</td><td>NT${price + fee:,}&nbsp;</td></tr></table>', t)
def got(no, t): return mail('no-reply@sp88.com', '賣貨便：買家完成取貨訂單通知', f'親愛的會員，您好：<br>訂單編號：<a href="https://example.test">{no}</a>，買家已完成取件！', t)
def late(no, t): return mail('no-reply@sp88.com', '賣貨便：買家未於3天內取貨', f'買家於3天內尚未領取包裹（訂單編號：{no}）', t)
def remit(st, a, b, p, t): return mail('no-reply@sp88.com', '賣貨便：會員帳戶提領匯款成功通知', f'已成功匯入【對帳單編號：{st}，統計期間：{a} ~ {b}，匯款日期：{p}】', t)
A, B = [('測試卡甲', '無標記', 10, 2), ('測試卡乙', 'SR', 9, 1)], [('&lt;小明的&gt;測試卡丙', 'U', 40, 1)]
ORD = "() => window.__gongsi.S.orders.map(o => ({ ...o, st: window.__gongsi.orderState(o) }))"

async def main():
    proc = subprocess.Popen(['node', str(ROOT / 'tools/mail-reader-local.mjs')], stdout=subprocess.PIPE, text=True); gas = f'http://127.0.0.1:{proc.stdout.readline().strip()}'
    post = lambda p, b='': urllib.request.urlopen(urllib.request.Request(gas + p, data=(b if isinstance(b, str) else json.dumps(b)).encode())).read()
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); url = f'http://127.0.0.1:{srv.server_port}/index.html'
    box = []
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); errs = []
            async def phone(w=390, hh=844):
                c = await b.new_context(viewport={'width': w, 'height': hh}, is_mobile=True, has_touch=True, service_workers='block'); await c.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
                g = await c.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); g.on('dialog', lambda d: asyncio.ensure_future(d.accept())); await g.goto(url); await g.wait_for_function('window.__gongsi && window.__gongsi.S'); await g.wait_for_timeout(300); return c, g
            async def page(g): await g.evaluate("() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'orders'; G.U.ordTab = 'open'; G.render(); }")
            async def connect(g):
                await page(g); await g.get_by_role('button', name='開始設定').click(); await g.get_by_label('小程式的網址').fill(gas + '/macros/s/abc/exec'); await g.get_by_role('button', name='連上').click()
            async def sync(g, *new):
                box.extend(new); post('/_mails', box); return await g.evaluate('() => window.__gongsi.mailSync(true)')
            async def find(g, **q): return [o for o in await g.evaluate(ORD) if all(o.get(k) == v for k, v in q.items())]
            inc = lambda g: g.evaluate("() => window.__gongsi.S.txns.filter(t => t.type === 'income')")

            print('── 第一次連上')
            _, a = await phone()
            await a.evaluate("""async d => { const G = window.__gongsi, S = G.S, c = n => S.categories.find(c => c.scope === 'biz' && c.kind === 'income' && c.name === n).id; S.settings.onboarded = true;
              S.accounts.push({ id: 'co', name: '公司戶', type: 'bank', initial: 0, order: 9, archived: false, closeDay: null, exclude: false, owner: 'biz' });
              S.orders.push({ id: 'hand', cat: c('賣貨便'), buyer: '她自己記的', item: '手動', price: 638, ship: 38, fee: 0, date: d, status: 'todo', line: 'cards', created: 1 }); await G.flush(); G.render(); }""", day(6))
            box += [kpp('new', 'OLD', A, 29, at(25)), kpp('done', 'OLD', A, 29, at(22)),                      # 結束很久的
                    ship('CM0000000001', '測試卡賣場', '測試卡丁', 300, 38, at(20)), got('CM0000000001', at(17)), remit('BM1', day(18), day(16), day(13), at(13)),
                    kpp('new', 'K1', A, 29, at(2)), ship('CM0000000002', '測試卡賣場', '測試卡戊', 600, 38, at(6)),
                    kpp('new', 'FAKE', A, 9999, at(1), labels=['SPAM']), mail('evil@example.test', '賣貨便：訂單成立通知', '訂單編號：CM0000000099 訂單總額：NT$5', at(1)),
                    mail('service@kapaipai.tw', '您好, 這是最近聯繫您的拍友', '聊聊', at(1))]
            post('/_mails', box); await page(a); await a.screenshot(path=str(SHOT / 'ml-off.png'))
            await a.get_by_role('button', name='開始設定').click(); await a.wait_for_timeout(200); await a.screenshot(path=str(SHOT / 'ml-setup.png'), full_page=True)
            await a.get_by_label('小程式的網址').fill('https://script.google.com/home'); await a.get_by_role('button', name='連上').click(); check('貼錯網址會說', '/exec' in await a.locator('.sheet').inner_text())
            for mode in ['down', 'html']:
                post('/_mode', mode); await a.get_by_label('小程式的網址').fill(gas + '/macros/s/abc/exec'); await a.get_by_role('button', name='連上').click(); await a.wait_for_timeout(700)
                check(f'連不上（{mode}）：說清楚，沒有存設定', '所有人' in await a.locator('.sheet').inner_text() and not await a.evaluate('() => window.__gongsi.S.settings.mail'))
            post('/_mode', 'ok'); await a.get_by_role('button', name='連上').click(); await a.locator('.sheet').wait_for(state='detached', timeout=20000)
            o = await a.evaluate(ORD); check('只帶進還在進行的：1 張新的，加上她手動的那張', sorted(x['price'] for x in o) == [29, 638], o)
            h = (await find(a, id='hand'))[0]; check('她自己記的那張接上信，內容沒被改', h['mail']['key'] == 'CM0000000002' and h['buyer'] == '她自己記的' and h['item'] == '手動', h)
            k = (await find(a, price=29))[0]; check('品項、張數看得懂', k['item'] == '測試卡甲 等 3 張' and k['date'] == day(2), k)
            check('過去的撥款沒有自動記帳', not await inc(a))
            c2, a2 = await phone(); await connect(a2); await a2.wait_for_timeout(700); check('別支手機拿同一個網址，讀不到', '別支手機' in await a2.locator('.sheet').inner_text()); await c2.close()

            print('── 之後自己更新')
            r = await sync(a); check('沒有新信，不會重複', len(await a.evaluate(ORD)) == 2 and r['add'] == 0, r)
            await sync(a, kpp('new', 'K2', B, 40, at(1, 1)), kpp('unpaid', 'K3', B, 40, at(1, 2)), prints([('70001', '買家甲', 29)], at(1, 3)))
            k1 = (await find(a, price=29))[0]; check('出貨單的信補上買家', k1['buyer'] == '買家甲' and k1['mail']['no'] == '70001' and k1['st'] == 'todo', k1)
            check('等付款的分得出來', len([x for x in await find(a, price=40) if x['mail'].get('unpaid')]) == 1)
            rem = await a.evaluate("() => window.__gongsi.reminders().filter(r => /待出貨/.test(r.title)).map(r => r.title)"); check('印了出貨單、等付款的不催出貨', rem == ['待出貨 2 張'], rem)   # 她手動的那張、還沒印單的那張
            await page(a); await a.wait_for_timeout(200); await a.screenshot(path=str(SHOT / 'ml-open.png'))
            await sync(a, prints([('70002', '買家甲', 69)], at(1, 4)))
            m = (await find(a, price=69)); g = [x for x in await a.evaluate(ORD) if x['st'] == 'cancel']
            check('同一個買家併單：新的變成合計，舊的收掉', len(m) == 1 and m[0]['buyer'] == '買家甲' and len(g) == 1 and g[0]['price'] == 29, [m, g])
            await sync(a, kpp('paid', 'K3', B, 40, at(1, 5)), prints([('70003', '買家乙', 40)], at(1, 6)))
            check('出貨單上不見了，就是已出貨', (await find(a, price=69))[0]['st'] == 'sent')
            await sync(a, kpp('done', 'K2', B, 69, at(0, -6)), kpp('cancel', 'K3', B, 40, at(0, -5)))
            check('完成 → 已取貨；取消 → 已取消', (await find(a, price=69))[0]['st'] == 'got' and (await find(a, price=40))[0]['st'] == 'cancel')
            await sync(a, kpp('new', 'K4', B, 50, at(0, -4)), kpp('new', 'K5', A, 29, at(0, -3)), kpp('done', 'K5', A, 79, at(0, -2)))
            check('沒印出貨單的併單，完成時也對得起來', (await find(a, price=79))[0]['st'] == 'got' and (await find(a, price=50))[0]['st'] == 'cancel')
            check('卡拍拍進餘額還不算收入', not await inc(a))
            otp = lambda t: mail('service@kapaipai.tw', '卡拍拍驗證碼', '驗證碼 123456', t)
            await sync(a, otp(at(0, -1))); rem = await a.evaluate("() => window.__gongsi.reminders().filter(r => /卡拍拍提領/.test(r.title)).map(r => [r.title, r.amt])"); check('有驗證碼信：提醒提領，金額先算好', rem == [['卡拍拍提領 2 張', 148]], rem)
            check('驗證碼沒有留在 App', '123456' not in await a.evaluate('() => JSON.stringify(window.__gongsi.S)'))
            await a.evaluate("() => { const G = window.__gongsi; G.U.tab = 'home'; G.U.page = null; G.render(); }"); await a.wait_for_timeout(200); await a.screenshot(path=str(SHOT / 'ml-home.png'))
            await a.get_by_role('button', name='已入帳').first.click(); await a.get_by_role('button', name='記成收入').click(); await a.wait_for_timeout(200)
            check('按一次就記好，提醒消失', [t['amount'] for t in await inc(a)] == [148] and not await a.evaluate("() => window.__gongsi.reminders().some(r => /卡拍拍提領/.test(r.title))"))

            print('── 賣貨便撥款')
            back = lambda: a.evaluate('t => { window.__gongsi.S.settings.mail.last = t; }', at(10))   # 測試的信日期往回跳，要讓 App 回頭找
            await back(); await sync(a, ship('CM0000000003', 'PLAKORO 測試賣場', '測試盒', 1200, 38, at(5)), late('CM0000000002', at(4)), got('CM0000000002', at(4, 1)), got('CM0000000003', at(4, 2)))
            await back(); await sync(a, remit('BM2', day(5), day(3), day(1), at(1))); t = [x for x in await inc(a) if x.get('mail')]
            check('自動記成收入，扣掉運費、分事業線、進公司戶', sorted((x['amount'], x['line'], x['acc'], x['date']) for x in t) == [(600, 'cards', 'co', day(1)), (1200, 'plakoro', 'co', day(1))], t)
            await a.evaluate("() => { const G = window.__gongsi; G.U.tab = 'home'; G.U.page = null; G.render(); }"); await a.wait_for_timeout(200); await a.screenshot(path=str(SHOT / 'ml-paid.png'))
            await a.evaluate("() => { window.__gongsi.S.settings.mail.seen = {}; }"); await back(); n = len(await inc(a)); no = len(await a.evaluate(ORD)); await sync(a)
            check('同樣的信重讀一次，訂單和收入都不重複', len(await inc(a)) == n and len(await a.evaluate(ORD)) == no, await a.evaluate(ORD))
            await a.evaluate("d => { const S = window.__gongsi.S; S.orders.push({ id: 'lost', cat: S.categories.find(c => c.name === '賣貨便').id, buyer: '沒取貨', item: '', price: 100, ship: 38, fee: 0, date: d, status: 'cancel', cancelFrom: 'sent', shipLost: true, line: 'cards', created: 1 }); }", day(9))
            await back(); await sync(a, ship('CM0000000005', '測試卡賣場', '測試卡庚', 700, 38, at(9)), got('CM0000000005', at(8)), remit('BM4', day(8), day(8), day(7), at(7)))
            check('沒取貨的運費從撥款扣掉，只扣一次', [x['amount'] for x in await inc(a) if x.get('mail') == 'BM4'] == [662] and (await find(a, id='lost'))[0].get('shipLostPaid')); n += 1
            await back(); await sync(a, ship('CM0000000004', '測試卡賣場', '測試卡己', 500, 38, at(3)), got('CM0000000004', at(2)))
            await a.evaluate("d => { const S = window.__gongsi.S; S.txns.push({ id: 'mine', type: 'income', amount: 490, acc: 'co', to: null, cat: S.categories.find(c => c.name === '賣貨便').id, note: '自己記的', date: d, created: 1, batch: null, rec: null }); }", day(0))
            await sync(a, remit('BM3', day(2), day(2), day(0), at(0, 0))); check('她已經自己記的收入，不再記一筆，也沒被動到', len(await inc(a)) == n + 1 and (await find(a, price=538))[0]['st'] == 'done' and next(x for x in await inc(a) if x['id'] == 'mine')['amount'] == 490)
            await sync(a, got('CM0000000077', at(0, 1))); check('不知道金額的單不亂猜', len(await inc(a)) == n + 1)

            print('── 故意弄壞')
            await page(a); await a.get_by_role('button', name='新增訂單').click(); box.append(kpp('new', 'K8', A, 31, at(0, 1))); post('/_mails', box); await a.evaluate('() => { window.__p = window.__gongsi.mailSync(true); }'); await a.wait_for_timeout(900)
            check('正在改訂單時先不套用', not await find(a, price=31)); await a.locator('.sheet .icon-btn').first.click()
            await a.evaluate('() => window.__p'); check('關掉後才套用', len(await find(a, price=31)) == 1)
            await a.evaluate("() => { const S = window.__gongsi.S; S.orders = S.orders.filter(o => o.price !== 79); }"); await sync(a); check('她刪掉的單不會再跑回來', not await find(a, price=79))
            await sync(a, kpp('new', 'K6', A, 29, at(0, 2))); await a.evaluate("() => { const o = window.__gongsi.S.orders.find(o => o.mail && o.mail.key === 'K6+x'); o.price = 25; }"); await sync(a, kpp('done', 'K6', A, 29, at(0, 3)))
            check('她改過的金額不會被信蓋掉', len(await find(a, price=25, st='got')) == 1, await a.evaluate(ORD))
            await sync(a, mail('service@kapaipai.tw', '[交易通知]買家已付款, 等待您出貨', '<div>改版了</div>', at(0, 4)), mail('no-reply@sp88.com', '賣貨便：訂單成立通知', '', at(0, 4))); check('看不懂的信跳過，不會壞掉', True)
            await a.evaluate('() => window.__gongsi.flush()'); before = await a.evaluate(ORD); post('/_mode', 'down'); await a.reload(); await a.wait_for_function('window.__gongsi && window.__gongsi.S'); await a.wait_for_timeout(2200)
            check('讀不到信時，帳照常能用、不變', await a.evaluate(ORD) == before); await page(a); check('畫面說讀不到', '讀不到信' in await a.locator('#ml-status').inner_text()); post('/_mode', 'ok')
            box.append(kpp('new', 'K7', A, 33, at(0, 5))); post('/_mails', box); await a.reload(); await a.wait_for_function('window.__gongsi && window.__gongsi.S'); await a.wait_for_timeout(2500); check('打開 App 不用按，自己讀', len(await find(a, price=33)) == 1)
            many = [kpp('new', f'X{i}', B, 1000 + i, at(0, 5) + i) for i in range(150)]; await sync(a, *many); check('一次很多封也讀得完', len([x for x in await a.evaluate(ORD) if x['price'] >= 1000 and x['cat'] == k['cat']]) == 150)
            for w, hh in [(360, 640), (390, 844)]:
                await a.set_viewport_size({'width': w, 'height': hh}); await page(a); await a.wait_for_timeout(150); check(f'{w} 寬沒有左右撐開', await a.evaluate('() => document.documentElement.scrollWidth <= innerWidth')); await a.screenshot(path=str(SHOT / f'ml-list-{w}.png'))
            await a.get_by_role('button', name='設定', exact=True).last.click(); await a.wait_for_timeout(200); await a.screenshot(path=str(SHOT / 'ml-opt.png')); await a.get_by_role('button', name='關掉自動記訂單').click(); check('關得掉，訂單留著', not await a.evaluate('() => window.__gongsi.S.settings.mail') and len(await find(a, price=33)) == 1)
            n2 = len(await a.evaluate(ORD)); await connect(a); await a.locator('.sheet').wait_for(state='detached', timeout=20000); check('關掉再開，同一個網址連得回來，不重複', bool(await a.evaluate('() => window.__gongsi.S.settings.mail')) and len(await a.evaluate(ORD)) - n2 <= 1, [n2, len(await a.evaluate(ORD))])
            r = await a.evaluate("() => !!window.__gongsi.S.settings.mailKey"); check('鑰匙有存好', r)
            check('沒有程式錯誤', not errs, errs[:3]); await b.close()
    finally: proc.kill()
    print(f'\n{"全部通過" if not fails else f"{len(fails)} 項沒過：" + "、".join(fails)}'); sys.exit(1 if fails else 0)
asyncio.run(main())
