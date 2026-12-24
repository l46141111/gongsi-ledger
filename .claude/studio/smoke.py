"""手機尺寸開頁面、隨機亂點，抓程式錯誤和左右撐開。原檔在 dev-hub/studio/shared/。
用法：python .claude/studio/smoke.py index.html [每次幾秒，預設 8]
需要：pip install playwright，電腦上有 Chrome 或 Edge。截圖在 .shots/。"""
import asyncio, os, random, sys, time
from pathlib import Path
from playwright.async_api import async_playwright
_pf = [os.environ.get(k, '') for k in ('ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData')]
_c = [os.environ.get('CHROME', ''), '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
_c += [p + r'\Google\Chrome\Application\chrome.exe' for p in _pf if p] + [p + r'\Microsoft\Edge\Application\msedge.exe' for p in _pf if p]
CHROME = next((c for c in _c if c and os.path.exists(c)), None)
FIND = '''()=>[...document.querySelectorAll('button,[role=button],a,input,select,[onclick],canvas,[data-act],[data-a]')].map(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height]}).filter(r=>r[2]>3&&r[3]>3&&r[0]>0&&r[1]>0&&r[0]<innerWidth&&r[1]<innerHeight)'''

async def one(b, url, w, h, seed, secs, shot):
    random.seed(seed); errs = []; n = 0
    ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, accept_downloads=True); pg = await ctx.new_page()
    await ctx.route(lambda u: u.startswith('http'), lambda r: r.abort())   # 不連外，測試結果才會每次一樣
    pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(url); await pg.wait_for_timeout(1500); await pg.screenshot(path=str(shot))
    over = await pg.evaluate('document.documentElement.scrollWidth-innerWidth'); blank = await pg.evaluate('!document.body||document.body.getBoundingClientRect().height<50'); end = time.time() + secs
    while time.time() < end:
        try:
            els = await pg.evaluate(FIND)
            if els and random.random() < .88:
                x, y, ew, eh = random.choice(els)
                if ew > 150 or eh > 150: x += (random.random() - .5) * ew * .9; y += (random.random() - .5) * eh * .9
            else: x, y = random.random() * w, random.random() * h
            await pg.mouse.click(max(1, min(w - 1, x)), max(1, min(h - 1, y))); n += 1
            if random.random() < .05: await pg.keyboard.type(random.choice(['12', '0', 'abc', '99999', '-5', '測試']))
            await pg.wait_for_timeout(random.choice([10, 30, 80]))
        except Exception as ex:
            if 'closed' in str(ex): break
    await ctx.close(); print(f'{w}×{h} 第 {seed + 1} 輪：點 {n} 下，錯誤 {len(errs)}，左右撐開 {max(0, over)}px'); return errs, over > 1, blank

async def main():
    page = Path(sys.argv[1]).resolve(); secs = float(sys.argv[2]) if len(sys.argv) > 2 else 8; shots = Path('.shots'); shots.mkdir(exist_ok=True); bad = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for w, h in [(390, 844), (360, 640)]:
            for seed in range(2):
                errs, over, blank = await one(b, page.as_uri(), w, h, seed, secs, shots / f'smoke-{w}x{h}.png')
                for e in errs: bad[e] = bad.get(e, 0) + 1
                if over: bad[f'{w}×{h}：畫面被左右撐開'] = 1
                if blank: bad[f'{w}×{h}：打開是空白的'] = 1
        await b.close()
    for k, v in sorted(bad.items(), key=lambda x: -x[1])[:10]: print(f'✗ {v} 次　{k}')
    print('✓ 沒有程式錯誤' if not bad else f'共 {len(bad)} 種問題'); sys.exit(1 if bad else 0)
if __name__ == '__main__': asyncio.run(main())
