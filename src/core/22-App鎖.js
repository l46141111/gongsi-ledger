/* ---- App lock: PIN (salted SHA-256) + optional Face ID / Touch ID via WebAuthn platform authenticator ---- */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function sha(str) {
  if (!crypto.subtle) throw new Error('需要 https 才能使用 App 鎖');
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function bioAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (_) { return false; }
}
async function bioCreate() {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: '公私分明' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: '公私分明 App 鎖', displayName: '公私分明 App 鎖' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000, attestation: 'none' } });
  return b64u(cred.rawId);
}
async function bioCheck(id) {
  await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64u(id) }], userVerification: 'required', timeout: 60000 } });
  return true;
}
function askPin(title, onDone) {
  let pin = '';
  const dots = h('div', { class: 'dots' });
  const paint = () => dots.replaceChildren(...[...Array(6)].map((_, i) => h('i', { class: i < pin.length ? 'on' : '' })));
  paint();
  const pad = h('div', { class: 'pinpad', style: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px', marginTop: '10px' } },
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(k => k === '' ? h('span') : h('button', { class: 'btn', style: { height: '48px', fontSize: '20px' }, onclick: () => { if (k === '⌫') pin = pin.slice(0, -1); else if (pin.length < 6) pin += k; paint(); }, text: k })));
  openSheet(title, h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } },
    h('p', { class: 'note small', text: '4 到 6 位數字' }), dots, pad,
    h('button', { class: 'btn primary block', style: { marginTop: '12px' }, onclick: () => { if (pin.length < 4) return toast('至少 4 位數'); const p = pin; closeSheet(); onDone(p); }, text: '確定' })));
}
/* 刷臉通過就能換新密碼，不用清空資料。沒輸入完就離開，舊密碼照舊有效 */
function newPin(title, onDone) {
  askPin(title, p1 => askPin('再輸入一次', p2 => p1 === p2 ? onDone(p1) : toast('兩次密碼不一樣，密碼沒有改')));
}
async function resetPinByBio(L, passed) {
  try { await bioCheck(L.cred); } catch (e) { return toast('Face ID 沒有通過，密碼沒有改'); }
  if (passed) passed();
  newPin('設定新密碼', async p => {
    try {
      const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
      S.settings.lock = { ...S.settings.lock, salt, hash: await sha(salt + p) };
      save(); render({ keep: true }); toast('密碼改好了');
    } catch (e) { toast(e.message); }
  });
}
async function editLock() {
  const L = S.settings.lock;
  const bio = await bioAvailable();
  const body = h('div', {},
    h('p', { class: 'note', text: '打開 App、或離開超過 1 分鐘再回來時，要輸入密碼或用 Face ID / Touch ID 才能看。這是防止別人隨手翻看的隱私鎖，資料本身沒有加密。忘記密碼時，要先存下一份上鎖的備份檔，才能清除資料重新開始。那份檔案要用原本的密碼打開。' }));
  if (!L) {
    body.append(h('button', { class: 'btn primary block', onclick: () => newPin('設定密碼', async p1 => {
      try {
        const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
        S.settings.lock = { salt, hash: await sha(salt + p1), cred: null };
        if (bio && confirm('要同時開啟 Face ID / Touch ID 解鎖嗎？')) {
          try { S.settings.lock.cred = await bioCreate(); } catch (e) { toast('Face ID 設定沒有完成，先只用密碼'); }
        }
        save(); render({ keep: true }); toast('App 鎖已開啟');
      } catch (e) { toast(e.message); }
    }), text: '開啟 App 鎖' }));
  } else {
    if (bio && !L.cred) body.append(h('button', { class: 'btn block', style: { marginBottom: '8px' }, onclick: async () => { try { L.cred = await bioCreate(); save(); closeSheet(); render({ keep: true }); toast('已開啟 Face ID / Touch ID'); } catch (e) { toast('沒有完成設定'); } }, text: '加上 Face ID / Touch ID' }));
    if (L.cred) body.append(h('button', { class: 'btn block', style: { marginBottom: '8px' }, onclick: () => { L.cred = null; save(); closeSheet(); render({ keep: true }); toast('已關閉 Face ID，改用密碼'); }, text: '關閉 Face ID / Touch ID' }));
    if (L.cred) body.append(h('button', { class: 'btn block', style: { marginBottom: '8px' }, onclick: () => resetPinByBio(L), text: '用 Face ID 換新密碼' }));
    body.append(h('button', { class: 'btn block danger', onclick: () => askPin('輸入目前密碼', async p => {
      if (await sha(L.salt + p) !== L.hash) return toast('密碼錯誤');
      S.settings.lock = null; save(); render({ keep: true }); toast('App 鎖已關閉');
    }), text: '關閉 App 鎖' }));
  }
  openSheet('App 鎖', body);
}
/* 忘記密碼：先存一份上鎖的備份檔，存好才能按清除。備份檔要用原本的密碼才打得開，所以撿到手機的人看不到帳 */
function forgotPin(L, box, unlock) {
  const cl = CLOUD.ready && cloudOn();
  let file = null;
  const msg = h('p', { class: 'small', style: { margin: '10px 0', minHeight: '2.8em' }, role: 'status', text: '正在準備備份檔…' });
  const saveBtn = h('button', { class: 'btn primary block', disabled: true, onclick: async () => {
    if (!await shareOrDownload(new Blob([file.text], { type: 'application/json' }), `公私分明備份-上鎖-${todayStr().replace(/-/g, '')}.json`)) { msg.textContent = '還沒存下來，再按一次「存下備份檔」。'; return; }
    msg.textContent = `備份檔已產生（${file.n} 筆記錄）。先到「檔案」或下載項目確認看得到它，再清除。`;
    wipeBtn.disabled = false;
  }, text: '1. 存下備份檔' });
  const wipeBtn = h('button', { class: 'btn block danger', style: { marginTop: '8px' }, disabled: true, onclick: async () => {
    if (!confirm('備份檔已經存好了嗎？接下來會清除這支手機上的全部資料。')) return;
    if (cl) { msg.textContent = '上傳到雲端…'; if (!await cloudUpload({ force: true }) && !confirm('雲端上傳失敗：' + (CLOUD.cfg.lastErr || '') + '。備份檔已經有了，還是要清除嗎？')) { msg.textContent = '沒有清除，資料都還在。'; return; } }
    await idbClearExcept(['cloud:cfg']); CLOUD.key = null; S = defaultState(); await flush(); pane.remove(); unlock(); U.tab = 'settings'; U.page = 'backup'; render();
  }, text: '2. 清除這支手機上的資料' });
  const pane = h('div', { id: 'forgot' }, h('div', { class: 'card' },
    h('h2', { text: '忘記密碼' }),
    L.cred ? h('div', { style: { marginBottom: '14px' } },
      h('p', { class: 'note', text: '這支手機有開 Face ID，刷臉通過就能直接設新密碼，資料都會留著。' }),
      h('button', { class: 'btn primary block', onclick: () => resetPinByBio(L, () => { pane.remove(); unlock(); }), text: '用 Face ID 換新密碼' }),
      h('p', { class: 'note', style: { marginTop: '14px' }, text: 'Face ID 也不能用的話，才用下面的方法。' })) : null,
    h('p', { class: 'note', text: '要清除這支手機上的資料，才能重新開始用。清除前先存一份備份檔，它用你原本的密碼鎖住，別人打不開；想起密碼後，到「備份與還原 → 從備份檔還原」輸入密碼就能拿回來。' + (cl ? '你有開雲端備份，也可以用雲端密碼從雲端還原。' : '') }),
    msg, saveBtn, wipeBtn,
    h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: () => pane.remove(), text: '返回，再試一次密碼' })));
  box.append(pane);
  lockedBackup(L).then(f => { file = f; msg.textContent = `備份檔準備好了，有 ${f.n} 筆記錄。`; saveBtn.disabled = false; })
    .catch(e => { console.error(e); msg.textContent = '備份檔做不出來：' + (e.message || e) + '。為了保護資料，先不能清除。'; });
}
let locked = false, hiddenAt = 0;
function showLock() {
  const L = S.settings.lock; if (!L || locked) return;
  locked = true;
  let pin = '';
  const dots = h('div', { class: 'dots' });
  const paint = () => dots.replaceChildren(...[...Array(6)].map((_, i) => h('i', { class: i < pin.length ? 'on' : '' })));
  const unlock = () => { locked = false; box.remove(); };
  const tryPin = async () => {
    if (pin.length < 4) return;
    if (await sha(L.salt + pin) === L.hash) unlock();
    else if (pin.length >= 6) { dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); pin = ''; paint(); }
  };
  const bioBtn = L.cred ? h('button', { class: 'ghost', onclick: async () => { try { await bioCheck(L.cred); unlock(); } catch (e) { toast('沒有通過，請改用密碼'); } }, text: 'Face ID' }) : h('span');
  const box = h('div', { id: 'lock' },
    h('div', { class: 'brand', style: { flex: 'none' } }, h('span', { class: 'brand-mark' }, h('i'), h('i')), h('b', { text: '公私分明' })),
    h('div', { class: 'muted small', text: '輸入密碼' }), dots,
    h('div', { class: 'pinpad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => h('button', { onclick: () => { if (pin.length < 6) { pin += k; paint(); tryPin(); } }, text: k })),
      bioBtn, h('button', { onclick: () => { if (pin.length < 6) { pin += '0'; paint(); tryPin(); } }, text: '0' }),
      h('button', { class: 'ghost', onclick: () => { pin = pin.slice(0, -1); paint(); }, text: '⌫' })),
    h('button', { class: 'link', style: { marginTop: '10px', color: 'var(--text-2)' }, onclick: () => forgotPin(L, box, unlock), text: '忘記密碼' }));
  paint();
  document.body.append(box);
  if (L.cred) setTimeout(() => { if (locked) bioCheck(L.cred).then(unlock).catch(() => {}); }, 300);
}
document.addEventListener('visibilitychange', () => {
  if (!S || !S.settings.lock) return;
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 60000) showLock();
});

/* ----- business lines ----- */
function viewLines() {
  const wrap = h('div', { class: 'stack' });
  const count = id => S.txns.filter(t => t.type !== 'transfer' && scopeOf(t) === 'biz' && lineOf(t) === id).length;
  wrap.append(h('div', { class: 'list' }, S.lines.map((l, i) => h('div', { class: 'li' },
    h('span', { class: 'tile', style: { background: 'var(--biz-wash)' }, text: l.emoji }),
    h('button', { class: 'grow', style: { textAlign: 'left' }, onclick: () => editLine(l) }, h('div', { text: l.name + (i === 0 ? '（預設）' : '') }), h('div', { class: 'small muted', text: `${count(l.id)} 筆` })),
    h('button', { class: 'icon-btn', 'aria-label': '上移', onclick: () => { if (i) { [S.lines[i - 1], S.lines[i]] = [S.lines[i], S.lines[i - 1]]; save(); render({ keep: true }); } }, text: '↑' })))));
  wrap.append(h('button', { class: 'btn block primary', onclick: () => { if (addLine()) render({ keep: true }); }, text: '＋ 新增事業線' }));
  wrap.append(h('p', { class: 'note small', text: '工作室的每一筆可以標在一條事業線上，圖表分析和年度總帳會分開算各條線的損益。類別是共用的（進貨、運費、賣貨便、面交…），同一個通路兩條線都會用到，記帳時在「事業線」選這筆是哪個生意的；一張訂單兩種都有，就拆成兩筆。沒標的會算在最上面那條（預設）。' }));
  return wrap;
}
function editLine(l) {
  const emoji = h('input', { value: l.emoji, maxlength: 4, style: { fontSize: '22px', textAlign: 'center' } });
  const name = h('input', { value: l.name });
  const used = S.txns.some(t => t.line === l.id) || (S.lines[0] && S.lines[0].id === l.id && S.txns.some(t => t.type !== 'transfer' && scopeOf(t) === 'biz' && !t.line));
  openSheet('編輯事業線', h('div', {},
    h('div', { class: 'fgrid', style: { gridTemplateColumns: '72px 1fr' } }, h('label', { class: 'field' }, h('span', { text: '圖示' }), emoji), h('label', { class: 'field' }, h('span', { text: '名稱' }), name)),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn primary', onclick: () => { if (!name.value.trim()) return toast('請輸入名稱'); l.name = name.value.trim(); l.emoji = emoji.value.trim() || '📦'; save(); closeSheet(); render({ keep: true }); }, text: '儲存' }),
      S.lines.length > 1 ? h('button', { class: 'btn danger', onclick: () => {
        if (used) return toast('這條事業線有記錄，先在明細把它們改到別的事業線');
        if (!confirm(`刪除「${l.name}」？`)) return;
        S.lines = S.lines.filter(x => x.id !== l.id); S.rules.forEach(r => { if (r.line === l.id) r.line = ''; }); save(); closeSheet(); render({ keep: true });
      }, text: '刪除' }) : null)));
}

