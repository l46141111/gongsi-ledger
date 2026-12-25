/* 公私分明記帳的備份空間（Cloudflare Worker + KV）。
   只收手機上已經加密好的檔案，這裡沒有密碼，也打不開內容。
   owner：第一支連上來的手機認領，之後都要同一把通行碼。 */
const MAX = 24 * 1024 * 1024;   // KV 一個檔案最多 25 MiB
const KEEP = 30, FULL = 980 * 1024 * 1024;   // 免費空間 1GB
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Meta', 'Access-Control-Max-Age': '86400', 'Cache-Control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try { return await route(req, env.BACKUP); }
    catch (e) { console.error(e); return json({ error: 'daily' }, 429); }   // 免費次數用完時 KV 會丟出錯誤
  }
};

async function route(req, kv) {
  const url = new URL(req.url), path = url.pathname;
  if (path === '/' && req.method === 'GET') return home(url.origin);
  const owner = await kv.get('owner', 'json');
  if (path === '/hello' && req.method === 'GET') return json({ app: 'gongsi-backup', v: 1, claimed: !!owner, salt: owner ? owner.salt : null });

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!/^[\w+/=-]{40,100}$/.test(token)) return json({ error: 'auth' }, 401);
  const hash = await hex(new TextEncoder().encode(token));
  if (path === '/claim' && req.method === 'POST') {
    if (owner) return owner.hash === hash ? json({ ok: true }) : json({ error: 'auth' }, 401);
    const { salt } = await req.json().catch(() => ({}));
    if (typeof salt !== 'string' || !/^[\w+/=]{16,64}$/.test(salt)) return json({ error: 'bad' }, 400);
    await kv.put('owner', JSON.stringify({ salt, hash }));
    return json({ ok: true, fresh: true });
  }
  if (!owner) return json({ error: 'unclaimed' }, 409);   // 剛認領完，KV 最多要一分鐘才看得到
  if (owner.hash !== hash) return json({ error: 'auth' }, 401);

  const l = path.match(/^\/list\/(state|photo)$/);
  if (l && req.method === 'GET') {
    const r = await kv.list({ prefix: l[1] + '/', cursor: url.searchParams.get('cursor') || undefined });
    return json({ items: r.keys.map(k => ({ id: k.name.slice(l[1].length + 1), ...(k.metadata || {}) })), cursor: r.list_complete ? null : r.cursor });
  }
  const m = path.match(/^\/(state|photo)\/([\w-]{1,80})$/);
  if (!m) return json({ error: 'not found' }, 404);
  const key = m[1] + '/' + m[2];
  if (req.method === 'GET') {
    const body = await kv.get(key, 'stream');
    return body ? new Response(body, { headers: { ...CORS, 'Content-Type': 'application/octet-stream' } }) : json({ error: 'not found' }, 404);
  }
  if (req.method === 'PUT') {
    const body = await req.arrayBuffer();
    if (!body.byteLength) return json({ error: 'empty' }, 400);
    if (body.byteLength > MAX) return json({ error: 'too big' }, 413);
    let meta = {}; try { const x = JSON.parse(req.headers.get('X-Meta') || '{}'); meta = { at: +x.at || Date.now(), n: +x.n || 0 }; } catch (_) { meta = { at: Date.now(), n: 0 }; }
    const put = () => kv.put(key, body, { metadata: { ...meta, size: body.byteLength } });
    try { await put(); }
    catch (e) {
      console.error(e);
      if (await used(kv) + body.byteLength < FULL) return json({ error: 'daily' }, 429);   // 空間還有，是今天的免費次數用完
      if (m[1] !== 'state') return json({ error: 'space' }, 507);
      await prune(kv, key, 10);   // 空間滿了：先清掉舊的帳，最新的一定要存得進去
      try { await put(); } catch (_) { return json({ error: 'space' }, 507); }
    }
    if (m[1] === 'state' && url.searchParams.has('new')) await prune(kv, key).catch(e => console.error(e));
    return json({ ok: true, sha: await hex(body) });
  }
  return json({ error: 'method' }, 405);
}

async function used(kv) {
  let sum = 0, cursor;
  do { const r = await kv.list({ cursor }); for (const k of r.keys) sum += (k.metadata && k.metadata.size) || 0; cursor = r.list_complete ? null : r.cursor; } while (cursor);
  return sum;
}
/* 最近 KEEP 份都留；更早的，每個月留最後一份 */
async function prune(kv, justPut, keep = KEEP) {
  const names = []; let cursor;
  do { const r = await kv.list({ prefix: 'state/', cursor }); names.push(...r.keys.map(k => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  if (!names.includes(justPut)) names.push(justPut);
  names.sort().reverse();
  const months = new Set(names.slice(0, keep).map(n => n.slice(6, 13)));
  for (const n of names.slice(keep)) { const mo = n.slice(6, 13); if (months.has(mo)) await kv.delete(n); else months.add(mo); }
}

function home(origin) {
  return new Response(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>備份空間</title>
<style>body{font:17px/1.7 -apple-system,system-ui,sans-serif;max-width:26em;margin:0 auto;padding:40px 20px;color:#1c2430;background:#f6f7f9}code{display:block;padding:14px;background:#fff;border:1px solid #d9dee5;border-radius:12px;word-break:break-all;font-size:15px}button{width:100%;min-height:50px;margin-top:12px;border:0;border-radius:12px;background:#257de0;color:#fff;font:600 17px/1 inherit}</style>
<h1 style="font-size:22px">備份空間好了</h1><p>按下面的按鈕複製網址，回到記帳 App 貼上。</p><code id="u">${origin}</code>
<button onclick="navigator.clipboard.writeText(document.getElementById('u').textContent).then(()=>this.textContent='複製好了，回到 App 貼上',()=>this.textContent='沒複製成功，長按上面的網址複製')">複製網址</button></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
