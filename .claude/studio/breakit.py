"""故意弄壞：存檔滿了、玩到一半重新整理、存檔內容壞掉，看會不會出錯或變空白。原檔在 dev-hub/studio/shared/。
用法：python .claude/studio/breakit.py index.html
需要：pip install playwright，電腦上有 Chrome 或 Edge。只用全新的瀏覽器資料，碰不到你自己的存檔。"""
import asyncio, functools, http.server, sys, threading, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); from smoke import CHROME, FIND, random, async_playwright
W, H = 390, 844
FULL = "Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')};"
BLANK = "!document.body||document.body.getBoundingClientRect().height<50||(!document.body.innerText.trim()&&!document.querySelector('canvas'))"

async def poke(pg, secs, seed):
    random.seed(seed); end = time.time() + secs
    while time.time() < end:
        try:
            e = await pg.evaluate(FIND); x, y = random.choice(e)[:2] if e and random.random() < .88 else (random.random() * W, random.random() * H)
            await pg.mouse.click(max(1, min(W - 1, x)), max(1, min(H - 1, y))); await pg.wait_for_timeout(25)
        except Exception as ex:
            if 'closed' in str(ex): return

async def main():
    page = Path(sys.argv[1]).resolve(); bad = 0
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(page.parent))); threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_port}/{page.name}'
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        async def start(init=None):
            c = await b.new_context(viewport={'width': W, 'height': H}, has_touch=True, is_mobile=True)
            if init: await c.add_init_script(init)
            await c.route(lambda u: u.startswith('http') and '127.0.0.1' not in u, lambda r: r.abort())
            pg = await c.new_page(); er = []; pg.on('pageerror', lambda e: er.append(str(e)[:200])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(url); await pg.wait_for_timeout(1200); return c, pg, er
        async def tell(name, pg, er):
            nonlocal bad; empty = await pg.evaluate(BLANK); ok = not er and not empty; bad += not ok
            print('✓' if ok else '✗', name, '' if ok else ('畫面空白 ' if empty else '') + '；'.join(dict.fromkeys(er))[:400]); er.clear()
        c, pg, er = await start(FULL); await poke(pg, 6, 1); await tell('存檔空間滿了', pg, er); await c.close()
        c, pg, er = await start()
        for i in range(3): await poke(pg, 4, i + 2); await pg.reload(); await pg.wait_for_timeout(900)
        await tell('做到一半重新整理 3 次', pg, er)
        n = await pg.evaluate('localStorage.length')
        if not n: print('－ 亂點沒有產生存檔，「存檔壞掉」要自己另外測')
        for v in ('{壞掉', 'null', '[]', '{}') if n else ():
            await pg.evaluate('b=>Object.keys(localStorage).forEach(k=>localStorage.setItem(k,b))', v); await pg.reload(); await pg.wait_for_timeout(1200); await poke(pg, 2, 9); await tell(f'存檔內容變成 {v}', pg, er)
        await b.close()
    print('✓ 弄不壞' if not bad else f'✗ {bad} 種狀況會壞'); sys.exit(1 if bad else 0)
if __name__ == '__main__': asyncio.run(main())
