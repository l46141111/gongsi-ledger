"""自動備份測試：用假資料走一遍設定、備份、斷線、額度用完、換手機拿回來。不連網。
用法（在 repo 根目錄）：python tools/test_backup.py [備份空間的網址，預設在電腦上跑 backup-space/]"""
import asyncio, http.server, json, os, subprocess, sys, threading, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent; SHOT = ROOT / '.shots'; SHOT.mkdir(exist_ok=True)
CHROME = next((c for c in ['/usr/bin/google-chrome', r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'] if os.path.exists(c)), None)
fails = []
def check(name, ok, extra=''):
    print(('✓ ' if ok else '✗ ') + name + ('' if ok else f'　{extra}'))
    if not ok: fails.append(name)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(s, *a): pass
READY = 'window.__gongsi && window.__gongsi.S'
SEED = '''async () => { const G = window.__gongsi, S = G.S, c = S.categories.find(c => c.scope === 'per' && c.kind === 'expense'); S.settings.onboarded = true;
  for (let i = 0; i < 40; i++) S.txns.push({ id: 't' + i, type: 'expense', amount: 100 + i, acc: S.accounts[0].id, to: null, cat: c.id, note: '假資料祕密字串', date: '2026-01-05', created: 1e12 + i, batch: null, rec: null });
  const png = await (await fetch('icons/icon-192.png')).blob(); for (let i = 0; i < 3; i++) { await G.idbSet('img:p' + i, png); S.txns[i].photos = ['p' + i]; } S.txns[5].photos = ['gone'];
  await G.flush(); G.render(); }'''
BACKUP = "() => { const G = window.__gongsi; G.U.tab = 'settings'; G.U.page = 'backup'; G.render(); }"
CORE = "() => { const S = JSON.parse(JSON.stringify(window.__gongsi.S)); return { t: S.txns, a: S.accounts, c: S.categories }; }"

async def main():
    real = len(sys.argv) > 1; proc = None
    if real: space = sys.argv[1]
    else:
        proc = subprocess.Popen(['node', str(ROOT / 'tools/backup-space-local.mjs')], stdout=subprocess.PIPE, text=True); space = f'http://127.0.0.1:{proc.stdout.readline().strip()}'
    def ctl(method='GET', body=None):
        return json.loads(urllib.request.urlopen(urllib.request.Request(space + '/_test', method=method, data=json.dumps(body).encode() if body else None)).read())
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); url = f'http://127.0.0.1:{srv.server_port}/index.html'
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); errs = []
            async def phone(w=390, hh=844):
                c = await b.new_context(viewport={'width': w, 'height': hh}, is_mobile=True, has_touch=True, service_workers='block'); await c.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
                g = await c.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); g.on('dialog', lambda d: asyncio.ensure_future(d.accept())); await g.goto(url); await g.wait_for_function(READY); await g.wait_for_timeout(400); return c, g
            async def setup(g, pw=None):
                await g.evaluate(BACKUP); await g.get_by_role('button', name='開始設定').click(); await g.get_by_label('備份空間的網址').fill(space + '/'); await g.get_by_role('button', name='下一步').click()
                await g.get_by_label('備份密碼').wait_for()
                if pw: await g.get_by_label('備份密碼').fill(pw)
            stat = lambda g: g.evaluate("() => { const A = window.__gongsi.AB; return A && { at: A.at, n: A.n, slot: A.slot, err: A.err, photos: A.photos.length }; }")

            print('── 第一次設定'); c1, a = await phone(); await a.evaluate(SEED)
            await a.evaluate(BACKUP); await a.screenshot(path=str(SHOT / 'ab-off.png')); await a.get_by_role('button', name='開始設定').click(); await a.wait_for_timeout(200); await a.screenshot(path=str(SHOT / 'ab-step1.png'))
            await a.get_by_label('備份空間的網址').fill(url.replace('/index.html', '')); await a.get_by_role('button', name='下一步').click(); await a.wait_for_timeout(500); check('貼錯網址：說清楚，不會往下走', '不是備份空間' in await a.locator('.sheet').inner_text()); await a.keyboard.press('Escape')
            await setup(a); pw = await a.get_by_label('備份密碼').input_value(); check('自動產生密碼', len(pw) == 19, pw)
            await a.get_by_role('button', name='打開自動備份').click(); await a.wait_for_timeout(200); check('沒確認密碼存好，不會開', '先把密碼存好' in await a.locator('.sheet').inner_text() and await stat(a) is None); await a.screenshot(path=str(SHOT / 'ab-step2.png'))
            await a.get_by_text('我把網址和密碼存在別的地方了').click()
            if not real:
                ctl('POST', {'mode': 'nophoto'}); await a.get_by_role('button', name='打開自動備份').click(); await a.get_by_text('第一次備份沒成功', exact=False).wait_for(); check('第一次備份傳到一半斷線：說清楚', True); ctl('POST', {'mode': 'ok'})
            await a.get_by_role('button', name='打開自動備份').click(); await a.locator('.sheet').wait_for(state='detached', timeout=120000)
            s = await stat(a); check('設定完馬上備份：40 筆、3 張照片', s['n'] == 40 and s['photos'] == 3 and not s['err'], s); await a.wait_for_timeout(300); await a.screenshot(path=str(SHOT / 'ab-on.png'))
            if not real:
                f = ctl(); check('存上去的東西看不到內容', len(f) == 5 and not any('祕密'.encode().decode('latin1') in x['head'] or 'PNG' in x['head'] or pw in x['head'] for x in f), [x['k'] for x in f])

            await a.reload(); await a.wait_for_function(READY); await a.wait_for_timeout(500)
            print('── 自己備份'); await a.evaluate('() => { const G = window.__gongsi; G.S.txns[0].note = "改過"; G.AB.at -= 120e3; return G.flush(); }'); t0 = s['at']
            await a.wait_for_timeout(17500); s2 = await stat(a); check('改一筆，不用按，十幾秒後自己備份', s2['at'] > t0 and s2['slot'] == s['slot'], [s, s2])
            await a.reload(); await a.wait_for_function(READY); await a.wait_for_timeout(700); s3 = await stat(a); check('沒改東西，重開不會一直重複傳', s3['at'] == s2['at'], [s2, s3])
            await a.evaluate('() => window.__gongsi.flush()'); await a.reload(); await a.wait_for_function(READY); await a.wait_for_timeout(1500); s4 = await stat(a); check('改完就關掉，下次打開自動補上', s4['at'] > s3['at'], [s3, s4])
            check('筆數沒大變，用同一份', s4['slot'] == s['slot'])
            await c1.set_offline(True); await a.evaluate('() => { window.__gongsi.S.txns[1].note = "離線記的"; return window.__gongsi.flush(); }'); await a.evaluate('() => window.__gongsi.abBackup()'); s5 = await stat(a)
            await c1.set_offline(False); await a.wait_for_timeout(1500); s6 = await stat(a); check('沒網路時記帳照常，連上網自動補備份', s5['at'] == s4['at'] and s6['at'] > s5['at'], [s5, s6])

            if not real:
                print('── 出狀況的時候')
                for mode, word in [('full', '不會收費'), ('down', '連不上')]:
                    ctl('POST', {'mode': mode}); await a.evaluate('() => window.__gongsi.flush()'); await a.evaluate(BACKUP); await a.get_by_role('button', name='現在備份').click(); await a.wait_for_timeout(600)
                    t = await a.locator('#ab-status').inner_text(); check(f'{mode}：畫面說清楚，上次的時間還在', word in t and '上次成功' in t, t)
                await a.evaluate("() => { const G = window.__gongsi; G.AB.at -= 4 * 864e5; G.U.tab = 'home'; G.U.page = null; G.render(); }"); check('停了超過 3 天：首頁提醒', await a.get_by_text('自動備份停了').count() == 1); await a.screenshot(path=str(SHOT / 'ab-late.png'))
                ctl('POST', {'mode': 'ok'}); await a.evaluate('() => window.__gongsi.abBackup(true)'); await a.evaluate("() => window.__gongsi.render()"); check('恢復後：提醒消失', await a.get_by_text('自動備份停了').count() == 0 and not (await stat(a))['err'])
                await a.evaluate("() => { const G = window.__gongsi; G.AB.at -= 4 * 864e5; return G.idbSet('ab:cfg', G.AB); }"); ctl('POST', {'mode': 'lost'}); n = len(ctl()); await a.evaluate('() => { window.__gongsi.AB.slot = null; }')
                for _ in range(3): await a.evaluate('() => window.__gongsi.abBackup(true)'); await a.wait_for_timeout(1100)
                k = len(ctl()); check('存好了但回覆斷掉：重試用同一份，不會越存越多', k == n + 1 and (await stat(a))['err'], [n, k]); ctl('POST', {'mode': 'ok'})
                await a.reload(); await a.wait_for_function(READY); await a.wait_for_timeout(1500); check('4 天沒開 App：打開就補備份，不會誤報停了', await a.get_by_text('自動備份停了').count() == 0 and not (await stat(a))['err'], await stat(a))
                await a.evaluate("async () => { const G = window.__gongsi; await G.idbSet('img:bad', 'x'); await G.idbSet('img:good', await G.idbGet('img:p0')); G.S.txns[6].photos = ['bad']; G.S.txns[7].photos = ['good']; await G.flush(); await G.abBackup(true); }"); s = await stat(a); check('一張照片壞掉，後面的照樣備份', s['photos'] == 4 and not s['err'], s)
                ctl('POST', {'mode': 'space', 'put': [['photo/huge', {'size': 981 * 1024 * 1024}]]}); await a.evaluate('() => window.__gongsi.abBackup(true)'); s = await stat(a); check('空間滿了：說清楚，不會收費', '滿了' in (s['err'] or ''), s)
                ctl('POST', {'mode': 'ok', 'del': 'photo/huge'}); await a.evaluate('() => window.__gongsi.abBackup(true)')
            old = await a.evaluate(CORE); keep = (await stat(a))['slot']

            print('── 換手機'); c2, d = await phone(360, 640)
            await setup(d, 'wrong-password'); await d.get_by_role('button', name='連上').click(); await d.get_by_text('備份密碼不對').wait_for(); check('密碼打錯：進不去，也不會存設定', await stat(d) is None)
            await d.get_by_label('備份密碼').fill(pw); await d.get_by_role('button', name='連上').click(); await d.get_by_role('button', name='還原', exact=True).first.wait_for(); await d.screenshot(path=str(SHOT / 'ab-restore.png'))
            await d.get_by_role('button', name='還原', exact=True).first.click(); await d.locator('.sheet').wait_for(state='detached'); await d.wait_for_timeout(300)
            check('新手機拿回來：每一筆、帳戶、類別都一樣', await d.evaluate(CORE) == old)
            if not real: check('設定時沒看過的照片也拿得回來', await d.evaluate("async () => !!(await window.__gongsi.idbGet('img:good'))"))
            check('照片也拿回來，而且一模一樣', await d.evaluate("async () => { const o = new Uint8Array(await (await fetch('icons/icon-192.png')).arrayBuffer()); for (let i = 0; i < 3; i++) { const b = await window.__gongsi.idbGet('img:p' + i); if (!b) return false; const u = new Uint8Array(await b.arrayBuffer()); if (u.length !== o.length || u.some((x, j) => x !== o[j])) return false; } return true; }"))
            over = await d.evaluate('document.documentElement.scrollWidth - innerWidth'); check('360 寬沒有左右撐開', over <= 0, over)

            print('── 不能蓋掉好的備份')
            await a.evaluate('() => { const G = window.__gongsi; G.S.txns = G.S.txns.slice(0, 5); return G.flush(); }'); await a.wait_for_timeout(1100); await a.evaluate('() => window.__gongsi.abBackup(true)'); s = await stat(a)
            check('筆數突然少很多：另存一份，原本的還在', s['slot'] != keep and s['n'] == 5 and await a.evaluate('async k => (await window.__gongsi.abFetch(k)).txns.length', keep) == 40, s)
            await a.evaluate('() => { window.__gongsi.S.txns = []; return window.__gongsi.flush(); }'); r = await a.evaluate('() => window.__gongsi.abBackup(true)'); check('空的帳不會上傳', r is False and (await stat(a))['slot'] == s['slot'])
            await a.evaluate(BACKUP); await a.get_by_role('button', name='清除全部資料').click(); await a.wait_for_timeout(700); check('清除資料：自動備份關掉，設定也清掉', await stat(a) is None and not await a.evaluate("() => window.__gongsi.idbGet('ab:cfg')"))
            await a.reload(); await a.wait_for_function(READY); await a.wait_for_timeout(500); check('重開後還是關的', await stat(a) is None)
            if not real:
                ctl('POST', {'put': [[f'state/2025-{m:02d}-{x:02d}-000000', {'at': 1, 'n': 1}] for m in range(1, 13) for x in range(1, 29, 3)]}); await d.evaluate('() => { window.__gongsi.AB.fresh = true; return window.__gongsi.abBackup(true); }')
                k = sorted(x['k'] for x in ctl() if x['k'].startswith('state/')); jan = [x for x in k if x.startswith('state/2025-01')]; check('舊備份：最近 30 份都留，更早每月留最後一份', jan == ['state/2025-01-28-000000'] and 30 < len(k) < 45, k)
            check('全程沒有程式錯誤', not errs, errs[:3]); await b.close()
    finally:
        srv.shutdown()
        if proc: proc.kill()
    print(f'\n{"全部通過" if not fails else str(len(fails)) + " 項沒過：" + "、".join(fails)}'); sys.exit(1 if fails else 0)
asyncio.run(main())
