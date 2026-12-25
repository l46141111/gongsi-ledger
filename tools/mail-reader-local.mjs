// 在電腦上跑 mail-reader/Code.gs，信箱是假的（測試用，不連網）。印出埠號；POST /_mails 換信箱內容，POST /_mode 模擬出狀況。
import fs from 'node:fs'; import http from 'node:http'; import vm from 'node:vm'; import crypto from 'node:crypto';
let box = [], mode = 'ok', calls = 0; const props = new Map(), echo = new Map();
const u8 = s => [...Buffer.from(s, 'utf8')];
const ctx = vm.createContext({
  console, Date,
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: k => props.delete(k) }) },
  Utilities: { newBlob: b => ({ getDataAsString: () => Buffer.from(b).toString('utf8') }), base64DecodeWebSafe: s => [...Buffer.from(s, 'base64url')], base64Encode: b => Buffer.from(b).toString('base64'), DigestAlgorithm: { SHA_256: 1 }, computeDigest: (_, s) => crypto.createHash('sha256').update(s).digest() },
  ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
  Gmail: { Users: { Messages: {
    list: (_, o) => { const after = +/after:(\d+)/.exec(o.q)[1], l = box.filter(m => m.at / 1000 >= after && !/拍友/.test(m.subject)).sort((a, b) => b.at - a.at), p = +(o.pageToken || 0); return { messages: l.slice(p, p + 100).map(m => ({ id: m.id })), nextPageToken: l.length > p + 100 ? String(p + 100) : undefined }; },
    get: (_, id) => { calls++; const m = box.find(m => m.id === id); return { internalDate: String(m.at), labelIds: m.labels || ['TRASH'], payload: { headers: [{ name: 'From', value: `"測試" <${m.from}>` }, { name: 'Subject', value: m.subject }], mimeType: 'multipart/alternative', body: {}, parts: [{ mimeType: m.type || 'text/html', body: { data: calls % 2 ? u8(m.body) : Buffer.from(m.body).toString('base64url') } }] } }; }
  } } }
});
vm.runInContext(fs.readFileSync(new URL('../mail-reader/Code.gs', import.meta.url), 'utf8'), ctx);
const srv = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c;
  if (q.url === '/_mails') { box = JSON.parse(b); return r.end('ok'); }
  if (q.url === '/_mode') { mode = b; return r.end('ok'); }
  if (q.url === '/_reset') { ctx.reset(); return r.end('ok'); }
  if (q.method === 'OPTIONS') { r.statusCode = 405; return r.end(); }   // 跟 Google 一樣不理預先檢查
  if (q.url.startsWith('/echo/')) { r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Content-Type', 'application/json'); return r.end(echo.get(q.url)); }
  if (mode === 'down') { r.statusCode = 500; return r.end('<html>error</html>'); }
  if (mode === 'html') { r.setHeader('Access-Control-Allow-Origin', '*'); return r.end('<html>登入</html>'); }
  const k = '/echo/' + crypto.randomUUID(); echo.set(k, q.method === 'POST' ? ctx.doPost({ postData: { contents: b } }) : ctx.doGet());
  r.statusCode = 302; r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Location', k); r.end();
});
srv.listen(0, '127.0.0.1', () => console.log(srv.address().port));
