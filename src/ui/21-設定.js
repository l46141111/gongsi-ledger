/* ============ SETTINGS ============ */
function viewSettings() {
  const TINT = { blue: 'rgba(37,125,224,.14)', orange: 'rgba(244,114,48,.15)', green: 'rgba(30,160,80,.14)', violet: 'rgba(120,90,220,.14)', teal: 'rgba(20,160,170,.14)', amber: 'rgba(230,160,20,.17)', red: 'rgba(220,60,60,.13)', slate: 'rgba(110,120,140,.15)' };
  const tile = (ic, tint) => h('span', { class: 'tile', style: { background: TINT[tint] }, text: ic });
  const li = (ic, tint, label, sub, onclick) => h('button', { class: 'li', onclick }, tile(ic, tint), h('span', { class: 'grow' }, h('div', { text: label }), sub ? h('div', { class: 'small muted', text: sub }) : null), h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('right')));
  const go = p => () => { U.page = p; render(); };
  const last = S.settings.lastBackup ? new Date(S.settings.lastBackup).toLocaleDateString('zh-TW') : '從未備份';
  const info = h('div', { class: 'small muted', style: { padding: '10px 6px' } }, `共 ${S.txns.length} 筆記錄，上次備份：${AB && AB.at ? abWhen(AB.at) : last}`);
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(p => { info.append(h('div', { text: p ? '✅ 已向瀏覽器申請長期保存' : '⚠️ 瀏覽器尚未保證長期保存，請加到主畫面並定期備份' })); });
  return h('div', {},
    h('div', { class: 'li-label', text: '保護你的帳' }),
    h('div', { class: 'list' },
      li('💾', 'amber', '備份與還原', AB ? '自動備份開著，' + abStatus().text : abBad ? '暫時讀不到自動備份的設定' : `上次備份：${last}。可以改成自動備份`, go('backup')),
      li('🔒', 'red', 'App 鎖、Face ID', S.settings.lock ? (S.settings.lock.cred ? '已開啟，刷臉就能進來' : '已開啟，用密碼') : '還沒開，開了別人就看不到你的帳', editLock)),
    h('div', { class: 'li-label', text: '工作室' }),
    h('div', { class: 'list' },
      li('📦', 'orange', '訂單', (() => { const n = S.orders.filter(o => ['todo', 'sent', 'got'].includes(orderState(o))).length; return n ? `${n} 張進行中，${ML() ? '從信箱自動更新' : '撥款才算收入'}` : '卡拍拍、賣貨便的訂單，出貨到撥款一起追'; })(), go('orders')),
      li('⇄', 'teal', '公私往來', '還要轉多少進公司帳、從哪天開始算', openSettlement),
      li('🧾', 'green', '報稅用年度報表', `${taxYearDefault()} 年工作室收入、成本，可以列印成 PDF`, () => openTaxReport(taxYearDefault())),
      li('🧭', 'blue', '工作室事業線', S.lines.map(l => l.name).join('、'), go('lines'))),
    h('div', { class: 'li-label', text: '固定要付、會收到的錢' }),
    h('div', { class: 'list' },
      li('🔁', 'violet', '固定收支', `${S.recurring.filter(r => r.active).length} 個進行中，房租、電信費、分期付款`, go('recurring')),
      li('🗓️', 'red', '年度固定支出', S.annual.length ? `${S.annual.filter(a => a.active).length} 項，一年 ${money(annualTotals().all)}` : '保險、強制險、牌照稅這類一年一次的錢', go('annual')),
      li('📈', 'red', '股票與定期定額', S.holdings.length ? S.holdings.map(x => x.sym).join('、') + '，' + (S.holdings.some(x => x.dca && x.dca.amount > 0) ? '扣款日自動記帳' : '沒有定期定額') : '0050、VOO 這類定期定額，看即時股價和損益', go('stocks'))),
    h('div', { class: 'li-label', text: '記帳更快、不漏記' }),
    h('div', { class: 'list' },
      li('⚡', 'amber', '常用記帳', S.templates.length ? `${S.templates.length} 筆，記帳時一點就帶入` : '運費 60、補貨這類常記的，一點就帶入', go('templates')),
      li('🔎', 'blue', '找漏記的發票', S.einv ? `${einvMatch().miss.length} 張還沒記` : '用財政部寄來的發票清單，找出忘記記的', go('einv')),
      li('🎯', 'green', '預算與存錢目標', '總預算、類別預算、自訂預算、營收目標、存錢目標', go('budget')),
      li('🏦', 'blue', '帳戶', `${liveAccounts().length} 個帳戶，${liveAccounts().filter(a => a.owner === 'biz').length} 個是工作室帳戶`, go('accounts')),
      li('🗂️', 'orange', '類別', '工作室與個人的收支類別、合併、排序', go('categories')),
      li('📥', 'teal', '匯入 Money+ CSV', '自動分公私，可以整批撤銷', go('import'))),
    h('div', { class: 'li-label', text: '畫面和提醒' }),
    h('div', { class: 'list' },
      li('🔔', 'amber', '提醒', `信用卡繳款前 ${S.settings.remindDays || 5} 天、固定收支前 3 天顯示在記帳本`, editReminder),
      li('📅', 'slate', '月份與週起始日', `每月 ${S.settings.monthStart || 1} 日開始，一週從星期${'日一二三四五六'[S.settings.weekStart || 0]}開始`, editPeriodSettings),
      h('div', { class: 'li' }, tile('🎨', 'red'), h('span', { class: 'grow' }, h('div', { text: '收支顏色' }), h('div', { class: 'small muted', text: S.settings.colorMode === 'intl' ? '收入、獲利綠色，支出、虧損紅色' : '收入、獲利紅色，支出、虧損綠色（台股習慣）' })),
        seg([['tw', '紅收綠支'], ['intl', '綠收紅支']], S.settings.colorMode === 'intl' ? 'intl' : 'tw', v => { S.settings.colorMode = v; save(); render({ keep: true }); })),
      h('label', { class: 'li' }, tile('🙈', 'slate'), h('span', { class: 'grow', text: '隱藏金額' }), h('input', { type: 'checkbox', checked: S.settings.hide, onchange: e => { S.settings.hide = e.target.checked; save(); render({ keep: true }); } }))),
    info,
    h('p', { class: 'note small', style: { padding: '0 6px' }, text: (AB ? '帳在這支手機裡，加密過的備份在你自己的備份空間。' : '帳只存在這支手機裡，不會上傳到任何地方。') + '從主畫面的圖示打開，比較不會被 iPhone 清掉。' }),
    h('p', { class: 'note small', style: { padding: '0 6px', textAlign: 'center' } }, `版本 v${APP_VERSION}　`, h('button', { class: 'link', onclick: () => checkUpdate(true), text: '檢查更新' })));
}

function editPeriodSettings() {
  const ms = h('select', {}, [...Array(28)].map((_, i) => h('option', { value: String(i + 1), selected: (S.settings.monthStart || 1) === i + 1 ? true : null, text: i ? `每月 ${i + 1} 日` : '每月 1 日（一般月份）' })));
  const wk = h('select', {}, [[0, '星期日'], [1, '星期一']].map(([v, l]) => h('option', { value: String(v), selected: (S.settings.weekStart || 0) === v ? true : null, text: l })));
  openSheet('月份與週起始日', h('div', {},
    h('label', { class: 'field' }, h('span', { text: '每個月從幾號開始算' }), ms),
    h('p', { class: 'note small', style: { marginTop: 0 }, text: '例如選 25 日：「12 月」＝ 11/25 到 12/24。適合用發薪日或信用卡結帳日來切月份。年度總帳會跟著改成 12 個這樣的月份。' }),
    h('label', { class: 'field' }, h('span', { text: '月曆一週從星期幾開始' }), wk),
    h('button', { class: 'btn primary block', onclick: () => {
      S.settings.monthStart = +ms.value; S.settings.weekStart = +wk.value;
      const f = fiscalOf(todayStr()); U.period.y = f.y; U.period.m = f.m; U.year = f.y;
      save(); closeSheet(); render({ keep: true }); toast('已更新');
    }, text: '儲存' })));
}
function editReminder() {
  const d = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 20, value: S.settings.remindDays || 5 });
  openSheet('提醒', h('div', {},
    h('label', { class: 'field' }, h('span', { text: '信用卡繳款日前幾天開始提醒' }), d),
    h('p', { class: 'note small', text: '提醒會顯示在記帳本上方（信用卡要在「帳戶」設定繳款日）。網頁 App 沒辦法在沒打開時推播通知，所以不會跳手機通知。' }),
    h('button', { class: 'btn primary block', onclick: () => { S.settings.remindDays = Math.max(1, Math.min(20, +d.value || 5)); save(); closeSheet(); render({ keep: true }); }, text: '儲存' })));
}
