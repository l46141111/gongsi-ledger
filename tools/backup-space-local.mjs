#!/usr/bin/env node
// 測試用：在電腦上跑 backup-space/ 的程式，KV 用記憶體代替。用法：node tools/backup-space-local.mjs
// 另外有幾個測試開關：POST /_test {"mode":"full"|"space"|"down"|"lost"（存了但回覆斷掉）|"nophoto"|"ok"}、GET /_test 看存了哪些、DELETE /_test 清空
import http from 'node:http';
import worker from '../backup-space/src/index.js';
const M = new Map(); let mode = 'ok';
const BACKUP = {
  async get(k, t) { const v = M.get(k); return !v ? null : t === 'json' ? JSON.parse(new TextDecoder().decode(v.b)) : v.b; },
  async put(k, b, o = {}) { if (mode === 'full' || (mode === 'space' && [...M.values()].reduce((a, v) => a + ((v.metadata && v.metadata.size) || v.b.length), 0) > 980 * 1024 * 1024)) throw new Error('KV PUT failed: 429'); M.set(k, { b: typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b), metadata: o.metadata }); },
  async delete(k) { M.delete(k); },
  async list({ prefix = '', cursor }) { const all = [...M.keys()].filter(k => k.startsWith(prefix)).sort(), i = +cursor || 0, n = 20; return { keys: all.slice(i, i + n).map(name => ({ name, metadata: M.get(name).metadata })), list_complete: i + n >= all.length, cursor: String(i + n) }; }
};
const srv = http.createServer(async (q, s) => {
  const chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks);
  if (q.url === '/_test') {
    if (q.method === 'POST') { const o = JSON.parse(body); if (o.mode) mode = o.mode; if (o.del) M.delete(o.del); for (const [k, metadata] of o.put || []) M.set(k, { b: new Uint8Array([1]), metadata }); }
    if (q.method === 'DELETE') M.clear();
    return s.end(JSON.stringify([...M].map(([k, v]) => ({ k, size: v.b.length, head: Buffer.from(v.b.slice(0, 400)).toString('latin1') }))));
  }
  if (mode === 'down' || (mode === 'nophoto' && q.url.startsWith('/photo/'))) return q.socket.destroy();
  const r = await worker.fetch(new Request('http://127.0.0.1:' + srv.address().port + q.url, { method: q.method, headers: q.headers, body: body.length ? body : undefined }), { BACKUP });
  if (mode === 'lost' && q.method === 'PUT') return q.socket.destroy();
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
});
srv.listen(0, '127.0.0.1', () => console.log(srv.address().port));
