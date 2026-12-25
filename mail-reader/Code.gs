/* 公私分明記帳的「讀信」小程式（Google Apps Script），在 Wei 自己的 Google 帳號裡跑。
   - 只讀卡拍拍、賣貨便寄來的信，權限是唯讀：不能刪、不能移、不能寄。
   - 不存任何信件，App 來問才去讀，讀完直接回給 App。
   - 第一支連上來的手機會記住它的鑰匙，之後沒有同一把鑰匙的都讀不到。
   - 換手機又沒有備份時：在這裡選 reset 按「執行」，就能重新連。
   信的內容怎麼看懂寫在 App 裡（src/logic/27-訂單信件.js），平台改版時只要更新 App，這裡不用動。 */
const SENDERS = ['service@kapaipai.tw', 'no-reply@sp88.com'];
const MAX_MAILS = 120, DAY = 86400;

function doGet() { return out({ app: 'gongsi-mail', v: 1 }); }

function doPost(e) {
  try {
    const q = JSON.parse(e.postData.contents);
    if (typeof q.key !== 'string' || q.key.length < 40) return out({ error: 'auth' });
    const lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      const props = PropertiesService.getScriptProperties(), owner = props.getProperty('owner'), hash = sha(q.key);
      if (!owner) props.setProperty('owner', hash);
      else if (owner !== hash) return out({ error: 'auth' });
    } finally { lock.releaseLock(); }
    return out(read(Number(q.since) || 0, Array.isArray(q.skip) ? q.skip : []));
  } catch (err) { console.error(err); return out({ error: 'server', msg: String(err && err.message || err).slice(0, 200) }); }
}

function read(since, skip) {
  const now = Math.floor(Date.now() / 1000), after = Math.max(Math.floor(since / 1000), now - 45 * DAY);
  const q = '{' + SENDERS.map(s => 'from:' + s).join(' ') + '} after:' + after + ' -subject:拍友';
  const done = {}; skip.forEach(id => { done[id] = 1; });
  let ids = [], page = null;
  do {   // 信可能已經丟到垃圾桶，所以垃圾桶也要看
    const r = Gmail.Users.Messages.list('me', { q: q, includeSpamTrash: true, maxResults: 100, pageToken: page || undefined });
    ids = ids.concat((r.messages || []).map(m => m.id)); page = r.nextPageToken;
  } while (page && ids.length < 1000);
  ids = ids.filter(id => !done[id]).reverse();   // 舊的先給；一次給不完，App 會再來拿
  const mails = [], ignore = [];
  ids.slice(0, MAX_MAILS).forEach(id => {
    const m = Gmail.Users.Messages.get('me', id, { format: 'full' }), head = {};
    m.payload.headers.forEach(x => { head[x.name.toLowerCase()] = x.value; });
    const from = (/<([^>]+)>/.exec(head.from || '') || [null, head.from || ''])[1].trim().toLowerCase(), subject = head.subject || '';
    if (SENDERS.indexOf(from) < 0 || (m.labelIds || []).indexOf('SPAM') >= 0) { ignore.push(id); return; }   // 垃圾信可能是假冒的
    const mail = { id: id, at: Number(m.internalDate), from: from, subject: subject, text: '', links: [] };
    if (subject.indexOf('驗證碼') < 0) Object.assign(mail, plain(body(m.payload)));   // 驗證碼不離開信箱
    mails.push(mail);
  });
  return { app: 'gongsi-mail', v: 1, mails: mails, ignore: ignore, more: ids.length > MAX_MAILS };
}

function body(p) {
  const found = {};
  (function walk(x) { if (x.body && x.body.data && !found[x.mimeType]) found[x.mimeType] = decode(x.body.data); (x.parts || []).forEach(walk); })(p);
  return found['text/html'] || found['text/plain'] || '';
}
function decode(d) {
  return Utilities.newBlob(typeof d === 'string' ? Utilities.base64DecodeWebSafe(d) : d).getDataAsString('UTF-8');
}
function plain(html) {
  const ent = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }, un = s => s.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, k) => ent[k]);
  const links = [], re = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(html)) && links.length < 8) links.push([un(m[2].replace(/<[^>]*>/g, '')).trim().slice(0, 80), un(m[1])]);
  const text = un(html.replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, '').replace(/<[a-z\/!][^>]*>/gi, '\n')).split('\n').map(s => s.trim()).filter(Boolean).join('\n');
  return { text: text.slice(0, 12000), links: links };
}
function sha(s) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function reset() { PropertiesService.getScriptProperties().deleteProperty('owner'); }
