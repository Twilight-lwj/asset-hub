/* 资产管理中枢 v1.1.2 真实 DOM 回归（puppeteer-core + 真实 Chrome，268 项）：
   覆盖 UI 重构设计系统契约（设计令牌 / 悬浮胶囊 dock / bottom sheet / 宽屏侧栏 / 线性图标 /
   类型徽标 / 面色卡片 / 亮暗令牌），以及备份双写、明暗主题、紧凑选项弹层等行为 / 数据契约。
   数据来源三档回退：AMHUB_FIXTURE 指定的脱敏备份 → 同级 ledger_fixture_v110.json →
   内置合成数据集（3 账户 / 8 笔流水，覆盖 expense / income / transfer / repay / reimburse + 折扣）。
   内置集保证全新 clone 零准备即可复跑，也不含任何真实账目。
   断言标签里的 vX.Y.Z 是「该规则由哪一版引入」的溯源标记，不是当前版本号。 */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const HTML = 'file://' + path.resolve(__dirname, '..', 'src', 'index.html');
const SHOT = process.env.AMHUB_SHOT_DIR || require('os').tmpdir();
/* 内置合成数据集：与 AMHUB_FIXTURE 同构（账户 / 分类 / 标签 / 流水齐全），
   日期固定 2026-12，与总览页「本年」口径对齐，金额均为虚构。 */
const builtinFixture = () => (
  {
      "version": "1.1.0",
      "accounts": [
          {
              "id": "a1",
              "name": "招商银行储蓄卡",
              "kind": "asset",
              "opening": 9000,
              "limit": 0
          },
          {
              "id": "a2",
              "name": "微信",
              "kind": "asset",
              "opening": 500,
              "limit": 0
          },
          {
              "id": "a3",
              "name": "中信信用卡",
              "kind": "credit",
              "opening": 0,
              "limit": 20000
          }
      ],
      "categories": {
          "expense": [
              "餐饮",
              "交通",
              "日用",
              "数码电器"
          ],
          "income": [
              "工资",
              "红包"
          ],
          "transfer": [],
          "repay": [],
          "reimburse": []
      },
      "tags": {
          "expense": [
              "公司",
              "个人"
          ],
          "income": [
              "公司"
          ],
          "transfer": [],
          "repay": [],
          "reimburse": [
              "差旅"
          ]
      },
      "tx": [
          {
              "id": "t1",
              "type": "expense",
              "date": "2026-12-01",
              "time": "09:10",
              "amount": 38.5,
              "fromId": "a2",
              "from": "微信",
              "category": "餐饮",
              "tag": "个人",
              "note": "早餐"
          },
          {
              "id": "t2",
              "type": "expense",
              "date": "2026-12-01",
              "time": "12:30",
              "amount": 120,
              "fromId": "a1",
              "from": "招商银行储蓄卡",
              "category": "餐饮",
              "tag": "公司",
              "note": "客户午餐"
          },
          {
              "id": "t3",
              "type": "expense",
              "date": "2026-12-02",
              "time": "08:00",
              "amount": 15,
              "fromId": "a2",
              "from": "微信",
              "category": "交通",
              "note": "地铁"
          },
          {
              "id": "t4",
              "type": "income",
              "date": "2026-12-02",
              "time": "10:20",
              "amount": 9000,
              "toId": "a1",
              "to": "招商银行储蓄卡",
              "category": "工资",
              "tag": "公司",
              "note": "月薪"
          },
          {
              "id": "t5",
              "type": "transfer",
              "date": "2026-12-02",
              "time": "18:40",
              "amount": 300,
              "fromId": "a1",
              "from": "招商银行储蓄卡",
              "toId": "a2",
              "to": "微信",
              "note": "充值"
          },
          {
              "id": "t6",
              "type": "repay",
              "date": "2026-12-02",
              "time": "20:00",
              "amount": 2000,
              "fromId": "a1",
              "from": "招商银行储蓄卡",
              "toId": "a3",
              "to": "中信信用卡",
              "note": "还款"
          },
          {
              "id": "t7",
              "type": "expense",
              "date": "2026-12-02",
              "time": "21:15",
              "amount": 2199,
              "fromId": "a3",
              "from": "中信信用卡",
              "category": "数码电器",
              "note": "耳机",
              "discount": 99
          },
          {
              "id": "t8",
              "type": "reimburse",
              "date": "2026-12-02",
              "time": "21:40",
              "amount": 600,
              "toId": "a1",
              "to": "招商银行储蓄卡",
              "tag": "差旅",
              "note": "报销"
          }
      ],
      "settings": {},
      "meta": {},
      "accountTypes": [
          {
              "id": "asset",
              "name": "资产账户",
              "mode": "asset"
          },
          {
              "id": "credit",
              "name": "信贷账户",
              "mode": "credit"
          }
      ]
  }
);
const FIXTURE_PATH = process.env.AMHUB_FIXTURE || path.join(__dirname, 'ledger_fixture_v110.json');
const FIXTURE = fs.existsSync(FIXTURE_PATH)
  ? JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'))
  : builtinFixture();
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const box = e => { const r = e.getBoundingClientRect(); return {left:+r.left.toFixed(1),right:+r.right.toFixed(1),top:+r.top.toFixed(1),bottom:+r.bottom.toFixed(1),width:+r.width.toFixed(1),height:+r.height.toFixed(1)}; };

const NATIVE_STUB = () => {
  window.__nsCalls = [];
  window.AmhubAndroid = {
    nsRequest: function(){ window.__nsCalls.push([...arguments]); },
    exportBackup: function(n, j){ window.__export = {name:n, json:j}; },
    toast: function(){}, quitApp: function(){}, setSystemBars: function(){ (window.__bars = window.__bars || []).push([...arguments]); }
  };
};
const FETCH_STUB = () => {
  window.__nsFetch = [];
  const orig = window.fetch;
  window.fetch = function(url, opt){
    if(String(url) === '/ns'){
      window.__nsFetch.push({url:String(url), method:(opt&&opt.method)||'', headers:(opt&&opt.headers)||{}, body:(opt&&opt.body)||null});
      return Promise.resolve({ok:true, status:200, json:()=>Promise.resolve({ok:true})});
    }
    return orig.apply(this, arguments);
  };
};

(async () => {
  const browser = await puppeteer.launch({
    executablePath:'/usr/bin/google-chrome', headless:'new',
    args:['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files']
  });

  /* ================= p：桌面/浏览器通道（无原生桥，fetch 打桩） ================= */
  const p = await browser.newPage();
  await p.setViewport({width:470, height:1000, deviceScaleFactor:2});
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.evaluateOnNewDocument(FETCH_STUB);

/* v1.1.3：顶栏已下线，设置改整页 —— 把旧入口映射成一组页面内 helper，供各段断言复用 */
const SET_HELPERS = () => {
  if(window.__openSet) return;
  window.__openSet = function(){ document.getElementById('tabSet').click(); };
  window.__setAct = function(k){
    document.getElementById('tabSet').click();
    var b = document.querySelector('#settingsBody [data-set="' + k + '"]');
    if(b) b.click();
    return !!b;
  };
  window.__toggleTheme = function(){
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return window.__setAct(dark ? 'day' : 'night');
  };
  window.__themeKey = function(){
    return document.querySelector('#settingsBody .set-btns .bx.cur');
  };
  window.__backup = function(){ return window.__setAct('backup'); };
  window.__restore = function(){ return window.__setAct('restore'); };
  window.__newAccount = function(kind){ return window.__setAct('acct-' + (kind || 'asset')); };
};
  await p.evaluateOnNewDocument(SET_HELPERS);
  await p.goto(HTML, {waitUntil:'load'});
  await p.evaluate(() => { try { localStorage.clear(); } catch(e){} });
  await p.reload({waitUntil:'load'});

  console.log('\n===== A) 出厂空数据 / 版本 / 脱敏 =====');
  /* v1.3.7：开屏页是「总览」—— 先量开屏态，再切到账单页量「无流水」空态 */
  const OVA = await p.evaluate(() => ({
    tab: S.tab,
    ovActive: document.getElementById('tabOv').classList.contains('active'),
    calHidden: document.getElementById('cal').hidden,
    dateHidden: document.getElementById('dateBar').hidden,
    cards: document.querySelectorAll('#flow .card').length,
    labels: [...document.querySelectorAll('#flow .card .lab')].map(e => e.textContent),
    ids: [...document.querySelectorAll('.bottombar>button')].map(e => e.id),
    cells: document.querySelectorAll('#flow .ov-cell').length,
    entries: document.querySelectorAll('#flow [data-ov-page]').length,
    entryKeys: [...document.querySelectorAll('#flow [data-ov-page]')].map(e => e.dataset.ovPage),
    entryVals: [...document.querySelectorAll('#flow .ov-entry .val')].map(e => e.textContent),
    blocks: document.querySelectorAll('#flow .ov-block').length,
    heats: document.querySelectorAll('#flow .ov-heat').length,
    titles: [...document.querySelectorAll('#flow .ov-heat-title')].map(e => e.textContent),
    emptyTip: (document.querySelector('#flow .asset-empty') || {}).textContent || ''
  }));
  ok('A0 开屏页就是总览：六卡（资产 3 + 本月 3）+ 三块本年网格（36 格），无入口卡 / 无独立页，日历与日期条隐藏、dock 四项',
     OVA.tab === 'overview' && OVA.ovActive && OVA.calHidden && OVA.dateHidden
     && OVA.cards === 6 && OVA.entries === 0 && OVA.heats === 3 && OVA.cells === 36
     && JSON.stringify(OVA.labels) === JSON.stringify(['总资产','资产账户','信贷账户','本月支出','本月收入','本月结余'])
     && JSON.stringify(OVA.ids) === JSON.stringify(['tabOv','tabBill','tabAsset','tabSet'])
     && OVA.blocks === 0, OVA);
  ok('A0b v1.3.9 入口卡 / 返回键与 v1.3.8 两榜零残留；三块标题为结余 / 收入 / 支出',
     OVA.blocks === 0 && OVA.emptyTip === '' && OVA.entries === 0
     && OVA.entryKeys.length === 0 && OVA.entryVals.length === 0
     && JSON.stringify(OVA.titles) === JSON.stringify(['本年结余','本年收入','本年支出']), OVA);
  await p.evaluate(() => document.getElementById('tabBill').click());
  const A = await p.evaluate(() => ({
    ver:document.querySelector('.app').dataset.version,
    title:document.title,
    tx:DB.tx.length, accounts:DB.accounts.length,
    types:DB.accountTypes.map(x=>x.mode),
    empty:document.querySelector('.empty') ? document.querySelector('.empty').textContent : '',
    stubs:document.querySelectorAll('[data-stub]').length,
    hasBackup:(()=>{document.getElementById('tabSet').click();
      const r=!!document.querySelector('#settingsBody [data-set="backup"]'); document.getElementById('tabBill').click(); return r;})(),
    hasRestore:(()=>{document.getElementById('tabSet').click();
      const r=!!document.querySelector('#settingsBody [data-set="restore"]'); document.getElementById('tabBill').click(); return r;})(),
    html:(()=>{const s=document.documentElement.outerHTML; return {
      secret:/[0-9A-Za-z._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s),
      oldData:s.includes('便利店')||s.includes('t13tibezl')
    };})()
  }));
  /* 版本断言不写死具体号：只校验 data-version / title / __ver 三者同源同格式，
     升版不再需要改测试（原写死 v1.1.8 导致长期红）。 */
  ok('A1 页面版本标识自洽：data-version / title 同源、格式 x.y.z',
     /^\d+\.\d+\.\d+$/.test(A.ver) && A.title === '资产管理中枢 v' + A.ver, A);
  ok('A2 出厂无内置流水', A.tx === 0, A.tx);
  ok('A3 出厂无内置资产', A.accounts === 0, A.accounts);
  ok('A4 保留 asset/credit 两类账户型', JSON.stringify(A.types) === '["asset","credit"]', A.types);
  ok('A5 账单页显示无流水空态', A.empty.includes('无流水'), A.empty);
  ok('A6 占位按钮已全部启用', A.stubs === 0 && A.hasBackup && A.hasRestore, A);
  ok('A7 成品零凭据', A.html.secret === false, A.html);
  ok('A8 成品零内置业务数据', A.html.oldData === false, A.html);
  ok('A9 初始无运行时错误', errors.length === 0, errors);

  console.log('\n===== B) v1.1.7 标签移第二行首块（真实计算样式） =====');
  const B = await p.evaluate(() => {
    const sample = {id:'probe', type:'expense', date:S.date, time:'12:30', category:'便利店',
      tag:'餐饮', note:'测试备注', amount:100, discount:4, off:1, cashback:0.5, fee:0.2,
      reimbursed:0, from:'微信', to:''};
    const holder = document.createElement('div');
    holder.innerHTML = '<div class="flow-list">' + rowHTML(sample) + '</div>';
    holder.style.cssText = 'position:absolute;left:0;top:0;width:412px;visibility:hidden';
    document.body.appendChild(holder);
    const tag = holder.querySelector('.line2 .l .piece.tag');
    const amt = holder.querySelector('.line1 .r .amt');
    const cs = tag ? getComputedStyle(tag) : {};
    const out = {
      found:!!tag, tagText:tag ? tag.textContent : '',
      tagFS:cs.fontSize || '', tagColor:cs.color || '', tagWeight:cs.fontWeight || '',
      amtFS:amt ? getComputedStyle(amt).fontSize : '',
      inLine2:!!holder.querySelector('.line2 .l .piece.tag'),
      inLine1:!!holder.querySelector('.line1 .r .tag'),
      firstInLine2:(()=>{const l=holder.querySelector('.line2 .l');return !!(l && l.firstElementChild && l.firstElementChild.classList.contains('tag'));})(),
      acctSlot:!!holder.querySelector('.line2 .r .acct')
    };
    holder.remove();
    return out;
  });
  ok('B0 构造带标签的流水条成功（防假阳性）', B.found === true, B);
  const cssAll = await p.evaluate(() => [...document.styleSheets]
    .map(sh => [...sh.cssRules].map(r => r.cssText).join('\n')).join('\n'));
  ok('B1 标签在第二行首块、第一行金额列无标签', B.inLine2 && !B.inLine1 && B.firstInLine2 && !B.acctSlot, B);
  ok('B2 标签文字正确', B.tagText === '餐饮', B);
  ok('B3 v1.0.7 字号分层：标签 11px、金额 12.5px（分类 12 / 账户/时间 11）',
     B.tagFS === '11px' && B.amtFS === '12.5px', B);
  ok('B4 标签为高亮字（accent 色 + 600 字重，无胶囊边框）', /rgb\(/.test(B.tagColor) && B.tagWeight === '600', B);
  ok('B5 标签位为第二行首块（原时间位），不再随金额浮动', B.firstInLine2 && B.inLine2, B);

  console.log('\n===== C) 需求3/4/5 资产页灰线 · dock 固定 · 滚动条 =====');
  const C = await p.evaluate(() => {
    document.getElementById('tabAsset').click();
    const sub = document.querySelector('.asset-row.subtotal');
    const csSub = getComputedStyle(sub);
    const dock = document.querySelector('.bottombar');
    const cs = getComputedStyle(dock);
    const all = [...document.styleSheets[0].cssRules].map(r=>r.cssText).join('\n');
    return {
      subBorder:csSub.borderBottomWidth, subStyle:csSub.borderBottomStyle,
      docScroll:getComputedStyle(document.body).scrollbarWidth,
      htmlScroll:getComputedStyle(document.documentElement).scrollbarWidth,
      webkitRule:/::-webkit-scrollbar\s*\{[^}]*display:\s*none/.test(all),
      dockPosition:cs.position, dockBottom:cs.bottom, dockZ:cs.zIndex,
      dockBorderTop:cs.borderTopWidth, dockBg:cs.backgroundColor,
      btnH:+document.querySelector('#tabBill').getBoundingClientRect().height.toFixed(1),
      bodyPad:getComputedStyle(document.body).paddingBottom,
      addBtn:(()=>{document.getElementById('tabSet').click();
        const r=!!document.querySelector('#settingsBody [data-set="acct-asset"]');
        document.getElementById('tabAsset').click(); return r;})(),
      emptyTip:!!document.querySelector('.asset-empty'),
      totalRowGone:!document.querySelector('.asset-row.total'),
      summaryTotal:(document.querySelector('#assetSummary .card .val')||{}).textContent||'',
      running:getComputedStyle(document.documentElement).getPropertyValue('--fs').trim()
    };
  });
  ok('C1 账户合计下方灰线去除', C.subBorder === '0px', C);
  ok('C2 滚动条隐藏（标准属性）', C.docScroll === 'none' && C.htmlScroll === 'none', C);
  ok('C3 滚动条隐藏（webkit）', C.webkitRule === true, C.webkitRule);
  ok('C4 v1.1.0 手机竖屏：四页签改为底部悬浮 Inkline dock（fixed + bottom 8px）',
     C.dockPosition === 'fixed' && C.dockBottom === '8px' && +C.dockZ >= 30, C);
  ok('C5 dock 层级高于正文', +C.dockZ >= 30, C.dockZ);
  ok('C6 页签条自身无框（四键各自成块，条不加边）', C.dockBorderTop === '0px', C.dockBorderTop);
  ok('C7 v1.1.0 竖屏 dock 项高 48px（Inkline 栏高 48，图标 22px）', Math.abs(C.btnH - 48) < 1, C.btnH);
  ok('C8 v1.0.7 body 底部让位归零（页签移顶栏后不再为胶囊预留）',
     Math.abs(parseFloat(C.bodyPad)) < 0.6, C.bodyPad);
  ok('C9 新增账户入口在设置页「添加账户」卡（资产 / 信贷两键）', C.addBtn === true, C);
  ok('C10 空资产有引导文案', C.emptyTip === true, C);
  ok('C11 底部总资产行已移除、顶部汇总卡仍在且为 0.00', C.totalRowGone === true && C.summaryTotal.includes('0.00'), C);

  console.log('\n===== D) 需求2 资产新增 / 修改 / 删除 + 持久化 =====');
  await p.evaluate(() => window.__newAccount('asset'));
  const D0 = await p.evaluate(() => ({
    open:acctOpen(), title:document.getElementById('acctTitle').textContent,
    delHidden:document.getElementById('aDel').hidden,
    limitHidden:document.getElementById('aLimitItem').hidden
  }));
  ok('D1 点新增打开「新增账户」弹层', D0.open && D0.title === '新增账户', D0);
  ok('D2 新增态隐藏删除按钮', D0.delHidden === true, D0);
  ok('D3 资产账户隐藏信用额度', D0.limitHidden === true, D0);
  await p.evaluate(() => {
    document.getElementById('aName').value = '测试银行卡';
    document.getElementById('aBalance').value = '1234.56';
    document.getElementById('aSave').click();
    document.getElementById('tabAsset').click();   /* v1.1.3：新增入口在设置页，保存后回资产页取渲染 */
  });
  const D1 = await p.evaluate(() => ({
    n:DB.accounts.length, name:DB.accounts[0].name, opening:DB.accounts[0].opening,
    kind:DB.accounts[0].kind, bal:balanceOf(DB.accounts[0]),
    row:document.querySelector('[data-acct]') ? document.querySelector('[data-acct]').textContent : '',
    stored:JSON.parse(localStorage.getItem('amhub_v100_db')||'{}').accounts.length
  }));
  ok('D4 新增账户写入 DB', D1.n === 1 && D1.name === '测试银行卡', D1);
  ok('D5 填写余额反推期初正确', D1.opening === 1234.56 && D1.bal === 1234.56, D1);
  ok('D6 资产账户 kind 映射正确', D1.kind === 'asset', D1);
  ok('D7 资产页渲染可点击账户行', D1.row.includes('测试银行卡') && D1.row.includes('1234.56'), D1.row);
  ok('D8 改动已落 localStorage', D1.stored === 1, D1);
  await p.evaluate(() => document.querySelector('[data-acct]').click());
  const D2 = await p.evaluate(() => ({
    title:document.getElementById('acctTitle').textContent,
    name:document.getElementById('aName').value,
    bal:document.getElementById('aBalance').value,
    delHidden:document.getElementById('aDel').hidden
  }));
  ok('D9 点账户行进入「修改账户」', D2.title === '修改账户' && D2.name === '测试银行卡', D2);
  ok('D10 修改态回填余额', D2.bal === '1234.56', D2);
  ok('D11 修改态显示删除按钮', D2.delHidden === false, D2);
  await p.evaluate(() => {
    document.getElementById('aKind').value = 'credit';
    document.getElementById('aKind').dispatchEvent(new Event('change'));
    document.getElementById('aLimit').value = '30000';
    document.getElementById('aBalance').value = '-14000';
    document.getElementById('aSave').click();
  });
  const D3 = await p.evaluate(() => ({
    kind:DB.accounts[0].kind, mode:modeOfKind(DB.accounts[0].kind), limit:DB.accounts[0].limit,
    bal:balanceOf(DB.accounts[0]),
    creditMeta:document.querySelector('.credit-meta') ? document.querySelector('.credit-meta').textContent : '',
    cards:[...document.querySelectorAll('.asset-summary .card .val')].map(x=>x.textContent)
  }));
  ok('D12 信贷类型映射正确', D3.kind === 'credit' && D3.mode === 'credit', D3);
  ok('D13 余额与额度修改生效', D3.bal === -14000 && D3.limit === 30000, D3);
  ok('D14 信贷已用/可用行仍渲染', D3.creditMeta.includes('已用14000.00/30000.00') && D3.creditMeta.includes('可用16000.00'), D3.creditMeta);
  ok('D15 顶部三卡片金额两位小数（不加千分位）', D3.cards.every(x=>/^-?\d+\.\d{2}$/.test(x)), D3.cards);
  await p.reload({waitUntil:'load'});
  const D4 = await p.evaluate(() => {
    document.getElementById('tabAsset').click();
    return {n:DB.accounts.length, kind:modeOfKind(DB.accounts[0].kind), bal:balanceOf(DB.accounts[0])};
  });
  ok('D16 刷新后账户修改不丢', D4.n === 1 && D4.kind === 'credit' && D4.bal === -14000, D4);
  await p.evaluate(() => {
    document.querySelector('[data-acct]').click();
    document.getElementById('aDel').click();
  });
  const D5 = await p.evaluate(() => ({armed:document.getElementById('aDel').textContent, n:DB.accounts.length}));
  ok('D17 删除需二次确认', D5.armed.includes('再点一次') && D5.n === 1, D5);
  await p.evaluate(() => document.getElementById('aDel').click());
  const D6 = await p.evaluate(() => ({n:DB.accounts.length}));
  ok('D18 二次确认后删除账户', D6.n === 0, D6);

  console.log('\n===== E) 需求6/7/9 导入导出、恢复备份、清空 =====');
  const bad = JSON.parse(JSON.stringify(FIXTURE));
  bad.settings.backup = {user:'evil@example.com', pass:'evil-app-pass'};
  const E = await p.evaluate(d => {
    const o = applyDB(d);
    return {tx:o.tx.length, accounts:o.accounts.length, hasBackup:!!DB.settings.backup,
            secret:JSON.stringify(DB).includes('evil-app-pass'),
            stored:JSON.parse(localStorage.getItem('amhub_v100_db')||'{}'),
            rows:document.querySelectorAll('.flow-row').length};
  }, bad);
  ok('E1 导入 fixture 全部流水', E.tx === FIXTURE.tx.length, E.tx);
  ok('E2 导入 fixture 全部账户', E.accounts === FIXTURE.accounts.length, E.accounts);
  ok('E3 导入剔除 settings.backup 凭据', E.hasBackup === false && E.secret === false, E);
  ok('E4 导入后落盘且不含凭据', E.stored.tx.length === FIXTURE.tx.length && !JSON.stringify(E.stored).includes('evil-app-pass'), Object.keys(E.stored));
  ok('E5 导入后当天流水渲染', E.rows > 0, E.rows);
  const E2 = await p.evaluate(() => {
    const o = dataForSync();
    return {app:o.__app, ver:o.__ver, hasBackup:!!o.settings.backup, hasNutstore:('nutstore' in o),
            hasSecret:JSON.stringify(o).includes('evil-app-pass'), tx:o.tx.length};
  });
  ok('E6 导出标记产品与版本', E2.app === '资产管理中枢' && E2.ver === 'v' + A.ver, E2);
  ok('E7 导出数据剔除凭据', !E2.hasBackup && !E2.hasNutstore && !E2.hasSecret, E2);
  ok('E8 导出含全部流水', E2.tx === FIXTURE.tx.length, E2.tx);
  const E3 = await p.evaluate(() => {
    window.__openSet();
    const ios = [...document.querySelectorAll('#settingsBody [data-io]')].map(x=>x.dataset.io);
    const nss = [...document.querySelectorAll('#settingsBody [data-ns]')].map(x=>x.dataset.ns);
    return {ios, nss, nsUser:!!document.getElementById('nsUser'), nsPass:document.getElementById('nsPass').type,
            nsPath:document.getElementById('nsPath').value, nsKeep:document.getElementById('nsKeep').value};
  });
  ok('E9 设置页有导出/导入/清空三项', JSON.stringify(E3.ios) === '["export","import","clear"]', E3.ios);
  ok('E10 设置页坚果云保留「保存配置 / 测试连接」两键（上传下载已并入「备份 / 恢复」）', JSON.stringify(E3.nss) === '["save","test"]', E3.nss);
  ok('E11 坚果云账号/密码/目录/份数齐备', E3.nsUser && E3.nsPass === 'password' && E3.nsPath === '资产管理中枢' && E3.nsKeep === '30', E3);
  await p.evaluate(() => document.getElementById('tabBill').click());
  const E4 = await p.evaluate(() => {
    window.__backup();
    return {name:(window.__exportName||''), html:document.body.innerHTML.includes('blob:')};
  });
  ok('E12 顶部「备份」可点击且无异常', errors.length === 0, errors);
  const E5 = await p.evaluate(() => {
    localStorage.removeItem('amhub_v100_autobackup');
    window.__restore();
    const sh = document.getElementById('restoreSheet');
    const opened = sh.classList.contains('on');
    const opts = [...document.querySelectorAll('#restoreBtns [data-restore]')].map(x => x.dataset.restore);
    let clicks = 0;
    const f = document.getElementById('importFile');
    const rec = () => clicks++;
    f.addEventListener('click', rec);
    document.querySelector('[data-restore="local"]').click();
    f.removeEventListener('click', rec);
    return {file:!!f, opened, opts, closed:!sh.classList.contains('on'), clicks};
  });
  ok('E13 顶部「恢复」弹来源选择框；无自动备份时选本地回退文件选择器并收起弹层',
     E5.file && E5.opened && JSON.stringify(E5.opts) === '["local","cloud"]'
     && E5.closed && E5.clicks === 1, E5);

  console.log('\n===== F) 需求8 坚果云 · 桌面 /ns 通道契约 =====');
  const F = await p.evaluate(async () => {
    NS.user = 'u@example.com'; NS.pass = 'app-pass'; NS.path = '资产管理中枢';
    await nsCall('GET', false, null);
    await nsCall('PUT', false, '{"a":1}');
    return window.__nsFetch.map(x => ({url:x.url, method:x.method, path:x.headers['X-NS-Path'],
      user:x.headers['X-NS-User'], keep:x.headers['X-NS-Keep'], probe:!!x.headers['X-NS-Probe']}));
  });
  ok('F1 桌面走同源 /ns', F.length === 2 && F.every(x=>x.url === '/ns'), F);
  ok('F2 桌面 X-NS-Path 只传目录名（资产管理中枢）', F.every(x=>x.path === '%E8%B5%84%E4%BA%A7%E7%AE%A1%E7%90%86%E4%B8%AD%E6%9E%A2'), F.map(x=>x.path));
  ok('F3 桌面凭据按头传递', F.every(x=>x.user === 'u@example.com'), F);
  ok('F4 桌面 PUT 带 keep', F[1].keep === '30', F[1]);
  ok('F5 桌面 GET 不带 probe', F[0].probe === false, F[0]);
  const F2 = await p.evaluate(() => {
    const b = nsBridgePath('资产管理中枢'), d = nsDirPath('/资产管理中枢/'), already = nsBridgePath('资产管理中枢/backup.json');
    return {b, d, already, old:nsBridgePath('资产管理中枢备份')};
  });
  ok('F6 原生桥 path 补 backup.json', F2.b === '资产管理中枢/backup.json', F2);
  ok('F7 桌面 path 归一化去斜杠', F2.d === '资产管理中枢', F2);
  ok('F8 已是完整路径不重复拼', F2.already === '资产管理中枢/backup.json', F2);
  ok('F9 旧目录回退路径正确', F2.old === '资产管理中枢备份/backup.json', F2);

  console.log('\n===== N) v1.1.5 起：顶部备份双写 / 恢复来源（桌面 /ns 通道） =====');
  const N1 = await p.evaluate(async () => {
    window.__nsFetch.length = 0;
    window.__backup();
    await new Promise(r => setTimeout(r, 150));
    return {puts:window.__nsFetch.filter(x => x.method === 'PUT').length,
            paths:window.__nsFetch.map(x => x.headers['X-NS-Path']),
            status:NS.status, toast:document.getElementById('toast').textContent};
  });
  ok('N1 顶部「备份」在桌面通道发起云端 PUT（与本地导出并行）', N1.puts === 1, N1);
  ok('N2 云端 PUT 的 X-NS-Path 仍为「资产管理中枢」目录',
     N1.paths.length === 1 && N1.paths[0] === '%E8%B5%84%E4%BA%A7%E7%AE%A1%E7%90%86%E4%B8%AD%E6%9E%A2', N1.paths);
  ok('N3 双写结果写入 NS.status（设置页可查详情）',
     /本地 已备份到固定备份区 资产管理中枢_备份_/.test(N1.status) && /云端 已备份到坚果云/.test(N1.status), N1.status);
  ok('N4 双写完成给出汇总提示', N1.toast === '本地 + 云端备份完成', N1.toast);
  const N2 = await p.evaluate(async () => {
    window.__nsFetch.length = 0;
    window.__restore();
    const opened = document.getElementById('restoreSheet').classList.contains('on');
    document.querySelector('[data-restore="cloud"]').click();
    await new Promise(r => setTimeout(r, 150));
    return {opened, closed:!document.getElementById('restoreSheet').classList.contains('on'),
            gets:window.__nsFetch.filter(x => x.method === 'GET').length};
  });
  ok('N5 选「云端备份」关闭选择框并发起 GET 恢复', N2.opened && N2.closed && N2.gets >= 1, N2);
  const N3 = await p.evaluate(async () => {
    NS.user = ''; NS.pass = ''; persistNS();
    window.__nsFetch.length = 0;
    window.__backup();
    await new Promise(r => setTimeout(r, 100));
    const out = {puts:window.__nsFetch.length, status:NS.status,
                 toast:document.getElementById('toast').textContent};
    NS.user = 'u@example.com'; NS.pass = 'app-pass'; persistNS();
    return out;
  });
  ok('N6 未配置坚果云时只做本地备份、不阻断、给出提示',
     N3.puts === 0 && /本地 已备份到固定备份区/.test(N3.status) && /未配置坚果云/.test(N3.status)
     && N3.toast === '本地已备份 · 云端未配置', N3);

  console.log('\n===== G) 需求8 坚果云 · 原生桥 8 参数（APK 通道） =====');
  const pn = await browser.newPage();
  await pn.setViewport({width:470, height:1000, deviceScaleFactor:2});
  const nErrors = [];
  pn.on('pageerror', e => nErrors.push(e.message));
  await pn.evaluateOnNewDocument(NATIVE_STUB);
  await pn.evaluateOnNewDocument(SET_HELPERS);
  await pn.goto(HTML, {waitUntil:'load'});
  const G = await pn.evaluate(async () => {
    NS.user = 'u@example.com'; NS.pass = 'app-pass'; NS.path = '资产管理中枢'; NS.keep = 30;
    let r;
    const pr = nsCall('PUT', false, '{"x":1}');
    const c = window.__nsCalls[0];
    window.__amhubNsDone(c[0], 201, '{"ok":true}');
    r = await pr;
    return {argc:c.length, method:c[1], user:c[2], pass:c[3], path:c[4], probe:c[5], body:c[6], keep:c[7], r};
  });
  ok('G1 nsRequest 恰好 8 个 String 实参', G.argc === 8, G);
  ok('G2 方法 / 凭据正确', G.method === 'PUT' && G.user === 'u@example.com' && G.pass === 'app-pass', G);
  ok('G3 原生桥 path 为完整文件路径', G.path === '资产管理中枢/backup.json', G.path);
  ok('G4 body 非空串（不传 null）', G.body === '{"x":1}', G.body);
  ok('G5 keep 传字符串', G.keep === '30', G.keep);
  ok('G6 回调解析状态', G.r.ok === true && G.r.status === 201, G.r);
  const G2 = await pn.evaluate(() => {
    const o = dataForSync();
    return {hasNutstore:'nutstore' in o, hasPass:JSON.stringify(o).includes('app-pass'), tx:o.tx.length};
  });
  ok('G7 上传内容剔除本机坚果云配置', !G2.hasNutstore && !G2.hasPass, G2);
  const G3 = await pn.evaluate(() => {
    exportBackup();
    return window.__export ? {name:window.__export.name, hasPass:window.__export.json.includes('app-pass')} : null;
  });
  ok('G8 APK 导出走原生 exportBackup', G3 && G3.name.startsWith('资产管理中枢_备份_'), G3);
  ok('G9 原生导出内容无凭据', G3 && !G3.hasPass, G3);
  const G4 = await pn.evaluate(async () => {
    window.__nsCalls.length = 0;
    const pr = nsCall('GET', false, null);
    const c = window.__nsCalls[0];
    window.__amhubNsDone(c[0], 404, '{"error":"not found"}');
    await pr.catch(()=>{});
    return window.__nsCalls.map(x => ({path:x[4], method:x[1]}));
  });
  ok('G10 409/404 触发旧目录回退（前端兜）', G4.length === 1 && G4[0].path === '资产管理中枢/backup.json', G4);
  ok('G11 原生页无运行时错误', nErrors.length === 0, nErrors);
  const Gbars = await pn.evaluate(() => window.__bars || []);
  ok('G12 v1.0.7 APK 原生桥启动即刷纸白（不透明浅色 / 深色图标）', Gbars.length > 0
     && Gbars.every(x => x[0] === '#ffffffff' && x[1] === true), Gbars.slice(0, 3));

  console.log('\n===== O) v1.1.5 起：顶部备份双写 / 云端恢复（原生桥通道） =====');
  const O1 = await pn.evaluate(async () => {
    NS.user = 'u@example.com'; NS.pass = 'app-pass'; NS.path = '资产管理中枢';
    window.__nsCalls.length = 0; window.__export = null;
    window.__backup();
    const c = window.__nsCalls[0];
    if(c) window.__amhubNsDone(c[0], 201, '{"ok":true}');
    await new Promise(r => setTimeout(r, 100));
    return {argc:c && c.length, method:c && c[1], path:c && c[4],
            localBak:!!localStorage.getItem('amhub_v100_autobackup'),
            exportCalled:!!window.__export, status:NS.status,
            toast:document.getElementById('toast').textContent};
  });
  ok('O1 顶部「备份」静默写固定备份区 + 原生桥 PUT（8 参），不调 SAF 导出桥',
     O1.localBak && !O1.exportCalled && O1.method === 'PUT' && O1.argc === 8, O1);
  ok('O2 原生桥 path 仍为 资产管理中枢/backup.json', O1.path === '资产管理中枢/backup.json', O1.path);
  ok('O3 双写完成提示与详情',
     O1.toast === '本地 + 云端备份完成' && /云端 已备份到坚果云/.test(O1.status), O1);
  const O2 = await pn.evaluate(async () => {
    window.__nsCalls.length = 0;
    const backup = JSON.stringify(dataForSync());
    window.__restore();
    const opened = document.getElementById('restoreSheet').classList.contains('on');
    document.querySelector('[data-restore="cloud"]').click();
    const c = window.__nsCalls[0];
    if(c) window.__amhubNsDone(c[0], 200, backup);
    await new Promise(r => setTimeout(r, 100));
    return {opened, method:c && c[1], path:c && c[4],
            closed:!document.getElementById('restoreSheet').classList.contains('on'),
            toast:document.getElementById('toast').textContent};
  });
  ok('O4 选「云端备份」在 APK 通道发起 GET 并关闭选择框',
     O2.opened && O2.method === 'GET' && O2.closed, O2);
  ok('O5 云端恢复成功并提示', O2.toast === '云端恢复完成', O2);
  const O3 = await pn.evaluate(() => {
    window.__restore();
    const before = document.getElementById('restoreSheet').classList.contains('on');
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    return {before, after:document.getElementById('restoreSheet').classList.contains('on')};
  });
  ok('O6 Escape 可关闭恢复选择框', O3.before && !O3.after, O3);
  ok('O7 原生页全程无运行时错误', nErrors.length === 0, nErrors);
  await pn.close();

  console.log('\n===== H) 旧版式 / 金额口径不回退 =====');
  const H = await p.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const row = document.querySelector('.flow-row');
    const cs = getComputedStyle(row);
    const l1 = row.querySelector('.line1 .l'), l2 = row.querySelector('.line2 .l');
    const a = l1.querySelector('.piece:first-child'), b = l2.querySelector('.piece:first-child');
    const rows = [...document.querySelectorAll('.flow-row')];
    /* 当天渲染的流水未必带标签/调整项，用构造样本做真实布局，避免假阴性 */
    const sample = {id:'probe2', type:'expense', date:S.date, time:'12:30', category:'便利店',
      tag:'餐饮', note:'测试备注', amount:100, discount:4, off:1, cashback:0.5, fee:0.2,
      reimbursed:0, from:'微信', to:''};
    const holder = document.createElement('div');
    holder.innerHTML = '<div class="flow-list">' + rowHTML(sample) + '</div>';
    holder.style.cssText = 'position:absolute;left:0;top:0;width:412px;visibility:hidden';
    document.body.appendChild(holder);
    const pr = holder.querySelector('.flow-row');
    const pl1 = pr.querySelector('.line1 .l');
    const adj = pl1.querySelector('.piece.adj');
    const r = pr.querySelector('.line2 .r');
    const tag = pr.querySelector('.line2 .l .piece.tag');
    const out = {
      fs:root.getPropertyValue('--fs').trim(), bd:root.getPropertyValue('--bd').trim(), gap:root.getPropertyValue('--flow-gap').trim(),
      edge:root.getPropertyValue('--edge').trim(),
      rowBorder:cs.borderBottomWidth, rowCursor:cs.cursor,
      lastBorder:getComputedStyle(rows[rows.length-1]).borderBottomWidth,
      badgeH:+pr.querySelector('.badge').getBoundingClientRect().height.toFixed(1),
      badgeRadius:getComputedStyle(pr.querySelector('.badge')).borderTopLeftRadius,
      bodyH:+pr.querySelector('.body').getBoundingClientRect().height.toFixed(1),
      gapPx:getComputedStyle(l1).gap, aLeft:a?+a.getBoundingClientRect().left.toFixed(1):0, bLeft:b?+b.getBoundingClientRect().left.toFixed(1):0,
      adjWrap:getComputedStyle(pl1).flexWrap, adjText:adj ? adj.textContent : '',
      tagInLine2:!!tag, tagInLine1:!!pr.querySelector('.line1 .r .tag'),
      tagBorder:tag ? getComputedStyle(tag).borderTopWidth : 'none',
      timeColor:(()=>{const s=l2.querySelector('.sub');return s?getComputedStyle(s).color:'';})(),
      bodyColor:getComputedStyle(document.body).color,
      outerBorder:getComputedStyle(document.querySelector('.app')).borderTopWidth
    };
    holder.remove();
    return out;
  });
  ok('H1 全站字号变量仍在', H.fs.includes('clamp'), H.fs);
  ok('H2 旧 --bd 下线：间距走 --flow-gap 5px，四格等宽',
     H.bd === '' && H.gap === '5px' && !!H.edge, H);
  /* v1.5.0：用户要求把「账页」改回卡片瀑布 —— 每条四边 1px 发丝边 + 12px 圆角 + 面色底，
     末条不再并成一条下划线，行间由 6px gap 分开。 */
  ok('H3 v1.5.0 流水条恢复卡片：四边 1px 发丝边 + 12px 圆角 + 面色底，末条同样成卡',
     H.rowBorder === '1px' && H.lastBorder === '1px'
     && /\.flow-row[^{]*\{[^}]*border-radius:\s*12px/.test(cssAll.replace(/\s+/g, ' '))
     && /\.flow-row[^{]*\{[^}]*background:\s*var\(--surface\)/.test(cssAll.replace(/\s+/g, ' ')), H);
  ok('H4 流水条仍可点击编辑', H.rowCursor === 'pointer', H.rowCursor);
  /* v1.1.2：调整项/第二行字号缩到 10px 后两行自然高度收紧到 36px（=徽标高）。
     原硬断言 bodyH>badgeH 是按旧大字号定的；徽标仍固定 36×36 未被拉伸，改断言 >=。 */
  ok('H5 v1.0.7 徽标为 28×28 面色块（8px），两行内容自然高 34px',
     H.badgeH === 28 && H.badgeRadius === '8px' && H.bodyH >= 30, H);
  ok('H6 分类↔时间左缘对齐', H.aLeft === H.bLeft, H);
  ok('H7 第一行不折行', H.adjWrap === 'nowrap', H.adjWrap);
  ok('H8 调整项用 | 单行连接且立减并入优惠', H.adjText === '优惠+5|返现+0.5|手续费-0.2', H.adjText);
  /* v1.3.5 起标签移到第一行金额前（第二行只剩账户），v1.3.7 沿用 */
  ok('H9 v1.1.6 标签在第二行首块、金额列无标签', H.tagInLine2 && !H.tagInLine1, H);
  ok('H10 标签无边框', H.tagBorder === '0px' || H.tagBorder === 'none', H.tagBorder);
  ok('H11 v1.1.6 时间已移除（无 .sub 节点），不影响字色统一',
     H.timeColor === '' && H.bodyColor.length > 0, H);
  ok('H12 无最外圈黑边', H.outerBorder === '0px', H.outerBorder);
  const K = await p.evaluate(() => {
    const t = {type:'expense', amount:100, discount:4, cashback:0.5, fee:0.2, off:0, reimbursed:0};
    const m = {type:'transfer', amount:100, off:2, recv:99, discount:1, cashback:0, fee:0, from:'付款账户', to:'收款账户'};
    return {netOut:netOut(t), outOf:outOf(m), recvOf:recvOf(m), reimNet:reimNet({reimbursed:20,fee:1}),
            diffOf:diffOf(m), delta:deltaOf(t), money:money(-25186.7),
            adjust:adjustParts({discount:4,off:1,cashback:.5,fee:.2,reimbursed:6})};
  });
  ok('H13 netOut 口径未改', K.netOut === 95.5, K);
  ok('H14 outOf / recvOf / diffOf 口径未改', K.outOf === 98 && K.recvOf === 99 && K.diffOf === 1, K);
  ok('H15 reimNet / deltaOf 口径未改', K.reimNet === 19 && K.delta === -95.5, K);
  ok('H16 money() 两位小数、不加千分位', K.money === '-25186.70', K.money);
  ok('H17 调整项无 type 时只显示返现/手续费（双端优惠由价差派生）', K.adjust.length === 2, K.adjust);
  const R = await p.evaluate(() => {
    document.getElementById('btnAdd').click();
    const r = {type:S_ADD.type, fromDisabled:document.getElementById('fFrom').disabled, toDisabled:document.getElementById('fTo').disabled,
               rows:document.querySelectorAll('#fieldGrid .frow').length,
               note:!!document.getElementById('fNote')};
    document.getElementById('sheetClose').click();
    return r;
  });
  ok('H18 记账四行字段 + 备注仍在', R.rows === 4 && R.note, R);
  ok('H19 支出禁用收入账户', !R.fromDisabled && R.toDisabled, R);
  ok('H20 无致命运行时错误（全程）', errors.length === 0, errors);

  console.log('\n===== I) 刷新持久化（流水改删） =====');
  const I0 = await p.evaluate(() => {
    const t = DB.tx[0];
    const before = t.note || '';
    DB.tx[0].note = '回归标记';
    persistDB();
    return {id:t.id, before};
  });
  await p.reload({waitUntil:'load'});
  const I1 = await p.evaluate(id => {
    const t = DB.tx.find(x=>x.id === id);
    return {note:t ? t.note : null, n:DB.tx.length, accounts:DB.accounts.length};
  }, I0.id);
  ok('I1 刷新后流水修改不丢', I1.note === '回归标记', I1);
  ok('I2 刷新后导入的流水与账户完整', I1.n === FIXTURE.tx.length && I1.accounts === FIXTURE.accounts.length, I1);


  console.log('\n===== L) dock 下移（v1.1.4 起）+ 底部取色区 =====');
  const L = await p.evaluate(() => {
    const cs = e => getComputedStyle(e);
    const bar = document.querySelector('.bottombar');
    /* v1.3.7：dock 变成四项，逐个量外框与位置（等宽 = 矩形框一样大的硬证据） */
    const btns = [...document.querySelectorAll('.bottombar>button')];
    const b1 = btns[0];
    const four = e => [cs(e).borderTopWidth, cs(e).borderRightWidth, cs(e).borderBottomWidth, cs(e).borderLeftWidth];
    const dr = bar.getBoundingClientRect();
    const pillEl = bar.querySelector('.ink-dock-pill');
    const pr = pillEl ? pillEl.getBoundingClientRect() : {width:0,height:0,top:0,left:0};
    const ico = b1.querySelector('.dock-ico');
    const icoR = ico ? ico.getBoundingClientRect() : {width:0,height:0};
    return {
      dockTop: cs(bar).borderTopWidth,
      dockRadius: cs(bar).borderTopLeftRadius,
      pillW: +pr.width.toFixed(1), pillH: +pr.height.toFixed(1),
      pillTop: +(pr.top - dr.top).toFixed(1),
      pillBg: pillEl ? cs(pillEl).backgroundColor : '',
      pillDisp: pillEl ? cs(pillEl).display : '',
      icoW: +icoR.width.toFixed(1), icoH: +icoR.height.toFixed(1),
      barGap: cs(bar).gap,
      four: btns.map(four),
      rect: btns.map(e => { const r = e.getBoundingClientRect();
        return {id:e.id, l:+r.left.toFixed(2), r:+r.right.toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2)}; }),
      dockL: +dr.left.toFixed(2), dockR: +dr.right.toFixed(2), dockH: +dr.height.toFixed(2),
      sheetPb: parseFloat(cs(document.getElementById('sheet')).paddingBottom),
      sheetB: ['Top','Right','Bottom','Left'].map(k => cs(document.getElementById('sheet'))['border' + k + 'Width']),
      sheetRadiusTop: cs(document.getElementById('sheet')).borderTopLeftRadius,
      dockPb: parseFloat(cs(bar).paddingBottom),
      btnTop: cs(b1).top,
      bodyPb: parseFloat(cs(document.body).paddingBottom),
      dockGap: +(window.innerHeight - b1.getBoundingClientRect().bottom).toFixed(1),
      htmlBg: cs(document.documentElement).backgroundColor,
      scheme: cs(document.documentElement).colorScheme,
       sheetBorderBottom: cs(document.getElementById('sheet')).borderBottomColor,
      metaDark: !!document.querySelector('meta[name="theme-color"][media*="dark"]'),
      fn: typeof forceWhiteBars, soon: typeof forceWhiteBarsSoon
    };
  });
  ok('L1 页签条无整框发丝边（0px，边只落在四键身上）', L.dockTop === '0px', L.dockTop);
  ok('L2 v1.1.0 竖屏 dock：四键无描边，选中态由 48×34 白滑块表达（999px 胶囊）',
     L.four.length === 4 && L.four.every(f => f.every(x => x === '0px'))
     && L.pillDisp === 'block' && Math.abs(L.pillW - 48) < 0.6 && Math.abs(L.pillH - 34) < 0.6
     && L.pillBg === 'rgb(255, 255, 255)' && Math.abs(L.pillTop - 7) < 0.6 && L.dockRadius === '999px',
     {four:L.four, pill:[L.pillW,L.pillH,L.pillTop,L.pillBg], r:L.dockRadius});
  ok('L3 v1.1.0 四键等宽 72px、高 48px，图标 22×22（Inkline 版式引擎）',
     new Set(L.rect.map(r => r.w)).size === 1 && L.rect.every(r => Math.abs(r.w - 72) < 0.6 && r.h === 48)
     && Math.abs(L.icoW - 22) < 0.6 && Math.abs(L.icoH - 22) < 0.6, {rect:L.rect, ico:[L.icoW,L.icoH]});
  ok('L4 四键紧邻无间隙（gap 0）', L.barGap === '0px'
     && L.rect.slice(1).every((r, i) => Math.abs(r.l - L.rect[i].r) < 0.02), {gap:L.barGap, rect:L.rect});
  ok('L5 条内衬 3px：首键左缘 = 条左 + 3，末键右缘 = 条右 - 3',
     Math.abs(L.rect[0].l - (L.dockL + 3)) < 0.02
     && Math.abs(L.rect[3].r - (L.dockR - 3)) < 0.02, {dock:[L.dockL, L.dockR], rect:L.rect});
  ok('L6 bottom sheet 底部内边距 16px + 安全区', Math.abs(L.sheetPb - 16) < 0.01, L.sheetPb);
  ok('L7 v1.1.0 竖屏 dock 内衬 3px（Inkline inset）', Math.abs(L.dockPb - 3) < 0.01, L.dockPb);
  ok('L8 body 底部让位 0px（页签移顶栏后没有悬浮胶囊要躲）',
     Math.abs(L.bodyPb) < 0.6, L.bodyPb);
  ok('L9 v1.0.7 html 默认纸白底 + color-scheme:light（默认白天）',
     L.htmlBg === 'rgb(255, 255, 255)' && L.scheme === 'light', {bg:L.htmlBg, scheme:L.scheme});
  ok('L10 深色模式 theme-color 兜底', L.metaDark === true, L.metaDark);
  ok('L11 forceWhiteBars / forceWhiteBarsSoon 可用', L.fn === 'function' && L.soon === 'function', L);
  ok('L12 bottom sheet 上/左/右 1px 发丝边、底边开口、顶部 20px 圆角',
     L.sheetB[0] === '1px' && L.sheetB[1] === '1px' && L.sheetB[2] === '0px'
     && L.sheetB[3] === '1px' && L.sheetRadiusTop === '20px',
     {b:L.sheetB, r:L.sheetRadiusTop});
  ok('L13 v1.1.0 竖屏 dock 高 48px、离底 8px（抬在手势条安全区之上）',
     Math.abs(L.dockH - 48) < 0.01 && Math.abs(L.dockGap - 8) < 0.6, {gap:L.dockGap, h:L.dockH});

  ok('L14 按键铺满 48px 栏高（内衬 3px），条内衬 3px',
     L.btnTop === '0px' && Math.abs(L.dockPb - 3) < 0.01 && Math.abs(L.dockH - 48) < 0.01,
     {top:L.btnTop, pb:L.dockPb, h:L.dockH});

  console.log('\n===== M) 系统栏不透明白 + 关对比度强制（v1.1.4 起）（生命周期 + 弹层） =====');
  const M = await p.evaluate(async () => {
    window.__bars = [];
    window.AmhubAndroid = Object.assign(window.AmhubAndroid || {}, {
      setSystemBars: (c, d) => window.__bars.push([c, d])
    });
    forceWhiteBars();
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('resize'));
    openSheet();
    await new Promise(r => setTimeout(r, 700));
    closeSheet();
    await new Promise(r => setTimeout(r, 700));
    return {total:window.__bars.length, uniq:[...new Set(window.__bars.map(x => x.join('|')))]};
  });
  ok('M1 刷白调用被记录', M.total > 0, M);
  ok('M2 生命周期 + 弹层开关均补刷（含延迟重试）', M.total >= 8, M);
  ok('M3 参数恒为 #ffffffff / true（不透明纸白 + 深色手势图标）', M.uniq.length === 1 && M.uniq[0] === '#ffffffff|true', M);

  /* ================= 截图 ================= */
  const shots = async (page, name, prep) => {
    if (prep) await page.evaluate(prep);
    await wait(260);
    await page.screenshot({path:path.join(SHOT, name), fullPage:false});
  };
  await shots(p, '资产管理中枢_v1.2.8_账单页.png', () => { document.getElementById('tabBill').click(); setDate('2026-11-01'); });
  await shots(p, '资产管理中枢_v1.2.8_资产页.png', () => { document.getElementById('tabAsset').click(); });
  await shots(p, '资产管理中枢_v1.2.8_设置页.png', () => { window.__openSet(); });
  await shots(p, '资产管理中枢_v1.2.8_账户修改.png', () => {
    document.getElementById('tabAsset').click();
    document.querySelector('[data-acct]').click();
  });
  await shots(p, '资产管理中枢_v1.2.8_空数据.png', () => {
    document.getElementById('acctClose').click();
    applyDB({version:'1.2.8',accounts:[],categories:{},tags:{},tx:[],settings:{},meta:{},accountTypes:[{id:'asset',name:'资产账户',mode:'asset'},{id:'credit',name:'信贷账户',mode:'credit'}]});
    document.getElementById('tabBill').click();
  });
  console.log('\n截图: 5 张已输出到工作区');


  console.log('\n===== P) v1.1.6 起：明暗主题 + 固定备份闭环（独立页面，零污染） =====');
  const pq = await browser.newPage();
  await pq.setViewport({width:360, height:780});
  await pq.evaluateOnNewDocument(() => {
    window.__bars = []; window.__export = null;
    window.AmhubAndroid = {
      setSystemBars:(c,l)=>window.__bars.push([c,l]),
      nsRequest:()=>{}, exportBackup:(n,j)=>{window.__export={name:n,json:j};},
      toast:()=>{}, quitApp:()=>{}
    };
  });
  const qErrors = [];
  pq.on('pageerror', e => qErrors.push(e.message));
  await pq.evaluateOnNewDocument(SET_HELPERS);
  await pq.goto(HTML, {waitUntil:'load'});
  await pq.evaluate(() => { try{localStorage.clear();}catch(e){} });
  await pq.reload({waitUntil:'load'});
  const P1 = await pq.evaluate(() => ({
    theme:document.documentElement.getAttribute('data-theme'),
    bg:getComputedStyle(document.documentElement).backgroundColor,
    scheme:getComputedStyle(document.documentElement).colorScheme,
    pressed:(()=>{document.getElementById('tabSet').click(); const c=document.querySelector('#settingsBody .bx.cur'); const t=c?c.textContent.trim():''; document.getElementById('tabBill').click(); return t;})(),
    text:'明暗切换',
    meta:document.querySelector('meta[name="theme-color"]').getAttribute('content'),
    bars:window.__bars.slice(-1)[0]
  }));
  ok('P1 v1.0.7 默认白天态：data-theme 缺省 / 纸白底 / light / 按钮显示「日间模式」',
     P1.theme === null && P1.bg === 'rgb(255, 255, 255)' && P1.scheme === 'light'
     && P1.pressed === '日间模式' && P1.text === '明暗切换' && P1.meta === '#ffffff', P1);
  ok('P2 默认系统栏为不透明纸白 + 深色图标',
     P1.bars && P1.bars[0] === '#ffffffff' && P1.bars[1] === true, P1.bars);
  const P2 = await pq.evaluate(() => {
    window.__bars.length = 0;
    window.__toggleTheme();
    return {theme:document.documentElement.getAttribute('data-theme'),
            bg:getComputedStyle(document.documentElement).backgroundColor,
            bodyBg:getComputedStyle(document.body).backgroundColor,
            scheme:getComputedStyle(document.documentElement).colorScheme,
            pressed:(()=>{document.getElementById('tabSet').click(); const c=document.querySelector('#settingsBody .bx.cur'); const t=c?c.textContent.trim():''; document.getElementById('tabBill').click(); return t;})(),
            meta:document.querySelector('meta[name="theme-color"]').getAttribute('content'),
            key:localStorage.getItem('amhub_v100_theme'),
            bars:window.__bars.slice(-1)[0]};
  });
  ok('P3 点「明暗」切到夜晚：变量反转 / color-scheme=dark / 持久化 / meta 同步',
     P2.theme === 'dark' && P2.bg === 'rgb(0, 0, 0)' && P2.bodyBg === 'rgb(0, 0, 0)'
     && P2.scheme === 'dark' && P2.pressed === '夜间模式' && P2.meta === '#000000'
     && P2.key === 'night', P2);
  ok('P4 夜晚系统栏为不透明纯黑 + 浅色图标',
     P2.bars && P2.bars[0] === '#ff000000' && P2.bars[1] === false, P2.bars);
  await pq.reload({waitUntil:'load'});
  const P3 = await pq.evaluate(() => ({
    theme:document.documentElement.getAttribute('data-theme'),
    bg:getComputedStyle(document.documentElement).backgroundColor,
    pressed:(()=>{document.getElementById('tabSet').click(); const c=document.querySelector('#settingsBody .bx.cur'); const t=c?c.textContent.trim():''; document.getElementById('tabBill').click(); return t;})()
  }));
  ok('P5 刷新后夜晚持久化（head 内联脚本首帧前应用，无闪白）',
     P3.theme === 'dark' && P3.bg === 'rgb(0, 0, 0)' && P3.pressed === '夜间模式', P3);
  const P4 = await pq.evaluate(() => {
    window.__bars.length = 0;
    window.__toggleTheme();
    return {theme:document.documentElement.getAttribute('data-theme'),
            meta:document.querySelector('meta[name="theme-color"]').getAttribute('content'),
            key:localStorage.getItem('amhub_v100_theme'),
            bars:window.__bars.slice(-1)[0]};
  });
  ok('P6 再点切回白天，系统栏同步回到不透明纸白',
     P4.theme === null && P4.meta === '#ffffff' && P4.key === 'day'
     && P4.bars && P4.bars[0] === '#ffffffff' && P4.bars[1] === true, P4);
  // 360px 窄屏：设置页前五卡（含 v1.1.0 屏幕方向卡）按键等宽、无横向溢出
  const P5 = await pq.evaluate(() => {
    document.getElementById('tabSet').click();
    const app = document.querySelector('.app').getBoundingClientRect();
    const grids = [...document.querySelectorAll('#settingsBody .set-btns')].slice(0, 5);
    const groups = grids.map(g => [...g.querySelectorAll('.bx')].map(b => +b.getBoundingClientRect().width.toFixed(1)));
    const rs = grids.flatMap(g => [...g.querySelectorAll('.bx')]).map(b => {
      const r = b.getBoundingClientRect();
      return {right:+r.right.toFixed(1), w:+r.width.toFixed(1)};
    });
    const body = document.getElementById('settingsBody');
    const out = {appRight:+app.right.toFixed(1), count:rs.length, groups,
      maxRight:Math.max(...rs.map(b => b.right)),
      equalInGrid:groups.every(ws => ws.length > 0 && ws.every(w => Math.abs(w - ws[0]) < 0.6)),
      hasOri:!!document.querySelector('#settingsBody [data-set="ori-portrait"]'),
      overflow:body.scrollWidth > body.clientWidth + 1};
    document.getElementById('tabBill').click();
    return out;
  });
  ok('P7 360px 窄屏设置页前五卡十三键卡内等宽、含屏幕方向三键、无横向溢出',
     P5.count === 13 && P5.maxRight <= P5.appRight + 0.5 && P5.equalInGrid && P5.hasOri && !P5.overflow, P5);
  // 固定备份区闭环：备份 → 清零 → 恢复，且全程不调 SAF 导出桥
  const Q1 = await pq.evaluate(() => {
    window.__export = null;
    DB.tx.push({id:'q1',type:'expense',date:'2026-11-10',time:'10:00',amount:12.5,from:'微信'});
    persistDB(); renderAll();
    const before = DB.tx.length;
    window.__backup();
    const bak = JSON.parse(localStorage.getItem('amhub_v100_autobackup') || 'null');
    applyDB({version:'1.2.8',accounts:[],categories:{},tags:{},tx:[],settings:{},meta:{},
             accountTypes:[{id:'asset',name:'资产账户',mode:'asset'},{id:'credit',name:'信贷账户',mode:'credit'}]});
    const cleared = DB.tx.length;
    window.__restore();
    document.querySelector('[data-restore="local"]').click();
    return {before, cleared, after:DB.tx.length, name:bak && bak.name,
            hasJson:!!(bak && bak.json), exportCalled:!!window.__export,
            closed:!document.getElementById('restoreSheet').classList.contains('on'),
            toast:document.getElementById('toast').textContent};
  });
  ok('Q1 点「备份」静默写固定备份区，不调用会弹 SAF 的 exportBackup 桥',
     Q1.hasJson && /^资产管理中枢_备份_/.test(Q1.name) && !Q1.exportCalled, Q1);
  ok('Q2 「恢复 → 本地备份」从固定备份区读回，数据闭环（无需选文件）',
     Q1.before === 1 && Q1.cleared === 0 && Q1.after === 1 && Q1.closed
     && /已从本地备份恢复/.test(Q1.toast), Q1);
  const Q2 = await pq.evaluate(() => {
    localStorage.removeItem('amhub_v100_autobackup');
    let clicks = 0;
    const f = document.getElementById('importFile');
    const rec = () => clicks++;
    f.addEventListener('click', rec);
    window.__restore();
    document.querySelector('[data-restore="local"]').click();
    f.removeEventListener('click', rec);
    return {clicks, closed:!document.getElementById('restoreSheet').classList.contains('on')};
  });
  ok('Q3 无自动备份时回退文件选择器（兼容旧版 JSON 文件）',
     Q2.clicks === 1 && Q2.closed, Q2);
  ok('Q4 明暗 / 固定备份全程无运行时错误', qErrors.length === 0, qErrors);

  /* ===== R) v1.1.7 起（v1.1.9 沿用）紧凑选项弹层：替代系统绘制的全屏 select 单选框 ===== */
  const qErrBase = qErrors.length;
  const R1 = await pq.evaluate(() => {
    const sels = [...document.querySelectorAll('select')];
    return {
      count:sels.length,
      hits:document.querySelectorAll('.sel-hit').length,
      pe:sels.map(s => getComputedStyle(s).pointerEvents),
      labels:sels.filter(s => s.parentElement.tagName === 'LABEL').length,
      bound:[...document.querySelectorAll('.sel-hit')].map(h => h.dataset.sel).sort().join(',')
    };
  });
  ok('R1 5 个原生 select 各有命中层、均禁用直接点击、且不再被 label 包裹',
     R1.count === 5 && R1.hits === 5 && R1.pe.every(x => x === 'none') && R1.labels === 0
     && R1.bound === 'aKind,fCategory,fFrom,fTag,fTo', R1);

  const R2 = await pq.evaluate(() => {
    DB.accounts = [
      {id:'r1', name:'微信', kind:'asset', balance:0},
      {id:'r2', name:'建设银行', kind:'asset', balance:0},
      {id:'r3', name:'农业银行信用卡', kind:'credit', balance:0}
    ];
    persistDB(); renderAll();
    document.getElementById('btnAdd').click();
    document.querySelector('.sel-hit[data-sel="fFrom"]').click();
    const sh = document.getElementById('pickerSheet');
    const rows = [...document.querySelectorAll('.picker-row')];
    const r0 = rows[0] && rows[0].getBoundingClientRect();
    const sr = sh.getBoundingClientRect();
    return {
      on:sh.classList.contains('on'),
      mask:document.getElementById('pickerMask').classList.contains('on'),
      title:document.getElementById('pickerTitle').textContent,
      rows:rows.length, texts:rows.map(x => x.textContent),
      rowH:r0 ? +r0.height.toFixed(1) : 0,
      sheetH:+sr.height.toFixed(1), vh:window.innerHeight,
      listMax:getComputedStyle(document.getElementById('pickerList')).maxHeight,
      cur:document.querySelectorAll('.picker-row.cur').length,
      zSheet:getComputedStyle(sh).zIndex,
      zMask:getComputedStyle(document.getElementById('pickerMask')).zIndex
    };
  });
  ok('R2 点「支出账户」弹出网页紧凑弹层（标题 / 选项 / 当前值高亮）',
     R2.on && R2.mask && R2.title === '支出账户' && R2.rows === 4 && R2.cur === 1, R2);
  ok('R3 紧凑选项弹层：行高 44px、列表 ≤46vh、整体 < 半屏，层级 60/61',
     R2.rowH === 44 && R2.sheetH < R2.vh * 0.5 && R2.listMax !== 'none'
     && +R2.zSheet > 41 && +R2.zMask >= 60, R2);

  const R4 = await pq.evaluate(() => {
    let changes = 0;
    const sel = document.getElementById('fFrom');
    const rec = () => changes++;
    sel.addEventListener('change', rec);
    [...document.querySelectorAll('.picker-row')].find(x => x.textContent === '农业银行信用卡').click();
    sel.removeEventListener('change', rec);
    return {value:sel.value, changes,
            closed:!document.getElementById('pickerSheet').classList.contains('on')};
  });
  ok('R4 选中后写回 select.value 并派发 change（原有业务逻辑零改动）',
     R4.value === '农业银行信用卡' && R4.changes === 1 && R4.closed, R4);

  const R5 = await pq.evaluate(() => {
    const out = {}, hit = document.querySelector('.sel-hit[data-sel="fFrom"]');
    const sh = document.getElementById('pickerSheet');
    hit.click(); out.escBefore = sh.classList.contains('on');
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    out.escAfter = !sh.classList.contains('on');
    hit.click(); document.getElementById('pickerMask').click();
    out.mask = !sh.classList.contains('on');
    hit.click(); document.getElementById('pickerClose').click();
    out.close = !sh.classList.contains('on');
    return out;
  });
  ok('R5 Escape / 遮罩 / × 三种方式都能关闭选择器',
     R5.escBefore && R5.escAfter && R5.mask && R5.close, R5);

  const R6 = await pq.evaluate(() => {
    document.querySelector('.sel-hit[data-sel="aKind"]').click();
    const rows = [...document.querySelectorAll('.picker-row')];
    rows.find(x => x.dataset.v === 'credit').click();
    return {kind:document.getElementById('aKind').value,
            limitShown:!document.getElementById('aLimitItem').hidden,
            texts:rows.map(x => x.textContent)};
  });
  ok('R6 账户类型选「信贷账户」触发 syncAcctLimit（change 派发链路有效）',
     R6.kind === 'credit' && R6.limitShown === true, R6);

  const R7 = await pq.evaluate(() => {
    setAddType('expense');
    const to = document.getElementById('fTo'), before = to.disabled;
    document.querySelector('.sel-hit[data-sel="fTo"]').click();
    return {before, opened:document.getElementById('pickerSheet').classList.contains('on')};
  });
  ok('R7 类型联动禁用的「收入账户」点击不弹选择器', R7.before === true && R7.opened === false, R7);

  const R8 = await pq.evaluate(() => {
    /* v1.4.5 默认即深色：无需先点按钮切黑夜；量完保持深色供 S/T 段使用 */
    document.querySelector('.sel-hit[data-sel="fFrom"]').click();
    const sh = document.getElementById('pickerSheet');
    const st = getComputedStyle(document.querySelector('.picker-row'));
    const out = {theme:document.documentElement.getAttribute('data-theme'),
                 rowColor:st.color, sheetBg:getComputedStyle(sh).backgroundColor,
                 border:st.borderBottomColor};
    document.getElementById('pickerMask').click();
    return out;
  });
  ok('R8 v1.0.7 白天选择器由明色令牌接管：纸白面色 + 边透明 + ink 字',
     R8.theme === null && R8.rowColor === 'rgb(26, 34, 49)'
     && R8.sheetBg === 'rgb(255, 255, 255)' && R8.border === 'rgba(0, 0, 0, 0)', R8);
  ok('R9 紧凑弹层全程无运行时错误', qErrors.length === qErrBase, qErrors.slice(qErrBase));

  /* ===== S) v1.1.8 白天黑边纯白底 / 夜晚白边纯黑底（v1.1.9 沿用） ===== */
  const sErrBase = qErrors.length;
  await pq.evaluate(() => {
    document.querySelectorAll('.sheet.on').forEach(x => x.classList.remove('on'));
    document.querySelectorAll('.sheet-mask.on, .picker-mask.on').forEach(x => x.classList.remove('on'));
    /* v1.4.5 默认深色：先显式切到白天，使本段「白天→夜晚」顺序与断言语义一致 */
    if(document.documentElement.getAttribute('data-theme') === 'dark') window.__toggleTheme();
    if(!document.querySelector('.day.sel')){
      const b = document.querySelector('.day[data-day]');
      if(b) b.click();
    }
    if(!document.querySelector('.tab.active')) document.getElementById('tabBill').click();
  });
  const sProbe = () => pq.evaluate(async () => {
    /* v1.1.3：明暗键在设置整页 —— 「黑夜模式」键在白天是未选中（面色白）、夜晚是选中（主色淡底），
       正好与原顶栏 btnTheme 的未按下 / 按下两态一一对应；取完立即回账单页并等 dock 过渡落定。 */
    const probeEarly = sel => {
      const el = document.querySelector(sel);
      if(!el) return null;
      const st = getComputedStyle(el);
      return {bg:st.backgroundColor, color:st.color, border:st.borderTopColor,
              style:st.borderTopStyle, weight:st.fontWeight, shadow:st.boxShadow, fs:st.fontSize};
    };
    document.getElementById('tabSet').click();
    const themeBtn = probeEarly('#settingsBody [data-set="night"]');
    const curKey = document.querySelector('#settingsBody .bx.cur');
    const pressed = curKey ? curKey.textContent.trim() : '';
    document.getElementById('tabBill').click();
    await new Promise(r => setTimeout(r, 280));
    const probe = sel => {
      const el = document.querySelector(sel);
      if(!el) return null;
      const st = getComputedStyle(el);
      return {bg:st.backgroundColor, color:st.color, border:st.borderTopColor,
              style:st.borderTopStyle, weight:st.fontWeight, shadow:st.boxShadow,
              fs:st.fontSize};
    };
    const root = getComputedStyle(document.documentElement);
    const dockEl = document.getElementById('inkDock');
    const pillEl = document.querySelector('#inkDock .ink-dock-pill');
    return {
      dockSel:dockEl ? dockEl.dataset.sel : '',
      pillDisp:pillEl ? getComputedStyle(pillEl).display : '',
      pillBg:pillEl ? getComputedStyle(pillEl).backgroundColor : '',
      theme:document.documentElement.getAttribute('data-theme'),
      ink:root.getPropertyValue('--ink').trim(), paper:root.getPropertyValue('--paper').trim(),
      themeBtn:themeBtn, daySel:probe('.day.sel'), tabActive:probe('.tab.active'),
      tabIdle:probe('.tab:not(.active)'),
      /* 跨月稳健：fixture 固定 11 月，系统「今天」滚动到别的月份时日历里没有 .day.today。
         造一个临时 .day.today（不带 sel）量真实计算色，测的还是同一条 CSS 规则，与当前日期无关。 */
      today:(() => {
        const hit = document.querySelector('.day.today:not(.sel)');
        if(hit) return probe('.day.today:not(.sel)');
        const box = document.getElementById('days');
        if(!box) return null;
        const tmp = document.createElement('div');
        tmp.className = 'day today';
        tmp.dataset.day = '1';
        box.appendChild(tmp);
        const out = {color:getComputedStyle(tmp).color};
        tmp.remove();
        return out;
      })(),
      meta:document.querySelector('meta[name="theme-color"]').getAttribute('content'),
      bars:window.__bars.slice(-1)[0],
      pressed:pressed
    };
  });
  const trio = x => [x.themeBtn, x.daySel, x.tabActive];
  await wait(320);   /* 等 .bottombar 背景过渡落定，避免量到中间色 */
  const S1 = await sProbe();
  ok('S1 v1.1.0 白天：选中日主色实心白字；竖屏 dock 选中由白色滑块表达（图标不变色）；明暗键未选白底',
     S1.theme === null
     && S1.daySel.bg === 'rgb(63, 73, 173)' && S1.daySel.color === 'rgb(255, 255, 255)'
     && S1.daySel.weight === '700'
     && S1.dockSel === 'bill' && S1.pillDisp === 'block' && S1.pillBg === 'rgb(255, 255, 255)'
     && S1.tabActive.bg === 'rgba(0, 0, 0, 0)' && S1.tabActive.color === 'rgb(0, 0, 0)'
     && S1.tabActive.color === S1.tabIdle.color
     && S1.tabActive.weight === '700' && S1.tabIdle.weight === '600'
     && S1.themeBtn.bg === 'rgb(255, 255, 255)' && S1.today.color === 'rgb(63, 73, 173)', S1);
  await pq.evaluate(() => window.__toggleTheme());
  await wait(320);
  const S2 = await sProbe();
  ok('S2 v1.1.0 夜晚：选中日与明暗键暗主色实心白字；dock 选中滑块转黑、图标保持白',
     S2.theme === 'dark'
     && S2.daySel.bg === 'rgb(91, 104, 214)' && S2.daySel.color === 'rgb(255, 255, 255)'
     && S2.daySel.weight === '700'
     && S2.dockSel === 'bill' && S2.pillDisp === 'block' && S2.pillBg === 'rgb(0, 0, 0)'
     && S2.tabActive.bg === 'rgba(0, 0, 0, 0)' && S2.tabActive.color === 'rgb(255, 255, 255)'
     && S2.tabActive.color === S2.tabIdle.color
     && S2.tabActive.weight === '700' && S2.tabIdle.weight === '600'
     && S2.themeBtn.bg === 'rgb(91, 104, 214)' && S2.themeBtn.color === 'rgb(255, 255, 255)'
     && S2.today.color === 'rgb(91, 104, 214)', S2);
  ok('S3 主题令牌归一：白天 #1a2231/#ffffff，夜晚 #ededed/#000000',
     S1.ink === '#1a2231' && S1.paper === '#ffffff'
     && S2.ink === '#ededed' && S2.paper === '#000000',
     {light:[S1.ink, S1.paper], dark:[S2.ink, S2.paper]});
  ok('S4 日历选中日加粗；dock 图标恒定色 + 图标不变形，选中只由滑块位移表达（无 !important 实心底）',
     S2.daySel.weight === '700' && S2.tabActive.weight === '700' && S2.tabIdle.weight === '600'
     && S2.tabActive.fs === S2.tabIdle.fs
     && S2.tabActive.color === S2.tabIdle.color && S1.tabActive.color === S1.tabIdle.color
     && S2.tabActive.shadow === 'none' && S2.tabActive.bg === S2.tabIdle.bg
     && S1.dockSel === 'bill' && S2.dockSel === 'bill'
     && S1.themeBtn.weight === '600' && S2.themeBtn.weight === '700',
     {day:S2.daySel.weight, tab:S2.tabActive.weight, idle:S2.tabIdle.weight,
      fs:[S2.tabActive.fs,S2.tabIdle.fs], color:[S2.tabActive.color,S2.tabIdle.color],
      bg:[S2.tabActive.bg,S2.tabIdle.bg], shadow:S2.tabActive.shadow,
      btnLight:S1.themeBtn.weight, btnDark:S2.themeBtn.weight});
  const S5 = await pq.evaluate(() => {
    let light = null, dark = null;
    for(const r of document.styleSheets[0].cssRules){
      if(r.selectorText === '.day.today:not(.sel)') light = r.cssText;
      if(r.selectorText === 'html[data-theme="dark"] .day.today:not(.sel)') dark = r.cssText;
    }
    return {light, dark};
  });
  ok('S5 「今天」＝1.5px 主色内描边 + 主色字 + 加粗（昼夜同一套令牌，无虚线/暗色覆盖）',
     /box-shadow:\s*inset 0 0 0 1\.5px var\(--accent\)/.test(S5.light || '')
     && /color:\s*var\(--accent\)/.test(S5.light || '')
     && /font-weight:\s*700/.test(S5.light || '') && S5.dark === null, S5);
  const S6 = await pq.evaluate(() => {
    /* v1.1.3：顶栏下线后按压态规则分布到日历 / 流水卡 / dock / 弹层各处，
       不再按旧类名（.mini / .tab / .date-label）取样，而是遍历全部 :active 规则：
       背景只允许 var(--token)，或中性 rgba 蒙层（弹层里的黑白半透明按压）。 */
    const rules = [...document.styleSheets[0].cssRules].map(r => r.cssText || '')
      .filter(t => /:active\s*\{/.test(t) && /background:\s*[^;]+/.test(t));
    const token = t => /background:\s*var\(--/.test(t);
    /* background:none＝不铺底色（月标题按压只降透明度），不算写死灰底 */
    const alpha = t => /background:\s*rgba\(\s*(0,\s*0,\s*0|255,\s*255,\s*255)/.test(t)
                     || /background:\s*none/.test(t);
    const bad = rules.filter(t => !token(t) && !alpha(t));
    return {count:rules.length,
            tokenBg:rules.every(token),
            noPaper:rules.every(t => !/background:\s*var\(--paper\)/.test(t)),
            bad:bad, all:rules};
  });
  ok('S6 按压态统一走令牌面色（仅 var(--token) 或中性 rgba 蒙层），无写死灰底、不复用 --paper',
     S6.count >= 8 && S6.bad.length === 0 && S6.noPaper, S6);
  ok('S7 系统栏与 meta 归一：白天 #ffffffff/true/#ffffff，夜晚 #ff000000/false/#000000',
     S1.bars && S1.bars[0] === '#ffffffff' && S1.bars[1] === true && S1.meta === '#ffffff'
     && S2.bars && S2.bars[0] === '#ff000000' && S2.bars[1] === false && S2.meta === '#000000',
     {lightBar:S1.bars, darkBar:S2.bars, lightMeta:S1.meta, darkMeta:S2.meta});
  /* v1.1.3：明暗键搬进设置整页，hover 目标改为设置页里当前选中（夜晚＝「黑夜模式」）的按键 */
  await pq.evaluate(() => {
    if(document.documentElement.getAttribute('data-theme') !== 'dark') window.__toggleTheme();
    document.getElementById('tabSet').click();
  });
  await wait(300);
  await pq.hover('#settingsBody .bx.cur');
  await wait(180);
  const S8 = await pq.evaluate(() => {
    const el = document.querySelector('#settingsBody .bx.cur');
    const st = getComputedStyle(el);
    return {text:el.textContent.trim(), bg:st.backgroundColor, color:st.color};
  });
  ok('S8 真实鼠标悬停「夜间模式」（夜晚选中态）保持主色实心，不出纸色/灰底',
     S8.text === '夜间模式' && S8.bg === 'rgb(91, 104, 214)'
     && S8.color === 'rgb(255, 255, 255)', S8);
  /* v1.0.14：分类 / 标签胶囊底色写死白色，暗色必须换深面 + 浅字，
     否则浅墨字压在白底上等于隐形（截图里只剩一排空白胶囊）。
     pq 是空库页（localStorage 已清），先补一条分类再量，避免空列表无从取证。 */
  const S8b = await pq.evaluate(() => {
    if(!document.querySelector('#settingsBody .set-group[data-type="expense"]')) return {err:'no group'};
    if(!document.querySelector('#settingsBody .set-item')){
      DB.categories.expense.push('餐饮');
      renderSettings();
    }
    const el = document.querySelector('#settingsBody .set-item');
    if(!el) return {err:'no chip'};
    const st = getComputedStyle(el), sp = getComputedStyle(el.querySelector('span'));
    return {n:document.querySelectorAll('#settingsBody .set-item').length,
            bg:st.backgroundColor, color:st.color, spanColor:sp.color,
            border:st.borderTopColor};
  });
  ok('S8b 夜间模式分类胶囊为深面 + 浅字（白底 0 残留，字色与面色不同）',
     S8b.n > 0 && S8b.bg === 'rgb(26, 26, 26)' && S8b.color === 'rgb(237, 237, 237)'
     && S8b.spanColor === 'rgb(237, 237, 237)' && S8b.border === 'rgb(58, 58, 58)', S8b);
  await pq.evaluate(() => { document.getElementById('tabBill').click(); });
  await wait(280);
  const S9 = await pq.evaluate(() => {
    document.querySelector('.sel-hit[data-sel="fFrom"]').click();
    const sh = document.getElementById('pickerSheet');
    const out = {on:sh.classList.contains('on'),
                 rows:document.querySelectorAll('.picker-row').length,
                 sheetBg:getComputedStyle(sh).backgroundColor};
    document.getElementById('pickerMask').click();
    return out;
  });
  ok('S9 v1.1.7 紧凑选项弹层零回退（仍弹出、仍为面色 --surface）',
     S9.on && S9.rows > 0 && S9.sheetBg === 'rgb(28, 28, 28)', S9);
  ok('S10 纯色主题全程无运行时错误', qErrors.length === sErrBase, qErrors.slice(sErrBase));
  /* ===== T) v1.1.0 竖屏 Inkline dock：滑块表达选中 / 昼夜配色 / 几何 ===== */
  const tErrBase = qErrors.length;
  const tProbe = () => pq.evaluate(() => {
    const bar = document.querySelector('.bottombar');
    const act = document.querySelector('.tab.active');
    const idle = document.querySelector('.tab:not(.active)');
    const pill = document.querySelector('#inkDock .ink-dock-pill');
    const bs = getComputedStyle(bar), as = getComputedStyle(act), is = getComputedStyle(idle);
    const ps = getComputedStyle(pill);
    const af = getComputedStyle(act, '::after'), bf = getComputedStyle(bar, '::before');
    const ar = act.getBoundingClientRect(), br = bar.getBoundingClientRect(), pr = pill.getBoundingClientRect();
    return {
      theme:document.documentElement.getAttribute('data-theme'),
      barShadow:bs.boxShadow, barBorderTop:bs.borderTopWidth, barBg:bs.backgroundColor,
      barRadius:bs.borderTopLeftRadius, dockSel:bar.dataset.sel,
      actShadow:as.boxShadow, actBorderBottom:as.borderBottomWidth, actBg:as.backgroundColor, actColor:as.color,
      idleShadow:is.boxShadow, idleBorderBottom:is.borderBottomWidth, idleBg:is.backgroundColor, idleColor:is.color,
      after:{content:af.content}, before:{content:bf.content},
      pillDisp:ps.display, pillBg:ps.backgroundColor, pillShadow:ps.boxShadow,
      pillH:+pr.height.toFixed(1), pillW:+pr.width.toFixed(1),
      pillDX:+(pr.left - br.left).toFixed(1),
      vh:innerHeight,
      btnBottom:+ar.bottom.toFixed(1), barTop:+br.top.toFixed(1),
      barBottom:+br.bottom.toFixed(1), dockHeight:+br.height.toFixed(1)
    };
  });
  /* 当前为夜晚主题 */
  const T1 = await tProbe();
  ok('T1 v1.1.0 夜晚：dock 深灰底 #2E2E2E + 黑色滑块（48×34），图标白、按钮自身透明',
     T1.theme === 'dark' && T1.barBg === 'rgb(46, 46, 46)' && T1.barRadius === '999px'
     && T1.pillDisp === 'block' && T1.pillBg === 'rgb(0, 0, 0)' && T1.pillShadow !== 'none'
     && Math.abs(T1.pillW - 48) < 0.6 && Math.abs(T1.pillH - 34) < 0.6
     && T1.dockSel === 'bill' && T1.actBg === 'rgba(0, 0, 0, 0)' && T1.idleBg === 'rgba(0, 0, 0, 0)'
     && T1.actColor === 'rgb(255, 255, 255)' && T1.idleColor === 'rgb(255, 255, 255)', T1);
  ok('T2 v1.1.0 四键无描边（0px），条本身无框', 
     T1.actBorderBottom === '0px' && T1.idleBorderBottom === '0px' && T1.barBorderTop === '0px',
     {active:T1.actBorderBottom, idle:T1.idleBorderBottom, bar:T1.barBorderTop});
  ok('T3 选中态无 ::after 短指示条（Inkline 改为滑块）',
     T1.after.content === 'none', T1.after);
  ok('T4 无旧指示条 / 无顶边缓冲带，选中态只由滑块位置区分（按钮背景不变）',
     T1.after.content === 'none' && T1.before.content === 'none' && T1.actBg === T1.idleBg
     && T1.pillDisp === 'block', {after:T1.after.content, before:T1.before.content, act:T1.actBg, idle:T1.idleBg});
  ok('T5 v1.1.0 dock 为悬浮实色胶囊（有底色 / 圆角 / 投影，不再干放顶栏）',
     T1.barBorderTop === '0px' && T1.barBg === 'rgb(46, 46, 46)' && T1.barShadow !== 'none'
     && T1.barRadius === '999px', T1);
  ok('T6 胶囊无 ::before 顶边缓冲带', T1.before.content === 'none', T1.before);
  await pq.evaluate(() => window.__toggleTheme());   // 切回白天
  await wait(320);
  const T7 = await tProbe();
  ok('T7 v1.1.0 白天：dock #DFE3EB 底 + 白色滑块，图标黑、按钮自身透明',
     T7.theme === null && T7.barBg === 'rgb(223, 227, 235)' && T7.pillBg === 'rgb(255, 255, 255)'
     && T7.actBg === 'rgba(0, 0, 0, 0)' && T7.idleBg === 'rgba(0, 0, 0, 0)'
     && T7.actColor === 'rgb(0, 0, 0)' && T7.idleColor === 'rgb(0, 0, 0)'
     && T7.barShadow !== 'none' && T7.after.content === 'none' && T7.before.content === 'none', T7);
  ok('T8 v1.1.0 dock 高 48、滑块高 34，昼夜一致；离底 8px',
     T7.dockHeight === T1.dockHeight && T7.dockHeight === 48
     && T7.pillH === T1.pillH && T7.pillH === 34
     && Math.abs(T7.vh - T7.barBottom - 8) < 0.6,
     {h:T7.dockHeight, pillH:T7.pillH, gap:T7.vh - T7.barBottom});
  ok('T9 v1.1.0 dock 校验全程无运行时错误', qErrors.length === tErrBase, qErrors.slice(tErrBase));
  /* ===== U) v1.2.0 剩余三处反色高亮归一（真实 DOM 计算样式 + CSSOM 规则） ===== */
  const uErrBase = qErrors.length;
  const uAll = async () => {
    const reset = () => pq.evaluate(() => {
      document.querySelectorAll('.sheet.on').forEach(x => x.classList.remove('on'));
      document.querySelectorAll('.sheet-mask.on, .picker-mask.on').forEach(x => x.classList.remove('on'));
      window.__openSet();     // 顺带把 clearArmed 归零
      document.querySelectorAll('.sheet.on').forEach(x => x.classList.remove('on'));
      document.querySelectorAll('.sheet-mask.on, .picker-mask.on').forEach(x => x.classList.remove('on'));
      DB.accounts = [
        {id:'u1', name:'微信', kind:'asset', balance:0},
        {id:'u2', name:'银行卡', kind:'asset', balance:0}
      ];
      persistDB(); renderAll();
    });
    await reset();
    const type = await pq.evaluate(async () => {
      document.getElementById('btnAdd').click();
      await new Promise(r => setTimeout(r, 320));
      const el = document.querySelector('.type-row button.active');
      const st = getComputedStyle(el);
      const idle = getComputedStyle(document.querySelector('.type-row button:not(.active)'));
      return {bg:st.backgroundColor, color:st.color, weight:st.fontWeight,
              border:st.borderTopWidth, height:st.height,
              idleBg:idle.backgroundColor, idleColor:idle.color, idleWeight:idle.fontWeight};
    });
    const picker = await pq.evaluate(async () => {
      const sel = document.getElementById('fFrom');
      if(sel && sel.options.length) sel.value = sel.options[0].value;
      document.querySelector('.sel-hit[data-sel="fFrom"]').click();
      await new Promise(r => setTimeout(r, 320));
      const cur = document.querySelector('.picker-row.cur');
      const st = getComputedStyle(cur);
      const idle = getComputedStyle(document.querySelector('.picker-row:not(.cur)'));
      return {bg:st.backgroundColor, color:st.color, weight:st.fontWeight, height:st.height,
              idleBg:idle.backgroundColor, idleColor:idle.color, idleWeight:idle.fontWeight,
              rows:document.querySelectorAll('.picker-row').length};
    });
    const sw = await pq.evaluate(async () => {
      document.getElementById('pickerMask').click();
      window.__openSet();
      const c = document.querySelector('[data-io="clear"]');
      if(c && !c.classList.contains('on')) c.click();
      await new Promise(r => setTimeout(r, 320));
      const on = document.querySelector('.set-btns .bx.on');
      const st = getComputedStyle(on);
      const idle = getComputedStyle(document.querySelector('.set-btns .bx:not(.on)'));
      return {bg:st.backgroundColor, color:st.color, weight:st.fontWeight, height:st.height,
              idleBg:idle.backgroundColor, idleColor:idle.color, idleWeight:idle.fontWeight};
    });
    const theme = await pq.evaluate(() => document.documentElement.getAttribute('data-theme'));
    return {theme, type, picker, sw};
  };
  const trioU = x => [x.type, x.picker, x.sw];
  const U1 = await uAll();                                   // T 段末尾已切回白天
  ok('U1 v1.0.7 白天：类型按钮＝主色实心白字；选项行＝主色淡底主色字；清空键＝警示淡底警示字',
     U1.theme === null
     && U1.type.bg === 'rgb(63, 73, 173)' && U1.type.color === 'rgb(255, 255, 255)' && U1.type.weight === '700'
     && U1.picker.bg === 'rgb(233, 235, 250)' && U1.picker.color === 'rgb(63, 73, 173)' && U1.picker.weight === '700'
     && U1.sw.bg === 'rgb(253, 234, 234)' && U1.sw.color === 'rgb(198, 40, 40)' && U1.sw.weight === '600', U1);
  ok('U2 白天：未选类型走面色 + 次墨，未选选项走淡墨底 + ink，设置键走面色 + ink',
     U1.type.idleBg === 'rgb(255, 255, 255)' && U1.type.idleColor === 'rgb(91, 104, 128)'
     && U1.type.idleWeight === '600'
     && U1.picker.idleBg === 'rgb(233, 235, 242)' && U1.picker.idleColor === 'rgb(26, 34, 49)'
     && U1.picker.idleWeight === '400'
     && U1.sw.idleBg === 'rgb(255, 255, 255)' && U1.sw.idleColor === 'rgb(26, 34, 49)'
     && U1.sw.idleWeight === '600', U1);
  await pq.evaluate(() => window.__toggleTheme());
  const U2 = await uAll();
  ok('U3 v1.0.7 夜晚：类型＝暗主色实心；选项＝主色淡底主色字；清空键＝警示淡底警示字',
     U2.theme === 'dark'
     && U2.type.bg === 'rgb(91, 104, 214)' && U2.type.color === 'rgb(255, 255, 255)' && U2.type.weight === '700'
     && U2.picker.bg === 'rgba(91, 104, 214, 0.16)' && U2.picker.color === 'rgb(170, 178, 239)' && U2.picker.weight === '700'
     && U2.sw.bg === 'rgba(255, 107, 107, 0.14)' && U2.sw.color === 'rgb(255, 107, 107)' && U2.sw.weight === '600', U2);
  ok('U4 夜晚：未选类型 / 未选选项走 --surface-2 + ink，设置键走纸黑 + ink',
     U2.type.idleBg === 'rgb(38, 38, 38)' && U2.type.idleColor === 'rgb(201, 201, 201)'
     && U2.picker.idleBg === 'rgb(38, 38, 38)' && U2.picker.idleColor === 'rgb(237, 237, 237)'
     && U2.sw.idleBg === 'rgb(0, 0, 0)' && U2.sw.idleColor === 'rgb(237, 237, 237)', U2);
  const U5 = await pq.evaluate(() => {
    const rules = [...document.styleSheets[0].cssRules].map(r => (r.cssText || '').replace(/\s*\{/, '{'));
    const find = s => rules.find(t => t.trim().startsWith(s + '{')) || '';
    return {
      type:find('.type-row button.active'), cur:find('.picker-row.cur'), on:find('.set-btns .bx.on'),
      press:find('.picker-row:active'), darkPress:find('html[data-theme="dark"] .picker-row:active'),
      row:find('.picker-row'),
      reverse:rules.filter(t => /background:\s*(var\(--ink\)|rgb\(0, 0, 0\))/.test(t)
        && /color:\s*(var\(--paper\)|rgb\(255, 255, 255\))/.test(t)
        && /(button\.active|\.picker-row\.cur|\.bx\.on)/.test(t))
    };
  });
  ok('U5 CSSOM 中三处选中规则不再含 --ink 底 / --paper 字',
     !/background:\s*var\(--ink\)/.test(U5.type + U5.cur + U5.on)
     && U5.reverse.length === 0, U5);
  ok('U6 选项行＝独立卡片（--surface-2 底 + --edge 发丝边 + 12px 圆角），字色 --ink，无写死灰底、不复用 --paper',
     /background:\s*var\(--surface-2\)/.test(U5.row) && /color:\s*var\(--ink\)/.test(U5.row)
     && /border:\s*1px solid var\(--edge\)/.test(U5.row) && /border-radius:\s*12px/.test(U5.row)
     && U5.darkPress === '' && !/#e8e8e8|#2b2b2b|var\(--paper\)/.test(U5.row + U5.press + U5.darkPress), U5);
  /* v1.1.2：矮屏紧凑阈值 700→800px，本段视口 360×780 命中紧凑，类型按钮 30px（选项行 44 / 清空键 34 不变）。 */
  ok('U7 三处控件几何：类型 28px / 选项行 44px / 设置键 28px，类型键 1px 边',
     U1.type.height === '28px' && U1.picker.height === '44px' && U1.sw.height === '28px'
     && U1.type.border === '1px' && U1.picker.rows > 0,
     {type:U1.type.height, picker:U1.picker.height, sw:U1.sw.height, border:U1.type.border});
  const U8 = await pq.evaluate(() => {
    document.querySelectorAll('.sheet.on').forEach(x => x.classList.remove('on'));
    document.querySelectorAll('.sheet-mask.on, .picker-mask.on').forEach(x => x.classList.remove('on'));
    document.getElementById('btnAdd').click();
    const btns = [...document.querySelectorAll('.type-row button')];
    btns[1].click();
    const switched = btns[1].classList.contains('active') && !btns[0].classList.contains('active');
    document.getElementById('sheetClose').click();
    return {switched};
  });
  ok('U8 类型按钮切换功能不受配色改动影响', U8.switched, U8);
  ok('U9 v1.2.0 三处归一全程无运行时错误', qErrors.length === uErrBase, qErrors.slice(uErrBase));

  /* ===== V) v1.2.1 平板 / 大屏等比适配（多视口真实 DOM + 昼夜 + 手机零回归） ===== */
  const vpErrors = [];
  const padCases = [
    {tag:'手机360',   w:360,  h:780,  pad:false},
    {tag:'手机470',   w:470,  h:1000, pad:false},
    {tag:'平板竖768', w:768,  h:1024, pad:true},
    {tag:'平板横1024',w:1024, h:768,  pad:true},
    {tag:'平板横1280',w:1280, h:800,  pad:true}
  ];
  const vMeas = [];
  for (const c of padCases) {
    for (const theme of ['light','dark']) {
      const vp = await browser.newPage();
      vp.on('pageerror', e => vpErrors.push(c.tag + '/' + theme + ': ' + e.message));
      await vp.setViewport({width:c.w, height:c.h, deviceScaleFactor:1});
      await vp.evaluateOnNewDocument(NATIVE_STUB);
      await vp.evaluateOnNewDocument(SET_HELPERS);
      await vp.goto(HTML, {waitUntil:'load'});
      // file:// 的 localStorage 在同一 browser 内跨 page 共享：v1.4.5 无记忆默认深色，
      // 故 light 也必须显式写定，不能只 clear（clear 会落到深色默认）
      await vp.evaluate(t => {
        try { localStorage.clear(); } catch(e){}
        localStorage.setItem('amhub_v100_theme', t);
      }, theme);
      await vp.reload({waitUntil:'load'});
      await vp.evaluate(j => { applyDB(j); document.getElementById('tabBill').click(); }, FIXTURE);
      await wait(240);
      const m = await vp.evaluate(() => {
        const R = s => { const e = document.querySelector(s); const r = e.getBoundingClientRect();
          return {w:+r.width.toFixed(1), h:+r.height.toFixed(1), left:+r.left.toFixed(1), top:+r.top.toFixed(2)}; };
        const hOf = s => { const e = document.querySelector(s);
          return e ? (parseFloat(getComputedStyle(e).height) || 0) : 0; };
        const fs = parseFloat(getComputedStyle(document.body).fontSize);
        const barCS = getComputedStyle(document.querySelector('.bottombar'));
        return {
          vw: document.documentElement.clientWidth,
          vh: document.documentElement.clientHeight,
          scrollW: document.documentElement.scrollWidth,
          fs, app:R('.app'), panel:R('.panel'), dock:R('.bottombar'), day:R('.day'), bx:R('.bx'),
          fbtn: R('.filter-bar .fbtn'),
          // '.fitem input' 的首个匹配是 1×1px 的隐藏日期 input（hidden-picker2），
          // 必须取可见 select / 可见金额框来与命中层比较
          selH: hOf('.fitem select'), inpVisH: hOf('.fitem input.keypad-field'),
          hitH: hOf('.sel-hit'),
          flowMin: parseFloat(getComputedStyle(document.querySelector('.flow')).minHeight) || 0,
          bg: getComputedStyle(document.body).backgroundColor,
          barBorder: barCS.borderTopWidth,
          barBorderRight: barCS.borderRightWidth,
          barFlexDir: barCS.flexDirection
        };
      });
      vMeas.push(Object.assign({tag:c.tag, theme, pad:c.pad}, m));
      await vp.close();
    }
  }
  const vm = (tag, theme) => vMeas.find(x => x.tag === tag && x.theme === theme);
  const v360 = vm('手机360','light'), v470 = vm('手机470','light');
  const v768 = vm('平板竖768','light'), v1024 = vm('平板横1024','light'), v1280 = vm('平板横1280','light');
  const padM = vMeas.filter(x => x.pad);

  /* v1.1.3：body 左右内边距 16px，dock 与内容列同宽（min(calc(100% - 32px), --col-w)）。 */
  ok('V1 360px 手机档：内容列 336（360 − 2×12 --ink-page-x）/ 竖屏 dock 294（72×4+6）/ 日历格 32 / 记账三键 28 / 字号 12',
     v360.app.w === 336 && Math.abs(v360.dock.w - 294) < 1 && v360.dock.h === 48 && v360.day.h === 32 && v360.fbtn.h === 28
     && Math.abs(v360.fs - 12) < 0.15,
     {app:v360.app.w, dock:v360.dock.w, h:v360.dock.h, day:v360.day.h, fbtn:v360.fbtn.h, fs:v360.fs});
  ok('V2 470px 手机档零回归：内容列 446（470 − 2×12）/ 字号 14 / 日历格 32 / 竖屏 dock 294×48',
     v470.app.w === 446 && Math.abs(v470.fs - 14) < 0.1 && v470.day.h === 32
     && Math.abs(v470.dock.w - 294) < 1 && v470.dock.h === 48,
     {app:v470.app.w, fs:v470.fs, day:v470.day.h, dock:v470.dock.w, h:v470.dock.h});
  ok('V3 三档平板视口内容占屏比均 >=60%（改前实测 56% / 42% / 33.6%）',
     padM.every(x => x.app.w / x.vw >= 0.60),
     [v768,v1024,v1280].map(x => x.tag + ':' + (x.app.w/x.vw*100).toFixed(1) + '%'));
  /* v1.1.3：平板竖屏仍宽屏内容列（clamp 940 居中）；平板横屏改左侧 Rail 84 宽 + 内容贴右（左让 96 / 右 14）。 */
  const pV = padM.filter(x => x.tag === '平板竖768'), pH = padM.filter(x => x.tag !== '平板竖768');
  ok('V4 平板竖屏内容列 = clamp(560, vw−200, 940) 居中；横屏内容 = vw−110（左 96 rail / 右 14）',
     pV.every(x => Math.abs(x.app.w - Math.max(560, Math.min(x.vw - 200, 940))) < 1
       && Math.abs(x.app.left - (x.vw - x.app.left - x.app.w)) < 2)
     && pH.every(x => Math.abs(x.app.w - (x.vw - 96 - 14)) < 1 && Math.abs(x.app.left - 96) < 1),
     padM.map(x => x.tag + ':w' + x.app.w + '/L' + x.app.left.toFixed(1)
       + '/R' + (x.vw - x.app.left - x.app.w).toFixed(1)));
  ok('V5 平板竖屏顶栏四键横排（h28）；横屏改左侧纵向 Rail（left 8 / w84 / h280 / column）',
     pV.every(x => x.barFlexDir === 'row' && x.dock.h === 28
                && x.barBorderRight === '0px' && x.barBorder === '0px'
                && x.dock.left + x.dock.w <= x.vw)
     && pH.every(x => x.barFlexDir === 'column' && Math.abs(x.dock.w - 84) < 1
                   && Math.abs(x.dock.h - 280) < 1 && Math.abs(x.dock.left - 8) < 1
                   && x.barBorderRight === '0px' && x.barBorder === '0px'
                   && x.dock.left + x.dock.w <= x.vw),
     padM.map(x => x.tag + ':l' + x.dock.left + '/w' + x.dock.w + '/h' + x.dock.h
                + '/vh' + x.vh + '/' + x.barFlexDir + '/bR' + x.barBorderRight + '/bT' + x.barBorder));
  ok('V6 平板无横向溢出（scrollWidth <= clientWidth）',
     padM.every(x => x.scrollW <= x.vw), padM.map(x => x.tag + ':' + x.scrollW + '/' + x.vw));
  ok('V7 宽屏字号 clamp(14px,1.5vw,17px)：768=14 / 1024=15.36 / 1280=17',
     v768.fs === 14 && Math.abs(v1024.fs - 15.36) < 0.02 && v1280.fs === 17,
     {v768:v768.fs, v1024:v1024.fs, v1280:v1280.fs});
  ok('V8 宽屏控件几何固定：日历格 40px / 记账三键 28px，不随字号等比放大',
     padM.every(x => x.day.h === 40 && x.fbtn.h === 28),
     padM.map(x => x.tag + ':day' + x.day.h + '/fbtn' + x.fbtn.h));
  ok('V9 选项命中层 / 可见 select / 金额输入框三者同步放大（点击不错位）',
     padM.every(x => x.selH > 0 && Math.abs(x.hitH - x.selH) < 1
                  && x.inpVisH > 0 && Math.abs(x.hitH - x.inpVisH) < 1),
     padM.map(x => x.tag + ':hit' + x.hitH + '/sel' + x.selH + '/inp' + x.inpVisH));
  ok('V10 流水区不再按视口算最小高（v1.2.8：面板 flex:1 撑满，min-height 归 0）',
     padM.every(x => x.flowMin === 0), padM.map(x => x.tag + ':' + x.flowMin));
  ok('V11 昼夜背景纯色正确；页签条无边框（不是侧栏）',
     padM.filter(x=>x.theme==='light').every(x => x.bg === 'rgb(255, 255, 255)')
     && padM.filter(x=>x.theme==='dark').every(x => x.bg === 'rgb(0, 0, 0)')
     && padM.every(x => x.barBorderRight === '0px' && x.barBorder === '0px'),
     padM.map(x => x.tag + '/' + x.theme + ':' + x.bg + '/bR' + x.barBorderRight));
  ok('V13 面板顶：平板竖屏 60px（body 14 + 顶栏 46）/ 横屏 50.6px（body 顶 0 + 顶栏 14 + 品牌行）/ 手机 39px',
     Math.abs(v768.panel.top - 60) < 0.01 && Math.abs(v1024.panel.top - 50.6) < 0.01
     && Math.abs(v360.panel.top - 39) < 0.01,
     {竖768:v768.panel.top, 手机360:v360.panel.top, 横1024:v1024.panel.top});
  ok('V12 平板全流程零运行时错误', vpErrors.length === 0, vpErrors);

  /* ===== W) v1.2.2 手机端上移 + v1.2.4 平板侧边 dock（真实 DOM） ===== */
  // 真机截图反推：OPPO 手机 1080×2374 @3x → 360×791；资产页内容几乎正好一屏，
  // v1.2.1 未滚动时 panel 底 ≈704 CSS，「总资产」行落进 dock 白色缓冲带被切开
  const wp = await browser.newPage();
  wp.on('pageerror', e => vpErrors.push('W: ' + e.message));
  await wp.setViewport({width:360, height:791, deviceScaleFactor:3});
  await wp.evaluateOnNewDocument(NATIVE_STUB);
  await wp.evaluateOnNewDocument(SET_HELPERS);
  await wp.goto(HTML, {waitUntil:'load'});
  await wp.evaluate(j => { try{localStorage.clear();}catch(e){} applyDB(j); }, FIXTURE);
  await wait(260);
  await wp.evaluate(() => { document.getElementById('tabAsset').click(); window.scrollTo(0,0); });
  await wait(260);
  const wM = await wp.evaluate(() => {
    const R = s => { const r = document.querySelector(s).getBoundingClientRect();
      return {top:+r.top.toFixed(1), bottom:+r.bottom.toFixed(1), w:+r.width.toFixed(1), left:+r.left.toFixed(1)}; };
    const dock = document.querySelector('.bottombar');
    const cs = getComputedStyle(document.body);
    return { padTop:cs.paddingTop, padBottom:cs.paddingBottom,
             appPT:getComputedStyle(document.querySelector('.app')).paddingTop,
             /* v1.1.3：顶栏下线后，首屏顶边锚点改为面板 .panel */
             panelTop:+document.querySelector('.panel').getBoundingClientRect().top.toFixed(2),
             panel:R('.panel'), dock:R('.bottombar'),
             vw:document.documentElement.clientWidth,
             borderTop:getComputedStyle(dock).borderTopWidth,
             beforeLeft:getComputedStyle(dock,'::before').left,
             beforeRight:getComputedStyle(dock,'::before').right,
             beforeDisplay:getComputedStyle(dock,'::before').display,
             beforeContent:getComputedStyle(dock,'::before').content };
  });
  ok('W1 v1.1.1 body 顶 0 / 底 0 / .app 顶 0（状态栏 --sat 移到 .topbar 顶内距）',
     wM.padTop === '0px' && wM.padBottom === '0px' && wM.appPT === '0px',
     {t:wM.padTop, b:wM.padBottom, a:wM.appPT});
  ok('W7 v1.1.1 面板顶 = 39px（body 顶 0 + .app 0 + 顶栏 39）',
     Math.abs(wM.panelTop - 39) < 0.01, wM.panelTop);
  ok('W2 v1.1.0 竖屏 dock 固定悬浮在视口底部，面板内容自然滚过 dock / 手势条下方',
     wM.dock.top > wM.panel.top && wM.dock.top > 600, {dockTop:wM.dock.top, panelTop:wM.panel.top});
  ok('W3 v1.0.7 手机端页签条由四键撑开（无整框、无 ::before 缓冲带）',
     wM.dock.w > 0 && wM.dock.w < 340 && wM.borderTop === '0px' && wM.beforeContent === 'none',
     {w:wM.dock.w, border:wM.borderTop, before:wM.beforeContent});
  await wp.setViewport({width:962, height:601, deviceScaleFactor:1});
  await wait(260);
  const wP = await wp.evaluate(() => {
    const R = s => { const r = document.querySelector(s).getBoundingClientRect();
      return {w:+r.width.toFixed(1), h:+r.height.toFixed(1), left:+r.left.toFixed(1), top:+r.top.toFixed(1)}; };
    const bar = document.querySelector('.bottombar');
    const cs = getComputedStyle(bar);
    const btnRects = [...document.querySelectorAll('.bottombar>button')].map(b => {
      const r = b.getBoundingClientRect(); return {w:+r.width.toFixed(1), top:+r.top.toFixed(1)};
    });
    return { vw:document.documentElement.clientWidth, vh:document.documentElement.clientHeight,
             sw:document.documentElement.scrollWidth,
             dock:R('.bottombar'), app:R('.app'),
             barBorderRight:cs.borderRightWidth, barBorderTop:cs.borderTopWidth,
             barFlexDir:cs.flexDirection, beforeDisplay:getComputedStyle(bar,'::before').display,
             beforeContent:getComputedStyle(bar,'::before').content,
             btnRects };
  });
  ok('W4 962×601 平板横屏：页签改左侧纵向 Rail（left 8 / w84 / h280 / column），靠上往下排',
     wP.barFlexDir === 'column' && Math.abs(wP.dock.left - 8) < 1 && Math.abs(wP.dock.w - 84) < 1
     && Math.abs(wP.dock.h - 280) < 1 && Math.abs(wP.dock.top - 12) < 1
     && wP.barBorderRight === '0px' && wP.barBorderTop === '0px' && wP.dock.left + wP.dock.w <= wP.vw,
     {dock:wP.dock, vw:wP.vw, vh:wP.vh, dir:wP.barFlexDir, bR:wP.barBorderRight, bT:wP.barBorderTop});
  ok('W5 侧栏无 ::before 缓冲带（content:none，元素不生成）且无横向溢出',
     wP.beforeContent === 'none' && wP.sw <= wP.vw,
     {before:wP.beforeContent, sw:wP.sw, vw:wP.vw});
  ok('W6 宽屏内容列 852px（962 − 96 rail 让位 − 14 右距）',
     wP.app.w === 852 && Math.abs(wP.app.left - 96) < 1,
     {appW:wP.app.w, L:wP.app.left, R:+(wP.vw - wP.app.left - wP.app.w).toFixed(1)});
  ok('W8 平板横屏四键纵排靠上往下：同宽 68 / 同高 64 / 间距 72（64+8），top 12→84→156→228',
     wP.btnRects.length === 4
     && new Set(wP.btnRects.map(r => r.top)).size === 4
     && new Set(wP.btnRects.map(r => r.w)).size === 1 && new Set(wP.btnRects.map(r => r.h)).size === 1
     && wP.btnRects.every((r, i) => Math.abs(r.top - (12 + i * 72)) < 1),
     wP.btnRects);

  /* ===== Y) v1.1.5：平板横屏（真实 DOM，1024×768）——账单日期在上流水两列 / 资产两卡 / 设置独立两列 ===== */
  await wp.setViewport({width:1024, height:768, deviceScaleFactor:1});
  await wait(280);
  const landCols = async (tab) => {
    await wp.evaluate(t => { document.getElementById(t).click(); window.scrollTo(0,0); }, tab);
    await wait(240);
    return wp.evaluate(() => {
      const R = s => { const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:+r.left.toFixed(1),w:+r.width.toFixed(1),y:+r.top.toFixed(1),h:+r.height.toFixed(1),b:+r.bottom.toFixed(1)}; };
      const rows = [...document.querySelectorAll('.flow-list .flow-row')].slice(0,4).map(e=>{const r=e.getBoundingClientRect();return {x:+r.left.toFixed(1),y:+r.top.toFixed(1),w:+r.width.toFixed(1)}});
      const cols = [...document.querySelectorAll('#settingsBody .set-col')].map(c=>({
        col:c.dataset.col,
        secs:[...c.querySelectorAll('.set-sec')].map(e=>{const r=e.getBoundingClientRect();return {h:(e.querySelector('h3')||{}).textContent.trim().replace(/仅 App 内生效/,'').replace(/横屏固定 2 行 18 列/,''),x:+r.left.toFixed(1),y:+r.top.toFixed(1),w:+r.width.toFixed(1)}})
      }));
      return { tab:document.body.className, cal:R('.cal'), datebar:R('.datebar'), flow:R('#flow'),
        flowDisp:document.querySelector('.flow-list') ? getComputedStyle(document.querySelector('.flow-list')).display : null,
        flowRows:rows,
        g:[...document.querySelectorAll('.asset-group')].map(e=>{const r=e.getBoundingClientRect();return {x:+r.left.toFixed(1),w:+r.width.toFixed(1)}}),
        cols, hasOldTip:document.body.innerText.includes('支出与收入各有独立分类'),
        sum:[...document.querySelectorAll('.asset-summary .card')].map(e=>{const r=e.getBoundingClientRect();return {x:+r.left.toFixed(1),w:+r.width.toFixed(1)}}) };
    });
  };
  const landBill = await landCols('tabBill');
  const landAsset = await landCols('tabAsset');
  const landSet = await landCols('tabSet');
  ok('Y1 v1.1.5 平板横屏账单页：日历卡 + 日期条在上、流水条在下（同宽 914），流水卡片两列一排（各 454 / gap 6）',
     Math.abs(landBill.cal.x - 96) < 1 && Math.abs(landBill.cal.w - 914) < 1
     && Math.abs(landBill.datebar.y - (landBill.cal.b + 10)) < 1
     && Math.abs(landBill.flow.y - (landBill.datebar.b + 10)) < 1
     && Math.abs(landBill.flow.x - landBill.cal.x) < 1 && Math.abs(landBill.flow.w - landBill.cal.w) < 1
     && landBill.flowDisp === 'grid' && landBill.flowRows.length === 4
     && Math.abs(landBill.flowRows[0].w - 454) < 1 && Math.abs(landBill.flowRows[1].w - 454) < 1
     && Math.abs(landBill.flowRows[0].y - landBill.flowRows[1].y) < 1
     && Math.abs(landBill.flowRows[1].x - (landBill.flowRows[0].x + landBill.flowRows[0].w + 6)) < 1
     && landBill.flowRows[2].y > landBill.flowRows[0].y && Math.abs(landBill.flowRows[2].x - landBill.flowRows[0].x) < 1,
     {cal:landBill.cal, datebar:landBill.datebar, flow:landBill.flow, rows:landBill.flowRows});
  ok('Y2 v1.1.3 平板横屏资产页：顶部三卡保持三列，下方资产 / 信贷两卡各 452 均分（gap 10）',
     landAsset.sum.length === 3 && Math.abs(landAsset.sum[0].w - 298) < 1
     && landAsset.g.length === 2 && Math.abs(landAsset.g[0].w - 452) < 1 && Math.abs(landAsset.g[1].w - 452) < 1
     && Math.abs(landAsset.g[1].x - (landAsset.g[0].x + landAsset.g[0].w + 10)) < 1,
     landAsset);
  const sL = landSet.cols.find(c => c.col === 'left'), sR = landSet.cols.find(c => c.col === 'right');
  ok('Y3 v1.1.6 平板横屏设置页：删说明文字，左右独立两列（各 452 / gap 10）；日期行列显示移到底下（左列末张），左「分类」与右「标签」平行（top 差 ≤2px）',
     !!sL && !!sR && sL.secs.length === 5 && sR.secs.length === 4
     && JSON.stringify(sL.secs.map(x=>x.h)) === JSON.stringify(['坚果云服务','屏幕方向','分类','数据','日期行列显示'])
     && JSON.stringify(sR.secs.map(x=>x.h)) === JSON.stringify(['明暗切换','添加账户','标签','坚果云账号'])
     && Math.abs(sL.secs[0].w - 452) < 1 && Math.abs(sR.secs[0].w - 452) < 1
     && Math.abs(sR.secs[0].x - (sL.secs[0].x + sL.secs[0].w + 10)) < 1
     && sL.secs.every((x,i,a) => i === 0 || x.y > a[i-1].y)
     && sR.secs.every((x,i,a) => i === 0 || x.y > a[i-1].y)
     && Math.abs(sL.secs[2].y - sR.secs[2].y) <= 2   /* v1.1.6：分类 ↔ 标签平行 */
     && sL.secs[4].y > sL.secs[3].y                  /* v1.1.6：日期行列显示移到底下（数据之后） */
     && sL.secs[4].y > sR.secs[3].y - 1              /* 左列末张已低于右列末张顶部 */
     && landSet.hasOldTip === false && /\btab-set\b/.test(landSet.tab) && !/\btab-asset\b/.test(landSet.tab),
     {tab:landSet.tab, left:sL, right:sR, hasOldTip:landSet.hasOldTip});
  await wp.evaluate(() => { document.getElementById('tabOv').click(); });
  await wait(260);
  const ovLand = await wp.evaluate(() => {
    const blocks = [...document.querySelectorAll('#flow .ov-heat')];
    const cells = [...document.querySelectorAll('#flow .ov-cell')];
    return {
      rows: blocks.map(b => new Set([...b.querySelectorAll('.ov-cell')].map(c => Math.round(c.getBoundingClientRect().top))).size),
      w: +cells[0].getBoundingClientRect().width.toFixed(1),
      n: cells.length,
      overflow: [...document.querySelectorAll('#flow .ov-val')].filter(e => e.scrollWidth > e.clientWidth + 1).length
    };
  });
  ok('Y4 v1.1.4 平板横屏总览：三块本年网格 12 个月排成一行（每块 1 行），单格约 76px、无截断',
     ovLand.n === 36 && ovLand.rows.length === 3 && ovLand.rows.every(r => r === 1)
     && Math.abs(ovLand.w - 76) < 1 && ovLand.overflow === 0, ovLand);

  /* ===== Z) v1.1.7：各页首卡顶距统一账单页口径 + 无账户资产页不错位（真实 DOM，1024×768） ===== */
  const firstTops = {};
  for (const [tab, id, sel] of [['overview','tabOv','#flow .ov-cards .card'],['bill','tabBill','#cal'],
                                ['asset','tabAsset','#assetSummary .card'],['settings','tabSet','#settingsBody .set-sec']]) {
    await wp.evaluate(id => { document.getElementById(id).click(); window.scrollTo(0,0); }, id);
    await wait(220);
    firstTops[tab] = await wp.evaluate(sel => {
      const tb = document.querySelector('.topbar').getBoundingClientRect();
      const c = document.querySelector(sel).getBoundingClientRect();
      return {top:+c.top.toFixed(2), tb:+(tb.bottom).toFixed(2)};
    }, sel);
  }
  ok('Z1 v1.1.7 四页首卡顶距统一为账单页口径：总览 / 账单 / 资产 / 设置首卡 top 均 = 顶栏底 50.6（不再有 +8 / +10 额外留白）',
     ['overview','bill','asset','settings'].every(t => Math.abs(firstTops[t].top - 50.6) < 0.05
       && Math.abs(firstTops[t].top - firstTops[t].tb) < 0.05
       && Math.abs(firstTops[t].top - firstTops.bill.top) < 0.05), firstTops);
  await wp.evaluate(() => {
    window.__bakAcct = DB.accounts; DB.accounts = [];
    document.getElementById('tabAsset').click(); window.scrollTo(0,0);
  });
  await wait(240);
  const emptyA = await wp.evaluate(() => {
    const R = e => { if(!e) return null; const r=e.getBoundingClientRect(); return {x:+r.left.toFixed(1),y:+r.top.toFixed(1),w:+r.width.toFixed(1),b:+r.bottom.toFixed(1)}; };
    const list = document.querySelector('#flow .asset-list');
    const em = document.querySelector('#flow .asset-empty');
    return {list:R(list), empty:R(em), gridCol: em ? getComputedStyle(em).gridColumn : null,
      groups:[...document.querySelectorAll('#flow .asset-group')].map(R),
      sum:[...document.querySelectorAll('#assetSummary .card')].map(R),
      sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth};
  });
  ok('Z2 v1.1.7 无账户资产页：空态横跨两列（grid-column 1/-1，宽 914），下方资产 / 信贷两卡同 y 并列各 452（gap 10），无错位与横向溢出',
     !!emptyA.empty && emptyA.gridCol === '1 / -1'
     && Math.abs(emptyA.empty.w - 914) < 1
     && emptyA.groups.length === 2
     && Math.abs(emptyA.groups[0].y - emptyA.groups[1].y) < 1
     && Math.abs(emptyA.groups[0].w - 452) < 1 && Math.abs(emptyA.groups[1].w - 452) < 1
     && Math.abs(emptyA.groups[1].x - (emptyA.groups[0].x + emptyA.groups[0].w + 10)) < 1
     && emptyA.groups[0].y >= emptyA.empty.b
     && emptyA.sw <= emptyA.cw, emptyA);
  await wp.evaluate(() => { DB.accounts = window.__bakAcct; delete window.__bakAcct; document.getElementById('tabAsset').click(); });
  await wait(200);
  await wp.evaluate(() => { document.getElementById('tabAsset').click(); });
  await wait(200);

  /* ===== ZC) v1.1.8 横屏：资产页压紧到一屏不滚动 + 账单页日期列 9 → 18（1024×600 + 状态栏 28） ===== */
  await wp.setViewport({width:1024, height:600, deviceScaleFactor:1});
  await wait(280);
  await wp.evaluate(() => {
    window.__bak2 = {accounts: DB.accounts, calRows: DB.settings && DB.settings.calRows};
    const mk = [];
    ['招商银行储蓄卡','微信零钱','支付宝余额宝','交通银行借记卡','现金','京东小金库']
      .forEach((n, i) => mk.push({id:'ta' + i, name:n, kind:'asset', opening:1000 * (i + 1), limit:0}));
    ['中国银行信用卡','农业银行信用卡','工商银行信用卡','建设银行信用卡','宁波银行信用卡','浦发银行信用卡','中信银行信用卡']
      .forEach((n, i) => mk.push({id:'tc' + i, name:n, kind:'credit', opening:0, limit:i === 0 ? 0 : i * 2000}));
    DB.accounts = mk;
    if(!DB.settings || typeof DB.settings !== 'object') DB.settings = {};
    DB.settings.calRows = 4;   /* 竖屏偏好四行：横屏锁定后仍应强制 2 行 × 18 列 */
    document.documentElement.style.setProperty('--sat', '28px');
    document.getElementById('tabAsset').click();
    window.scrollTo(0, 0);
  });
  await wait(300);
  const zcAsset = await wp.evaluate(() => {
    const R = e => { const r = e.getBoundingClientRect(); return {x:+r.left.toFixed(1), y:+r.top.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1), b:+r.bottom.toFixed(1)}; };
    const items = [...document.querySelectorAll('#flow .asset-item')];
    const groups = [...document.querySelectorAll('#flow .asset-group')].map(R);
    const meta = items[items.length - 1] && items[items.length - 1].querySelector('.credit-meta');
    return {vh:innerHeight, docH:document.documentElement.scrollHeight,
      scrollable:document.documentElement.scrollHeight > innerHeight,
      items:items.length, over:items.filter(e => R(e).b > innerHeight).length,
      lastBottom:items.length ? R(items[items.length - 1]).b : null,
      groups, sum:R(document.querySelector('#assetSummary .card')),
      rowH:items.length ? R(items[0].querySelector('.asset-row')).h : null,
      metaFont:meta ? +(parseFloat(getComputedStyle(meta).fontSize) / parseFloat(getComputedStyle(meta.parentElement).fontSize)).toFixed(3) : null};
  });
  ok('ZC1 v1.1.8 横屏资产页（1024×600 + 状态栏 28，6 资产 + 7 信贷）：整页一屏显示不滚动，末条完整落在屏内，两卡仍左右均分',
     zcAsset.vh === 600 && !zcAsset.scrollable && zcAsset.docH <= 600
     && zcAsset.items === 13 && zcAsset.over === 0 && zcAsset.lastBottom <= 600
     && Math.abs(zcAsset.groups[0].w - 452) < 1 && Math.abs(zcAsset.groups[1].w - 452) < 1
     && Math.abs(zcAsset.groups[0].y - zcAsset.groups[1].y) < 1, zcAsset);
  ok('ZC2 v1.1.8 横屏资产页压紧档生效：汇总卡高 ≤56（8px 内距）/ 账户行高 ≤30（5px 内距）/ 信贷明细 .78em',
     zcAsset.sum.h <= 56 && zcAsset.rowH <= 30 && Math.abs(zcAsset.metaFont - 0.78) < 0.01,
     {sum:zcAsset.sum, rowH:zcAsset.rowH, metaFont:zcAsset.metaFont});

  await wp.evaluate(() => { document.getElementById('tabBill').click(); window.scrollTo(0, 0); });
  await wait(280);
  const zcBill = await wp.evaluate(() => {
    const days = document.getElementById('days');
    const pages = [...days.querySelectorAll('.day-page')];
    const cells = pages[0] ? [...pages[0].children] : [];
    const rowTops = new Set(cells.map(c => Math.round(c.getBoundingClientRect().top)));
    const dr = days.getBoundingClientRect();
    const lr = cells.length ? cells[cells.length - 1].getBoundingClientRect() : null;
    return {pref:DB.settings.calRows, rowsOf:calRowsOf(), pages:pages.length, n:cells.length, rows:rowTops.size,
      cols:getComputedStyle(pages[0]).gridTemplateColumns.split(' ').length,
      cellW:cells.length ? +cells[0].getBoundingClientRect().width.toFixed(1) : null,
      daysRight:+dr.right.toFixed(1), lastRight:lr ? +lr.right.toFixed(1) : null,
      scrollW:days.scrollWidth, clientW:days.clientWidth,
      texts:cells.map(c => c.textContent).join(','),
      sel:!!(pages[0] && pages[0].querySelector('.day.sel')),
      docH:document.documentElement.scrollHeight, vh:innerHeight};
  });
  ok('ZC3 v1.1.8 横屏账单页日期锁定 2 行 × 18 列（偏好四行也强制二行）：一页 36 格（1–31 + 下月 1–5）两行排满，整月一屏不翻页，单格约 47px 无溢出',
     zcBill.pref === 4 && zcBill.rowsOf === 2
     && zcBill.pages === 1 && zcBill.n === 36 && zcBill.rows === 2 && zcBill.cols === 18
     && Math.abs(zcBill.cellW - 47.4) < 1 && zcBill.lastRight <= zcBill.daysRight + 1
     && zcBill.scrollW === zcBill.clientW && zcBill.sel && zcBill.docH <= zcBill.vh, zcBill);
  /* v1.1.8 锁定：横屏下偏好改回 2 再调 setCalRows(4)，不写设置、不换档 */
  await wp.evaluate(() => { DB.settings.calRows = 2; setCalRows(4); });
  await wait(220);
  const zcBill4 = await wp.evaluate(() => {
    const days = document.getElementById('days');
    const pages = [...days.querySelectorAll('.day-page')];
    const cells = pages[0] ? [...pages[0].children] : [];
    return {pref:DB.settings.calRows, rowsOf:calRowsOf(), pages:pages.length, n:cells.length,
      cols:getComputedStyle(pages[0]).gridTemplateColumns.split(' ').length,
      rows:new Set(cells.map(c => Math.round(c.getBoundingClientRect().top))).size,
      scrollW:days.scrollWidth, clientW:days.clientWidth};
  });
  ok('ZC4 v1.1.8 横屏锁定：setCalRows(4) 被拦截（不改写 DB.settings.calRows，仍 2 行 × 18 列一页 36 格）',
     zcBill4.pref === 2 && zcBill4.rowsOf === 2
     && zcBill4.pages === 1 && zcBill4.n === 36 && zcBill4.cols === 18 && zcBill4.rows === 2
     && zcBill4.scrollW === zcBill4.clientW, zcBill4);
  await wp.setViewport({width:768, height:1024, deviceScaleFactor:1});
  await wait(340);
  const zcPortrait = await wp.evaluate(() => {
    const days = document.getElementById('days');
    const pages = [...days.querySelectorAll('.day-page')];
    const cells = pages[0] ? [...pages[0].children] : [];
    return {rowsOf:calRowsOf(), pages:pages.length, n:cells.length,
      cols:getComputedStyle(pages[0]).gridTemplateColumns.split(' ').length};
  });
  ok('ZC5 v1.1.8 竖屏 / 平板竖屏解除锁定恢复用户档位（二行 → 9 列分页 2 页 × 18 格），横屏放宽不影响窄屏与手机',
     zcPortrait.rowsOf === 2 && zcPortrait.pages === 2 && zcPortrait.n === 18 && zcPortrait.cols === 9, zcPortrait);
  await wp.evaluate(() => {
    if(window.__bak2){
      DB.accounts = window.__bak2.accounts;
      if(DB.settings) DB.settings.calRows = window.__bak2.calRows;
      delete window.__bak2;
    }
    document.documentElement.style.removeProperty('--sat');
    renderAll();
  });
  await wp.setViewport({width:1024, height:768, deviceScaleFactor:1});
  await wait(300);
  /* v1.1.8：横屏设置页「日期行列显示」两键禁用锁定（二行高亮 / 四行压灰），标题标「横屏固定 2 行 18 列」 */
  await wp.evaluate(() => { document.getElementById('tabSet').click(); window.scrollTo(0, 0); });
  await wait(260);
  const zcLock = await wp.evaluate(() => {
    const sec = [...document.querySelectorAll('#settingsBody .set-sec')].find(s => s.querySelector('h3') && /日期行列显示/.test(s.querySelector('h3').textContent));
    const btns = sec ? [...sec.querySelectorAll('.bx')] : [];
    return {title:sec ? sec.querySelector('h3').textContent.trim() : null,
      ids:btns.map(b => b.dataset.set), dis:btns.map(b => b.disabled), cur:btns.map(b => b.classList.contains('cur')),
      ops:btns.map(b => +getComputedStyle(b).opacity), badge:sec ? /横屏固定 2 行 18 列/.test(sec.querySelector('h3').textContent) : false};
  });
  ok('ZC6 v1.1.8 横屏设置页：日期行列显示两键禁用（二行选中 / 四行压灰），标题徽标「横屏固定 2 行 18 列」',
     zcLock.title === '日期行列显示横屏固定 2 行 18 列'
     && JSON.stringify(zcLock.ids) === JSON.stringify(['rows2','rows4'])
     && zcLock.dis.length === 2 && zcLock.dis.every(Boolean)
     && zcLock.cur[0] === true && zcLock.cur[1] === false
     && zcLock.ops[0] > zcLock.ops[1] && zcLock.badge, zcLock);
  await wp.setViewport({width:768, height:1024, deviceScaleFactor:1});
  await wait(340);
  const zcUnlock = await wp.evaluate(() => {
    const sec = [...document.querySelectorAll('#settingsBody .set-sec')].find(s => s.querySelector('h3') && /日期行列显示/.test(s.querySelector('h3').textContent));
    const btns = sec ? [...sec.querySelectorAll('.bx')] : [];
    return {title:sec ? sec.querySelector('h3').textContent.trim() : null,
      dis:btns.map(b => b.disabled), ops:btns.map(b => +getComputedStyle(b).opacity)};
  });
  ok('ZC7 v1.1.8 转回竖屏后设置页日期行列键恢复可用、横屏徽标消失',
     zcUnlock.title === '日期行列显示' && zcUnlock.dis.length === 2 && zcUnlock.dis.every(d => d === false)
     && zcUnlock.ops.every(o => o === 1), zcUnlock);
  await wp.evaluate(() => { document.getElementById('tabBill').click(); window.scrollTo(0, 0); });
  await wait(220);

  /* ===== X) v1.2.5：平板竖屏贴顶 + 弹层垂直居中（真实 DOM） ===== */
  await wp.setViewport({width:768, height:1024, deviceScaleFactor:1});
  await wait(320);
  const xP = await wp.evaluate(() => {
    /* v1.1.3：顶栏整块下线，首行锚点改用面板 .panel 顶边 */
    const app = document.querySelector('.app'), panel = document.querySelector('.panel');
    return {vw:document.documentElement.clientWidth, vh:document.documentElement.clientHeight,
            bodyPT:getComputedStyle(document.body).paddingTop,
            appPT:getComputedStyle(app).paddingTop,
            appTop:+app.getBoundingClientRect().top.toFixed(2),
            panelTop:+panel.getBoundingClientRect().top.toFixed(2),
            railRight:getComputedStyle(document.querySelector('.bottombar')).borderRightWidth};
  });
  ok('W9 平板竖屏 768×1024：body 顶 14px / .app 顶 0，面板顶 60px（14 + 顶栏 46）',
     xP.bodyPT === '14px' && xP.appPT === '0px' && Math.abs(xP.appTop - 14) < 0.01
     && Math.abs(xP.panelTop - 60) < 0.01, xP);
  ok('W10 平板竖屏页签条无右边框（不是侧栏）', xP.railRight === '0px', xP.railRight);
  /* v1.1.3：记账入口在日历抬头里，#cal 在资产 / 总览 / 设置页是隐藏的，先切回账单页再点 */
  await wp.evaluate(() => document.getElementById('tabBill').click());
  await wait(260);
  await wp.click('#btnAdd');
  await wait(460);
  const sP = await wp.evaluate(() => {
    const r = document.getElementById('sheet').getBoundingClientRect();
    return {top:+r.top.toFixed(2), bottom:+r.bottom.toFixed(2), h:+r.height.toFixed(2),
            vh:document.documentElement.clientHeight};
  });
  ok('W11 平板竖屏记账弹层垂直居中（上间隙≈下间隙，误差<2px）',
     Math.abs(sP.top - (sP.vh - sP.bottom)) < 2 && sP.top > 10 && sP.bottom < sP.vh - 10, sP);
  await wp.evaluate(() => document.getElementById('sheetClose').click());
  await wait(360);
  await wp.setViewport({width:360, height:791, deviceScaleFactor:3});
  await wait(320);
  await wp.click('#btnAdd');
  await wait(460);
  const sM2 = await wp.evaluate(() => {
    const e = document.getElementById('sheet'); const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return {top:+r.top.toFixed(2), bottom:+r.bottom.toFixed(2), h:+r.height.toFixed(2),
            vh:document.documentElement.clientHeight,
            bb:cs.borderBottomWidth, bbc:cs.borderBottomColor, btc:cs.borderTopColor,
            rt:cs.borderTopLeftRadius};
  });
  ok('W12 手机端记账弹层＝bottom sheet：贴底、顶部 20px 圆角、底边开口（上/左/右 1px 发丝边）',
     Math.abs(sM2.bottom - sM2.vh) < 1 && sM2.bb === '0px' && sM2.rt === '20px'
     && sM2.btc === 'rgb(43, 43, 43)', sM2);
  await wp.evaluate(() => document.getElementById('sheetClose').click());
  await wait(300);

  /* ===== Y) v1.2.6：内容区字号分级 --fs-c（账单+资产变小；记账弹层不变） ===== */
  const readFS = () => wp.evaluate(() => {
    const f = s => { const e = document.querySelector(s); return e ? +parseFloat(getComputedStyle(e).fontSize).toFixed(2) : null; };
    return {
      vw: document.documentElement.clientWidth,
      /* v1.1.3：顶栏下线，改用记账抬头右侧三键（.filter-bar .fbtn）作为「操作键」字号基准 */
      fbtn: f('.filter-bar .fbtn'),
      rail: f('.bottombar>button'),
      month: f('.month-label'),
      monthH: f('#monthLabel'),
      kpi: f('.kpi span'),
      day: f('.date-label'),
      flow: f('.line .l') || f('.empty'),
      sheetHead: f('.sheet-head'), // 记账弹层
      flab: f('.flab'),
      numpad: f('.numpad button'),
    };
  });
  const near = (a, b, tol) => a !== null && b !== null && Math.abs(a - b) <= tol;

  await wp.setViewport({width:768, height:1024, deviceScaleFactor:1});
  await wait(340);
  const yP = await readFS();
  ok('Y1 v1.0.7 平板竖屏 768：抬头月标题 18、日期胶囊 15、日 KPI 12、流水四类 9',
     near(yP.monthH, 18, 0.02) && near(yP.day, 15, 0.02) && near(yP.kpi, 12, 0.02)
     && (yP.flow === null || near(yP.flow, 9, 0.02)), {got: yP});
  ok('Y2 v1.0.7 平板竖屏：记账三键 12 / 页签 12 / 弹层标题 15 / 字段标签 10.5 / 键盘 17',
     near(yP.fbtn, 12, 0.02) && near(yP.rail, 12, 0.02)
     && near(yP.sheetHead, 15, 0.02) && near(yP.flab, 10.5, 0.02)
     && near(yP.numpad, 17, 0.02), yP);

  await wp.evaluate(() => document.querySelector('#tabAsset').click());
  await wait(340);
  const yA = await wp.evaluate(() => {
    const f = s => { const e = document.querySelector(s); return e ? +parseFloat(getComputedStyle(e).fontSize).toFixed(2) : null; };
    return {card: f('.asset-summary .card'), row: f('.asset-row'),
            meta: f('.credit-meta'), tools: f('.asset-tools button')};
  });
  ok('Y3 v1.0.7 平板竖屏：资产页汇总卡 14px，分组头 / 信贷明细 10.5px',
     near(yA.card, 14, 0.02) && near(yA.row, 10.5, 0.02)
     && (yA.meta === null || near(yA.meta, 10.5, 0.02)), {got: yA});
  await wp.evaluate(() => document.querySelector('#tabBill').click());
  await wait(300);

  await wp.setViewport({width:962, height:601, deviceScaleFactor:1});
  await wait(340);
  const yL = await readFS();
  ok('Y4 v1.0.7 平板横屏 962：抬头月标题 18（大于记账三键 12），日期胶囊 15',
     near(yL.monthH, 18, 0.02) && near(yL.fbtn, 12, 0.02)
     && near(yL.day, 15, 0.02) && yL.monthH > yL.fbtn, yL);

  await wp.setViewport({width:360, height:791, deviceScaleFactor:3});
  await wait(340);
  const yM = await readFS();
  ok('Y5 v1.0.7 手机 360：抬头月标题 16、日期胶囊 12、日 KPI 11、流水四类 9、记账三键 12',
     near(yM.monthH, 16, 0.02) && near(yM.day, 12, 0.02) && near(yM.kpi, 11, 0.02)
     && (yM.flow === null || near(yM.flow, 9, 0.02))
     && near(yM.fbtn, 12, 0.02), yM);

  /* ===== Z) v1.2.7：记账页四类选项按字数排序 + 资产页账户长按拖拽排序 ===== */
  await wp.setViewport({width:360, height:791, deviceScaleFactor:3});
  await wait(300);

  const ZDB = {
    version:'1.2.8',
    accounts:[
      {id:'a1', name:'招商银行储蓄卡', kind:'asset', opening:1000},
      {id:'a2', name:'微信', kind:'asset', opening:200},
      {id:'a3', name:'支付宝余额宝', kind:'asset', opening:300},
      {id:'a4', name:'现金', kind:'asset', opening:50},
      {id:'c1', name:'中信信用卡', kind:'credit', opening:-300, limit:5000},
      {id:'c2', name:'花呗', kind:'credit', opening:-100, limit:2000}
    ],
    categories:{expense:['餐饮','宠物','交通费','日用','数码电器'], income:['工资','奖金','红包'],
                transfer:[], repay:[], reimburse:[]},
    tags:{expense:['出差','报销','家庭','朋友聚会'], income:[], transfer:[], repay:[], reimburse:[]},
    tx:[], settings:{}, meta:{},
    accountTypes:[{id:'asset',name:'资产账户',mode:'asset'},{id:'credit',name:'信贷账户',mode:'credit'}]
  };
  await wp.evaluate(d => { applyDB(d); openSheet(); }, ZDB);
  await wait(220);

  const Z1 = await wp.evaluate(() => {
    const val = id => [...document.getElementById(id).options].map(o => o.value);
    const len = id => val(id).slice(1).map(v => [...v].length);
    const asc = a => a.every((x, i) => i === 0 || a[i-1] <= x);
    const cat = val('fCategory'), tag = val('fTag'), from = val('fFrom'), to = val('fTo');
    return {
      cat:cat.slice(1), catAsc:asc(len('fCategory')),
      tag:tag.slice(1), tagAsc:asc(len('fTag')),
      from:from.slice(1), to:to.slice(1),
      fromAsc:asc(len('fFrom')), toAsc:asc(len('fTo')),
      emptyFirst:cat[0]==='' && tag[0]==='' && from[0]==='' && to[0]==='',
      catRaw:DB.categories.expense.slice(), tagRaw:DB.tags.expense.slice()
    };
  });
  ok('Z1 分类按字数由少到多（餐饮/宠物/日用 2字 → 交通费 3字 → 数码电器 4字）',
     Z1.catAsc && JSON.stringify(Z1.cat) === JSON.stringify(['餐饮','宠物','日用','交通费','数码电器']), Z1);
  ok('Z2 标签按字数由少到多（出差/报销/家庭 2字 → 朋友聚会 4字）',
     Z1.tagAsc && JSON.stringify(Z1.tag) === JSON.stringify(['出差','报销','家庭','朋友聚会']), Z1);
  ok('Z3 支出账户 / 收入账户同序（微信·现金·花呗 2字 → 中信信用卡 → 支付宝余额宝 → 招商银行储蓄卡）',
     Z1.fromAsc && Z1.toAsc && JSON.stringify(Z1.from) === JSON.stringify(Z1.to)
     && JSON.stringify(Z1.from) === JSON.stringify(['微信','现金','花呗','中信信用卡','支付宝余额宝','招商银行储蓄卡']), Z1);
  ok('Z4 四类选项的空项仍固定在最前，不参与排序', Z1.emptyFirst === true, Z1);
  ok('Z5 只改显示顺序：DB.categories / DB.tags 原始顺序一字未动（设置页照旧）',
     JSON.stringify(Z1.catRaw) === JSON.stringify(['餐饮','宠物','交通费','日用','数码电器'])
     && JSON.stringify(Z1.tagRaw) === JSON.stringify(['出差','报销','家庭','朋友聚会']), Z1);

  const Z6 = await wp.evaluate(() => {
    document.querySelector('[data-sel="fCategory"]').click();
    const rows = [...document.querySelectorAll('#pickerList .picker-row')].map(x => x.textContent.trim());
    const open = document.getElementById('pickerSheet').classList.contains('on');
    closePicker();
    return {rows:rows, open:open};
  });
  ok('Z6 紧凑选项弹层顺序与编号下拉完全一致（同一份 options 渲染，含最前面的「（无）」）',
     Z6.open === true
     && JSON.stringify(Z6.rows) === JSON.stringify(['（无）','餐饮','宠物','日用','交通费','数码电器']), Z6);

  const Z7 = await wp.evaluate(() => {
    setSelectValue('fCategory', '早午晚餐');    /* 4 字，历史值不在选项里 → 临时补项 */
    setSelectValue('fCategory', '饭');          /* 1 字 */
    const v = [...document.getElementById('fCategory').options].map(o => o.value);
    return {v:v, asc:v.slice(1).map(x => [...x].length).every((x, i, a) => i === 0 || a[i-1] <= x)};
  });
  ok('Z7 回填历史值时临时补的项也守住「字少在上」（1字「饭」插到第 1 位，4字补在末尾）',
     Z7.asc && Z7.v[1] === '饭' && Z7.v[Z7.v.length-1] === '早午晚餐', Z7);

  /* ---- v1.2.8：长按高亮（鼠标路径） ---- */
  await wp.evaluate(() => { closeSheet(); document.getElementById('tabAsset').click(); });
  await wait(320);

  const hlAt = (gi, n) => wp.evaluate((g, k) => {
    const els = [...document.querySelectorAll('.asset-list .asset-group')[g].querySelectorAll('.asset-item[data-acct]')];
    const r = els[k].getBoundingClientRect();
    return {id:els[k].dataset.acct, name:els[k].querySelector('.asset-row span').textContent,
            x:r.left + r.width/2, y:r.top + r.height/2};
  }, gi, n);
  const hlDom = () => wp.evaluate(() => ({
    asset:[...document.querySelectorAll('.asset-list .asset-group')[0].querySelectorAll('.asset-item[data-acct]')].map(e => e.dataset.acct),
    credit:[...document.querySelectorAll('.asset-list .asset-group')[1].querySelectorAll('.asset-item[data-acct]')].map(e => e.dataset.acct),
    hl:[...document.querySelectorAll('.asset-item.hl')].map(e => e.dataset.acct),
    store:(DB.settings.acctHl || []).slice(),
    stored:(() => { try { return (JSON.parse(localStorage.getItem('amhub_v100_db')).settings.acctHl || []).slice(); } catch(e) { return null; } })(),
    sheet:document.getElementById('acctSheet').classList.contains('on'),
    ghost:!!document.querySelector('.asset-item.dragging') || !!document.querySelector('.asset-ph')
  }));
  const hold = async (x, y, ms) => { await wp.mouse.move(x, y); await wp.mouse.down(); await wait(ms || 640); await wp.mouse.up(); await wait(320); };

  /* Z8 长按资产账户 → 高亮 */
  const hp0 = await hlAt(0, 0);
  await hold(hp0.x, hp0.y);
  const z8 = await hlDom();
  const z8bg = await wp.evaluate(() => {
    const e = document.querySelector('.asset-item.hl');
    return e ? getComputedStyle(e).backgroundColor : '';
  });
  ok('Z8 长按资产账户 450ms → 主色淡底 + 左侧主色竖条高亮（--accent-soft），不弹「修改账户」',
     JSON.stringify(z8.hl) === JSON.stringify([hp0.id]) && z8.sheet === false && z8bg === 'rgba(91, 104, 214, 0.16)',
     {hl:z8.hl, sheet:z8.sheet, bg:z8bg, name:hp0.name});

  /* Z9 长按信贷账户 → 两类账户都能高亮（多选） */
  const hp1 = await hlAt(1, 0);
  await hold(hp1.x, hp1.y);
  const z9 = await hlDom();
  ok('Z9 长按信贷账户同样高亮，两类账户可同时标记（2 个）',
     JSON.stringify(z9.hl.slice().sort()) === JSON.stringify([hp0.id, hp1.id].sort()) && z9.sheet === false,
     {hl:z9.hl, creditName:hp1.name});

  /* Z10 再长按同一行 → 取消该行高亮（切换） */
  await hold(hp1.x, hp1.y);
  const z10 = await hlDom();
  ok('Z10 再长按同一账户取消该行高亮（其余不受影响）',
     JSON.stringify(z10.hl) === JSON.stringify([hp0.id]) && JSON.stringify(z10.store) === JSON.stringify([hp0.id]), z10);

  /* Z11 换设备：刷新页面后高亮原样保留（写进数据 settings.acctHl 并回读） */
  await wp.reload({waitUntil:'load'});
  await wait(320);
  await wp.evaluate(() => document.getElementById('tabAsset').click());
  await wait(260);
  const z11 = await hlDom();
  ok('Z11 刷新（＝换设备后恢复数据）高亮原样保留：settings.acctHl 落盘并回读',
     JSON.stringify(z11.hl) === JSON.stringify([hp0.id])
     && JSON.stringify(z11.store) === JSON.stringify([hp0.id])
     && JSON.stringify(z11.stored) === JSON.stringify([hp0.id]), z11);

  /* Z12 长按底部「资产」→ 一次清除全部高亮 */
  const hpTab = await wp.evaluate(() => { const r = document.getElementById('tabAsset').getBoundingClientRect(); return {x:r.left + r.width/2, y:r.top + r.height/2}; });
  await hold(hpTab.x, hpTab.y);
  const z12 = await hlDom();
  ok('Z12 长按底部「资产」按钮 → 清除全部高亮（并落盘），且不切页',
     z12.hl.length === 0 && z12.store.length === 0 && z12.stored.length === 0 && z12.sheet === false, z12);

  /* Z13 轻点仍走原来的「点击修改账户」 */
  await wait(420);
  const hTap = await hlAt(0, 0);
  await wp.mouse.click(hTap.x, hTap.y);
  await wait(280);
  const z13 = await hlDom();
  ok('Z13 轻点（未满 450ms）仍打开「修改账户」，轻点路径零变化',
     z13.sheet === true && z13.hl.length === 0, {sheet:z13.sheet, hl:z13.hl, name:hTap.name});
  await wp.evaluate(() => document.getElementById('acctClose').click());
  await wait(240);

  /* Z14 黑夜模式：高亮仍是中灰 #999，文字改黑 */
  const hDark = await hlAt(0, 1);
  await hold(hDark.x, hDark.y);
  const z14 = await wp.evaluate(() => {
    applyTheme(true, false);
    const e = document.querySelector('.asset-item.hl');
    const cs = e ? getComputedStyle(e) : null;
    return {bg:cs ? cs.backgroundColor : '', color:cs ? cs.color : '', n:document.querySelectorAll('.asset-item.hl').length};
  });
  await wp.evaluate(() => applyTheme(false, false));
  ok('Z14 黑夜高亮同为主色淡底、ink 字（昼夜同一套令牌，不再中灰 #999）',
     z14.n === 1 && z14.bg === 'rgba(91, 104, 214, 0.16)' && z14.color === 'rgb(237, 237, 237)', z14);

  /* Z15 竖屏资产页不滚动（flow 锁住 + 页面本身不可滚动） */
  const z15 = await wp.evaluate(() => {
    const f = document.getElementById('flow');
    return {ov:getComputedStyle(f).overflowY, bodyOv:getComputedStyle(document.body).overflowY,
            docH:document.documentElement.scrollHeight, vh:innerHeight,
            cls:document.body.className, flowOver:f.scrollHeight - f.clientHeight};
  });
  ok('Z15 v1.0.7 竖屏资产页不溢出：docH ≤ 视口 + 12 且流水区无幽灵滚动',
     z15.cls.includes('tab-asset')
     && z15.docH <= z15.vh + 12 && z15.flowOver <= 1, z15);

  /* Z16 资产页两组自动排序（字数升序 → 同字数按资产 / 已用金额升序） */
  const z16 = await wp.evaluate(() => {
    const g = i => [...document.querySelectorAll('.asset-list .asset-group')[i].querySelectorAll('.asset-item[data-acct]')].map(e => ({
      id:e.dataset.acct,
      name:e.querySelector('.asset-row span').textContent,
      bal:parseFloat(e.querySelector('.asset-row span:last-child').textContent.replace(/,/g, '')),
      used:e.querySelector('.credit-meta') ? parseFloat(e.querySelector('.credit-meta span').textContent.replace(/[^0-9.]/g, '')) : null
    }));
    return {asset:g(0), credit:g(1), db:DB.accounts.map(x => x.id)};
  });
  ok('Z16 资产账户：名称字数升序，同字数资产少的在前（现金 50 → 微信 200 → 支付宝余额宝 300 → 招商银行储蓄卡 1000）',
     JSON.stringify(z16.asset.map(x => x.name)) === JSON.stringify(['现金','微信','支付宝余额宝','招商银行储蓄卡'])
     && z16.asset[0].bal <= z16.asset[1].bal, z16.asset);
  ok('Z17 信贷账户：名称字数升序，同字数已用金额少的在前（花呗 100 → 中信信用卡 300）',
     JSON.stringify(z16.credit.map(x => x.name)) === JSON.stringify(['花呗','中信信用卡'])
     && z16.credit[0].used <= z16.credit[1].used, z16.credit);
  ok('Z18 排序只改显示：DB.accounts 存储顺序一字未动（备份导出不受影响）',
     JSON.stringify(z16.db) === JSON.stringify(['a1','a2','a3','a4','c1','c2']), z16.db);

  /* Z19 账单页：下方流水区自己滚，上方日历与日期条不动 */
  await wp.evaluate(() => {
    const mk = i => ({id:'tx' + i, type:'expense', date:'2026-11-08', time:'0' + (i % 10) + ':00',
                      amount:10 + i, from:'微信', fromId:'a2', category:'餐饮', note:''});
    DB.tx = Array.from({length:18}, (_, i) => mk(i));
    persistDB(); setDate('2026-11-08');
    document.getElementById('tabBill').click();
  });
  await wait(300);
  const z19 = await wp.evaluate(() => {
    const f = document.getElementById('flow');
    const c0 = document.querySelector('.cal').getBoundingClientRect().top;
    const d0 = document.getElementById('dateBar').getBoundingClientRect().top;
    const sh = f.scrollHeight, ch = f.clientHeight, ov = getComputedStyle(f).overflowY;
    f.scrollTop = 240;
    const c1 = document.querySelector('.cal').getBoundingClientRect().top;
    const d1 = document.getElementById('dateBar').getBoundingClientRect().top;
    return {ov:ov, sh:sh, ch:ch, cal:[c0, c1], bar:[d0, d1], st:f.scrollTop, win:window.scrollY,
            rows:document.querySelectorAll('.flow-row').length};
  });
  ok('Z19 v1.0.7 账单页整页滚动：流水全量渲染（无内嵌滚动区）、日历与日期条不因滚动错位',
     z19.sh === z19.ch && z19.sh > 791
     && Math.abs(z19.cal[1] - z19.cal[0]) < 0.5 && Math.abs(z19.bar[1] - z19.bar[0]) < 0.5
     && z19.win === 0 && z19.rows === 18, z19);

  /* Z20 触摸路径：合成 pointerType=touch 的长按同样能高亮 */
  await wp.evaluate(() => {
    DB.settings.acctHl = []; persistDB();      /* 先清干净，只验 Z20 自己这一下 */
    document.getElementById('tabAsset').click();
  });
  await wait(260);
  const z20 = await wp.evaluate(async () => {
    const w2 = ms => new Promise(r => setTimeout(r, ms));
    const el = document.querySelectorAll('.asset-list .asset-group')[1].querySelectorAll('.asset-item[data-acct]')[0];
    const r = el.getBoundingClientRect();
    const id = el.dataset.acct;
    const fire = (tgt, type, y, extra) => tgt.dispatchEvent(new PointerEvent(type, Object.assign({
      bubbles:true, cancelable:true, clientX:0, clientY:y,
      pointerId:7, pointerType:'touch', isPrimary:true, button:0, buttons:1
    }, extra || {})));
    fire(el, 'pointerdown', r.top + r.height / 2);
    await w2(640);
    fire(document, 'pointerup', r.top + r.height / 2, {buttons:0});
    await w2(200);
    return {id:id, hl:[...document.querySelectorAll('.asset-item.hl')].map(e => e.dataset.acct),
            store:(DB.settings.acctHl || []).slice(), ghost:!!document.querySelector('.asset-item.dragging')};
  });
  ok('Z20 触摸长按同样可高亮（合成 pointerType=touch），且不再有拖拽残留',
     JSON.stringify(z20.hl) === JSON.stringify([z20.id]) && z20.ghost === false
     && JSON.stringify(z20.store) === JSON.stringify([z20.id]), z20);

  /* Z21 v1.1.3：顶栏下线，账户 / 账本 / 记账三键并入抬头右侧 —— 等宽、固定文案、只用 .on 高亮。
     Z20 的触摸长按会置 HL_SUPPRESS＝当时+500ms 锁住页签切换，先等它过期再切回账单页。 */
  await wait(620);
  await wp.evaluate(() => document.getElementById('tabBill').click());
  await wait(300);
  const z21 = await wp.evaluate(() => [...document.querySelectorAll('#filterBar .fbtn')].map(e => ({
    t:e.textContent.trim(), w:+e.getBoundingClientRect().width.toFixed(2), h:+e.getBoundingClientRect().height.toFixed(2),
    fs:getComputedStyle(e).fontSize, on:e.classList.contains('on'),
    title:e.getAttribute('title') || ''
  })));
  ok('Z21 v1.0.7 抬头三键等宽、高 28px、字号 12px，文案恒为 账户/账本/记账',
     z21.length === 3
     && Math.max(...z21.map(x => x.w)) - Math.min(...z21.map(x => x.w)) < 0.05
     && z21.every(x => x.h === 28 && x.fs === '12px')
     && z21.map(x => x.t).join(',') === '账户,账本,记账', z21);

  /* Z22 v1.2.9：页脚版本行移除 → 面板下边框随 flex 自动下延（账单页 / 资产页都验） */
  const z22measure = () => wp.evaluate(() => {
    const app = document.querySelector('.app'), panel = document.querySelector('.panel');
    const dock = document.querySelector('.bottombar');
    const ar = app.getBoundingClientRect(), pr = panel.getBoundingClientRect(), dr = dock.getBoundingClientRect();
    const appPadB = parseFloat(getComputedStyle(app).paddingBottom);
    const r = v => Math.round(v * 100) / 100;
    return {
      hasVer: !!document.querySelector('.ver'),
      verRules: [...document.querySelectorAll('style')].some(s => /(^|\n)\s*\.ver\s*\{/.test(s.textContent)),
      text: (document.body.innerText.match(/资产管理中枢\s*v\d+\.\d+\.\d+/g) || []),
      gapPanelToAppInnerBottom: r(ar.bottom - appPadB - pr.bottom),
      gapPanelToDock: r(dr.top - pr.bottom),
      panelBottom: r(pr.bottom), flowH: r(document.getElementById('flow').clientHeight),
      appPadB: appPadB, bodyPadB: getComputedStyle(document.body).paddingBottom,
      dayBar: (() => {
        const bar = document.querySelector('.datebar'), d = document.querySelector('#dateLabel');
        const spans = [...document.querySelectorAll('#dayKpi span')];
        if (!spans.length) return null;
        const br = bar.getBoundingClientRect(), dr = d.getBoundingClientRect();
        const rs = spans.map(s => s.getBoundingClientRect());
        return {
          bb: getComputedStyle(bar).borderBottomWidth,
          dateW: getComputedStyle(d).fontWeight, kpiW: getComputedStyle(spans[0]).fontWeight,
          dateFs: getComputedStyle(d).fontSize, kpiFs: getComputedStyle(spans[0]).fontSize,
          gaps: rs.length === 3 ? [+(rs[1].left - rs[0].right).toFixed(1), +(rs[2].left - rs[1].right).toFixed(1)] : [],
          leftGap: +(rs[0].left - dr.right).toFixed(1),
          rightGap: +(br.right - rs[rs.length - 1].right).toFixed(1),
          barH: +br.height.toFixed(1)
        };
      })(),
      tab: (document.querySelector('.tab.active') || {}).textContent
    };
  });
  /* Z20 的长按会设 HL_SUPPRESS（抬手后 500ms 内吞掉 click），先等它过期再切页，
     否则点在「账单」上会被静默拦掉、后面量到的仍是资产页的几何 */
  await wait(620);
  await wp.evaluate(() => document.getElementById('tabBill').click());
  await wait(260);
  const z22bill = await z22measure();
  await wp.evaluate(() => document.getElementById('tabAsset').click());
  await wait(240);
  const z22asset = await z22measure();
  await wp.evaluate(() => document.getElementById('tabBill').click());
  await wait(180);
  ok('Z22 v1.2.9 页脚版本行已移除：无 .ver 节点、无 .ver 规则、正文不再出现「资产管理中枢 vX.Y.Z」',
     !z22bill.hasVer && !z22bill.verRules && z22bill.text.length === 0
     && !z22asset.hasVer && z22asset.text.length === 0, {bill:z22bill, asset:z22asset});
  ok('Z22b 面板收在 .app 内容区下沿：账单页长列表撑满（间隙 0），资产页内容少时自然收短',
     Math.abs(z22bill.gapPanelToAppInnerBottom) < 0.5
     && z22asset.gapPanelToAppInnerBottom >= 0, z22bill);
  ok('Z22c v1.1.0 竖屏 dock 悬浮：账单长列表越过 dock 下方，.app 底部让位 68px，body 底 0',
     z22bill.gapPanelToDock < 0 && z22bill.bodyPadB === '0px'
     && Math.abs(z22bill.appPadB - 68) < 0.01 && Math.abs(z22asset.appPadB - 68) < 0.01, z22bill);
  /* v1.0.13：资产页上下内距 12→10（与卡片间距统一），资产页内容少时 flow 由 371 收为 367。 */
  ok('Z22d 面板几何：账单页长列表撑满（≈1081）/ 资产页内容少时收在 367（v1.1.2 系统字体行高）',
     z22bill.tab === '账单' && z22asset.tab === '资产'
     && z22bill.flowH > 1000 && z22bill.flowH < 1200
     && Math.abs(z22asset.flowH - 367) < 0.6,
     {bill:{tab:z22bill.tab, flow:z22bill.flowH}, asset:{tab:z22asset.tab, flow:z22asset.flowH}});
  /* v1.0.13：三要素改为以右边界为起点向左排（flex-end）——「结余」右端贴住卡片右缘，
     格距两侧相等；左留白不再与右留白对称，故只验「右侧贴边 + 等距」。 */
  ok('AA7b v1.0.13 日期条三要素右对齐：无下分割线、与日期同为 700/12px、结余贴右缘、格距相等',
     !!z22bill.dayBar && z22bill.dayBar.bb === '0px'
     && z22bill.dayBar.kpiW === z22bill.dayBar.dateW && z22bill.dayBar.kpiW === '700'
     && z22bill.dayBar.kpiFs === z22bill.dayBar.dateFs
     && near(z22bill.dayBar.gaps[0], z22bill.dayBar.gaps[1], 0.6)
     && z22bill.dayBar.gaps[0] >= 6 && z22bill.dayBar.gaps[0] <= 16
     && z22bill.dayBar.rightGap < 1 && z22bill.dayBar.leftGap > 8,
     z22bill.dayBar);
  /* v1.0.15：三要素统一「带符号 + 正红负绿」—— 支出按负值（负号绿）、收入按正值（正号红）、
     结余看自身符号；0 值不带符号、不带正负类。日期条与日历卡片（日期切换卡）同一实现。 */
  const AA7c = await wp.evaluate(() => {
    const tok = n => {
      const p = document.createElement('span');
      p.style.color = 'var(' + n + ')';
      document.body.appendChild(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c;
    };
    const grab = sel => [...document.querySelectorAll(sel + ' span')].map(e => {
      const s = getComputedStyle(e);
      return {t: e.textContent, cls: e.className, color: s.color};
    });
    return {pos: tok('--pos'), neg: tok('--neg'),
            month: grab('#monthKpi'), day: grab('#dayKpi')};
  });
  const kpiSignOK = rows => rows.length === 3 && rows.every(r => {
    const m = r.t.match(/^(支出|收入|结余)([+-]?)(\d+\.\d{2})$/);
    if (!m) return false;
    const v = (m[2] === '-' ? -1 : 1) * parseFloat(m[3]);
    if (v > 0 && m[2] !== '+') return false;
    if (v < 0 && m[2] !== '-') return false;
    if (v === 0 && m[2] !== '') return false;
    if (v === 0) return r.cls === '';
    return r.cls === (v > 0 ? 'pos' : 'neg') && r.color === (v > 0 ? AA7c.pos : AA7c.neg);
  });
  ok('AA7c v1.0.15 三要素带符号且正红负绿（日期条 + 日历卡片同一实现，0 值回墨色）',
     kpiSignOK(AA7c.day) && kpiSignOK(AA7c.month), AA7c);

  /* Z23 v1.2.10：dock 底部内距 4→2px —— 三个按钮的下边框到屏幕底边原来留 4px，本版减半为 2px；
     dock 盒高 47→45px，body 让位同步 56→54px，面板↔dock 的 16px 呼吸与按钮尺寸全部不变。 */
  const z23 = await wp.evaluate(() => {
    const dock = document.querySelector('.bottombar');
    const cs = getComputedStyle(dock);
    const btns = [...dock.querySelectorAll('button')];
    const R = v => Math.round(v * 100) / 100;
    const btnBottom = Math.max(...btns.map(e => e.getBoundingClientRect().bottom));
    const dr = dock.getBoundingClientRect();
    return {
      vh: innerHeight,
      gapBtnToVH: R(innerHeight - btnBottom),
      dockH: R(dr.height), dockTop: R(dr.top),
      padTop: cs.paddingTop, padLeft: cs.paddingLeft, padRight: cs.paddingRight, padB: cs.paddingBottom,
      btnH: btns.map(e => R(e.getBoundingClientRect().height)),
      btnW: btns.map(e => R(e.getBoundingClientRect().width)),
      panelBottom: R(document.querySelector('.panel').getBoundingClientRect().bottom),
      bodyPadB: getComputedStyle(document.body).paddingBottom,
      appPadB: getComputedStyle(document.querySelector('.app')).paddingBottom,
      appH: R(document.querySelector('.app').getBoundingClientRect().height),
      bodyClass: document.body.className,
      bodyScrollable: document.documentElement.scrollHeight > innerHeight
    };
  });
  ok('Z23 v1.1.0 竖屏 dock 高 48px、贴视口底部 8px（槽底 = 内衬 3 + 滑块 34 + 内衬 3）',
     Math.abs(z23.dockH - 48) < 0.01 && Math.abs(z23.gapBtnToVH - 8) < 0.6
     && Math.abs(z23.dockTop - (z23.vh - 8 - 48)) < 0.6, z23);
  ok('Z23b 竖屏 dock 四边内衬 3px；四键等宽 × 48px',
     Math.abs(parseFloat(z23.padTop) - 3) < 0.01 && Math.abs(parseFloat(z23.padLeft) - 3) < 0.01
     && Math.abs(parseFloat(z23.padRight) - 3) < 0.01 && Math.abs(parseFloat(z23.padB) - 3) < 0.01
     && z23.btnH.length === 4 && z23.btnH.every(h => h === 48)
     && new Set(z23.btnW).size === 1, z23);

  ok('Z23c v1.1.0 面板自由高度（内容可超一屏），页面可滚动、dock 不占用顶部空间',
     z23.panelBottom > z23.vh && z23.bodyScrollable && z23.dockTop > 600 && z23.dockH === 48,
     z23);
  ok('Z24 v1.1.0 手势条让位：.app 底内距 68px（dock 48 + 离底 8 + 余量 12），dock 之上内容可滚过',
     Math.abs(z23.dockH - 48) < 0.01 && Math.abs(parseFloat(z23.appPadB) - 68) < 0.01
     && z23.bodyPadB === '0px',
     {gap:Math.round((z23.dockTop - z23.panelBottom) * 100) / 100, dockH:z23.dockH, appPadB:z23.appPadB});

  /* ---- Z25 v1.1.7：标签移到第二行首块、无标签放横线占位符、金额列纯金额 -------
     v1.3.5 曾把标签放金额前随金额浮动；v1.1.6 标签移到第二行原时间位；v1.1.7 无标签改横线占位符。 */
  const Z25TX = [
    {id:'a',type:'expense',date:'2026-11-08',time:'10:00',category:'奶茶',note:'示例奶茶店',from:'支付宝',to:'',tag:'示例标签',amount:12.34},
    {id:'b',type:'expense',date:'2026-11-08',time:'10:01',category:'便利店',note:'',from:'微信',to:'',tag:'示例标签',amount:2.00},
    {id:'c',type:'expense',date:'2026-11-08',time:'10:02',category:'水果',note:'示例水果店',from:'示例银行信用卡',to:'',tag:'示例标签',amount:5.00},
    {id:'d',type:'expense',date:'2026-11-08',time:'10:03',category:'便利店',note:'',from:'支付宝',to:'',tag:'',amount:1.00},
    {id:'e',type:'reimburse',date:'2026-11-08',time:'10:04',category:'',note:'手续费-0.04|回款+11',from:'示例银行信用卡',to:'微信',tag:'',amount:0.04}
  ];
  const z25measure = () => wp.evaluate(tx => {
    DB.tx = tx; S.date = '2026-11-08'; S.tab = 'bill'; renderFlow();
    const R = e => e.getBoundingClientRect();
    const rows = [...document.querySelectorAll('.flow-row')];
    const tagged = rows.filter(r => r.querySelector('.line2 .l .piece.tag:not(.holder)'));
    const plain  = rows.filter(r => r.querySelector('.line2 .l .piece.tag.holder'));
    return {
      amtR:  rows.map(r => +R(r.querySelector('.line1 .r')).right.toFixed(2)),
      tagInLine2: tagged.every(r => r.querySelector('.line2 .l .piece.tag')),
      taggedN: tagged.length, plainN: plain.length,
      r2HTML: tagged.map(r => r.querySelector('.line2 .r').outerHTML),
      r2HasTag: tagged.some(r => r.querySelector('.line2 .r.has-tag')),
      noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      noOld: typeof measureTagSlots !== 'function'
        && !getComputedStyle(document.getElementById('flow')).getPropertyValue('--tag-w').trim()
    };
  }, Z25TX);

  await wp.setViewport({width:360, height:791, deviceScaleFactor:1});
  const z25m = await z25measure();
  const rng = a => Math.max.apply(null, a) - Math.min.apply(null, a);
  ok('Z25a v1.1.7 手机档：3 条带标签流水标签均在第二行首块、金额右边缘贴齐（跨度 0）',
     z25m.taggedN === 3 && z25m.tagInLine2 && rng(z25m.amtR) < 0.01 && z25m.noOld, z25m);
  ok('Z25b 第二行右列仅纯账户串（不拆槽），无标签行仍是单串',
     !z25m.r2HasTag && z25m.r2HTML.every(h => h.indexOf('<span class="r" title="账户">') === 0), z25m);
  ok('Z25c 标签在第二行不撑破 360px 视口（无横向溢出）',
     z25m.noOverflow, z25m);

  /* 标签固定在第二行首块：同一标签、金额长短不同时标签左缘不变 */
  const z25float = await wp.evaluate(() => {
    DB.tx = [
      {id:'L',type:'repay',date:S.date,time:'10:00',from:'银行卡',to:'证券',tag:'示例',amount:11000,discount:1000},
      {id:'S',type:'repay',date:S.date,time:'10:01',from:'银行卡',to:'证券',tag:'示例',amount:110,discount:10}
    ]; renderFlow();
    const R = e => e.getBoundingClientRect();
    const tL = R(document.querySelector('[data-id="L"] .line2 .l .piece.tag')).left;
    const tS = R(document.querySelector('[data-id="S"] .line2 .l .piece.tag')).left;
    const aL = document.querySelector('[data-id="L"] .line1 .r .amt').textContent;
    const aS = document.querySelector('[data-id="S"] .line1 .r .amt').textContent;
    return {tL:+tL.toFixed(2), tS:+tS.toFixed(2), aL, aS};
  });
  ok('Z25d v1.1.7 标签固定在第二行首块（left 不随金额变），金额仍自适应长度',
     z25float.aL === '10000→11000' && z25float.aS === '100→110' && Math.abs(z25float.tS - z25float.tL) < 0.01, z25float);

  /* 标签变化的流水行仍可点击打开「修改流水」弹层 */
  const z25click = await wp.evaluate(() => {
    DB.tx = [{id:'z',type:'expense',date:'2026-11-08',time:'10:00',category:'奶茶',
              note:'示例奶茶店',from:'支付宝',to:'',tag:'示例标签',amount:12.34}];
    renderFlow();
    const before = document.querySelectorAll('.sheet.on').length;
    document.querySelector('.flow-row').click();
    return {before, after:document.querySelectorAll('.sheet.on').length,
            title:document.getElementById('sheetTitle').textContent};
  });
  ok('Z25e 带标签行仍可点击打开「修改流水」弹层（事件委托未受结构改动影响）',
     z25click.after > z25click.before && z25click.title === '修改流水', z25click);

  /* 平板档（≥560px，dock 是左侧竖栏）同样要对齐 */
  await wp.setViewport({width:768, height:1024, deviceScaleFactor:1});
  const z25t = await z25measure();
  ok('Z25h 平板 768×1024：金额右边缘零漂移、无横向溢出',
     z25t.taggedN === 3 && rng(z25t.amtR) < 0.01 && z25t.noOverflow && z25t.noOld, z25t);

  /* v1.1.7：真实 DOM 验证无标签行分类回第一行 + 横线占位符 + 字号分层 */
  const z25flat = await wp.evaluate(() => {
    DB.tx = [
      {id:'F',type:'repay',date:S.date,time:'10:00',from:'银行卡',to:'证券',amount:11000,discount:1000},
      {id:'G',type:'income',date:S.date,time:'09:00',to:'银行卡',tag:'工资',amount:8000,noCount:true}
    ]; renderFlow();
    const f = document.querySelector('[data-id="F"]');
    const cat = f.querySelector('.line1 .l .piece.cat');
    const hold = f.querySelector('.line2 .l .piece.tag.holder');
    const grow = document.querySelector('[data-id="G"]');
    const nc = grow.querySelector('.piece.nc'), l2 = grow.querySelector('.line2 .l');
    const tag = grow.querySelector('.line2 .l .piece.tag:not(.holder)');
    return {
      catFS: cat ? getComputedStyle(cat).fontSize : '', catText: cat ? cat.textContent : '',
      holderFound: !!hold, holderLineH: hold ? getComputedStyle(hold.querySelector('i')).height : '',
      tagFS: tag ? getComputedStyle(tag).fontSize : '',
      ncFont: getComputedStyle(nc).fontSize, bodyFont: getComputedStyle(l2).fontSize,
      ncColor: getComputedStyle(nc).color, bodyColor: getComputedStyle(l2).color
    };
  });
  ok('Z25f v1.0.7 无标签行分类 13.5px、标签位放 1px 横线占位符',
     z25flat.catText === '还款' && z25flat.catFS === '13.5px' && z25flat.holderFound && z25flat.holderLineH === '1px', z25flat);
  ok('Z25g v1.0.7 字号分层：标签 11px / 不计入与正文同字号（字色分主次）',
     z25flat.tagFS === '11px'
     && z25flat.ncFont === z25flat.bodyFont, z25flat);

  /* ===== AA) v1.3.8：12 月金额格真实布局 / KPI 不截断 / 末条底边不叠黑边 ===== */
  console.log('\n===== AA) v1.3.8 月份金额格 · KPI · 末条底边 =====');
  const hp = await browser.newPage();
  await hp.setViewport({width:430, height:900});
  await hp.evaluateOnNewDocument(fx => {
    const tx = [];
    for (let mo = 1; mo <= 12; mo++) {
      fx.tx.slice(0, 4).forEach((t, i) => {
        const c = Object.assign({}, t);
        c.id = 'aa' + mo + '_' + i;
        c.date = '2026-' + String(mo).padStart(2, '0') + '-' + String(2 + i * 4).padStart(2, '0');
        c.amount = (mo === 11 && i === 0) ? 20095.3 : 10 + mo;
        if (mo === 11 && i === 3) {   /* 给 11 月补一笔收入，让「收入」切换键有数可看 */
          c.type = 'income'; c.to = c.from; c.toId = c.fromId; c.from = ''; c.fromId = '';
          c.amount = 1336.66;
        }
        tx.push(c);
      });
    }
    localStorage.clear();
    localStorage.setItem('amhub_v100_db', JSON.stringify(Object.assign({}, fx, {tx:tx})));
  }, FIXTURE);
  await hp.evaluateOnNewDocument(SET_HELPERS);
  await hp.goto(HTML, {waitUntil:'load'});
  await wait(250);
  await hp.evaluate(() => { if(S.tab !== 'overview') document.getElementById('tabOv').click(); });
  /* v1.4.0 起三块本年网格直出总览页，不再有 hub 入口卡 / 独立页 / 返回键。
     v1.4.1 在此补量「三块都真的画出 2px 顶边」与竖线 / 页签 / 四框上移的计算样式。 */
  const HV = await hp.evaluate(() => {
    const R = e => e.getBoundingClientRect();
    const blocks = [...document.querySelectorAll('#flow .ov-heat')];
    const cells = [...document.querySelectorAll('#flow .ov-cell')];
    const kpiSpans = sel => [...document.querySelectorAll(sel + ' span')]
      .map(x => ({t:x.textContent, sw:x.scrollWidth, cw:x.clientWidth}));
    const sep = blocks[0].querySelector('.ov-sep');
    const tabA = document.querySelector('.tab.active');
    const tabI = document.querySelector('.tab:not(.active)');
    const bar = document.querySelector('.bottombar');
    const btns = [...bar.querySelectorAll('button')];
    return {
      nBlocks: blocks.length, kinds: blocks.map(b => b.dataset.ovKind),
      titles: blocks.map(b => b.querySelector('.ov-heat-title').textContent),
      borderTop: blocks.map(b => getComputedStyle(b).borderTopWidth),
      borderAll: blocks.map(b => {
        const st = getComputedStyle(b);
        return [st.borderTopWidth,st.borderRightWidth,st.borderBottomWidth,st.borderLeftWidth].join('/');
      }),
      gaps: blocks.slice(1).map((b,i) => +(R(b).top - R(blocks[i]).bottom).toFixed(2)),
      nCells: cells.length,
      mos: cells.slice(0,12).map(c => c.querySelector('.ov-mo').textContent),
      widths: cells.slice(0,12).map(c => +R(c).width.toFixed(1)),
      rowTops: blocks.map(b => [...new Set([...b.querySelectorAll('.ov-cell')].map(c => Math.round(R(c).top)))].length),
      inlineBg: cells.filter(c => c.hasAttribute('style')).length,
      bg: [...new Set(cells.map(c => getComputedStyle(c).backgroundColor))],
      back: !!document.querySelector('[data-ov-back]'),
      toggles: document.querySelectorAll('[data-ov-metric],.ov-metric').length,
      sepFs: getComputedStyle(sep).fontSize, sepColor: getComputedStyle(sep).color,
      titleFs: getComputedStyle(blocks[0].querySelector('.ov-heat-title')).fontSize,
      tabFsA: getComputedStyle(tabA).fontSize, tabFsI: getComputedStyle(tabI).fontSize,
      tabWeightA: getComputedStyle(tabA).fontWeight, tabWeightI: getComputedStyle(tabI).fontWeight,
      tabColorA: getComputedStyle(tabA).color, tabColorI: getComputedStyle(tabI).color,
      btnTop: btns.map(b => getComputedStyle(b).top),
      btnGapToVH: +(innerHeight - Math.max(...btns.map(b => R(b).bottom))).toFixed(2),
      dockH: +R(bar).height.toFixed(2), dockPadB: getComputedStyle(bar).paddingBottom,
      bodyPadB: getComputedStyle(document.body).paddingBottom,
      monthKpi: kpiSpans('#monthKpi'), dayKpi: kpiSpans('#dayKpi'),
      kpiFs: parseFloat(getComputedStyle(document.querySelector('#dayKpi span')).fontSize),
      kpiW: getComputedStyle(document.querySelector('#dayKpi span')).fontWeight,
      dateW: getComputedStyle(document.querySelector('#dateLabel')).fontWeight,
      dayBB: getComputedStyle(document.querySelector('.datebar')).borderBottomWidth,
      kpiGrow: getComputedStyle(document.querySelector('#dayKpi')).flexGrow,
      kpiGap: getComputedStyle(document.querySelector('#dayKpi')).gap,
      panelFs: parseFloat(getComputedStyle(document.querySelector('.panel')).fontSize)
    };
  });
  ok('AA0 三块直出总览：结余 / 收入 / 支出，12 格 × 3 = 36 格，无返回键 / 无切换键',
     HV.nBlocks === 3 && JSON.stringify(HV.kinds) === JSON.stringify(['bal','inc','exp'])
     && JSON.stringify(HV.titles) === JSON.stringify(['本年结余','本年收入','本年支出'])
     && HV.nCells === 36 && HV.back === false && HV.toggles === 0, HV);
  ok('AA1 v1.0.7 三块为面色块：1px 发丝边 + 14px 圆角（墨账：块靠边不靠投影）',
     HV.borderTop.every(w => w === '1px') && HV.borderAll.every(x => x === '1px/1px/1px/1px'), HV.borderAll);
  ok('AA2 块间呼吸位：竖屏压紧到 9px（v1.1.1，宽屏仍 10px），不再 6px 白隙叠线',
     HV.gaps.length === 2 && HV.gaps.every(g => Math.abs(g - 9) < 0.6), HV.gaps);
  ok('AA3 12 个月格严格等宽、每块三列四行（手机档）、无热力深浅',
     HV.mos.join(',') === '1,2,3,4,5,6,7,8,9,10,11,12'
     && HV.rowTops.length === 3 && HV.rowTops.every(n => n >= 1) && HV.widths.every(w => w === HV.widths[0])
     && HV.inlineBg === 0 && HV.bg.length === 1, HV);
  ok('AA4 竖线走 --edge-strong 分隔线色（墨账：1px 细线，字号不影响线条观感）',
     HV.sepColor === 'rgb(194, 201, 214)',
     {sepFs:HV.sepFs, titleFs:HV.titleFs, color:HV.sepColor});
  ok('AA5 v1.1.0 竖屏 dock 四键图标同色（ink #000，不随选中变色），选中只由滑块表达',
     HV.tabFsA === HV.tabFsI && HV.tabColorA === HV.tabColorI
     && HV.tabColorA === 'rgb(0, 0, 0)' && HV.tabColorI === 'rgb(0, 0, 0)'
     && HV.tabWeightA === '700' && HV.tabWeightI === '600',
     {a:[HV.tabFsA,HV.tabColorA,HV.tabWeightA], i:[HV.tabFsI,HV.tabColorI,HV.tabWeightI]});
  ok('AA6 v1.1.0 四键无相对上移（top:0），竖屏 dock 高 48、内衬 3px、body 底 0（让位由 .app 68px 承担）',
     HV.btnTop.every(t => t === '0px')
     && Math.abs(HV.dockH - 48) < 0.05 && Math.abs(parseFloat(HV.dockPadB) - 3) < 0.01 && HV.bodyPadB === '0px', HV);
  /* v1.5.2：三要素不再撑满剩余宽度（三等分会把「支出」贴住日期、「结余」贴住右缘），
     改为按内容取宽（flex-grow 0）+ 左右 auto 居中，格间固定 14px；字重与日期同为 700；
     流水条上方那条分割线（暗色下像白线）已从 .datebar 移除。
     总览页时 .datebar 为 hidden，矩形量不到，真实几何在下面 AA7b（账单页）验。 */
  ok('AA7 v1.5.2 日期条 KPI 与日期同为 12px/700，按内容取宽不再三等分撑满，无下分割线',
     near(HV.kpiFs, 12, 0.02) && HV.kpiW === HV.dateW && HV.kpiW === '700'
     && HV.dayBB === '0px' && HV.kpiGrow === '0' && HV.kpiGap === '14px'
     && HV.monthKpi.every(x => x.sw <= x.cw) && HV.dayKpi.every(x => x.sw <= x.cw),
     {fs:HV.kpiFs, weight:[HV.kpiW, HV.dateW], bb:HV.dayBB, grow:HV.kpiGrow, gap:HV.kpiGap});
  /* v1.4.2：全站小圆弧 —— 量真实计算样式，不只看 CSS 文本。
     必须在切到账单页之前量：总览的三块 / 格网只存在于总览页。 */
  const RD = await hp.evaluate(() => {
    const cs = e => getComputedStyle(e);
    const q = s => document.querySelector(s);
    const blocks = [...document.querySelectorAll('#flow .ov-heat')];
    const cells = [...document.querySelectorAll('#flow .ov-cell')];
    const btns = [...document.querySelectorAll('.bottombar>button')];
    const px = v => parseFloat(v);
    return {
      rTok: cs(document.documentElement).getPropertyValue('--r').trim(),
      rsTok: cs(document.documentElement).getPropertyValue('--r-s').trim(),
      rLg: cs(document.documentElement).getPropertyValue('--r-lg').trim(),
      rMd: cs(document.documentElement).getPropertyValue('--r-md').trim(),
      rSm: cs(document.documentElement).getPropertyValue('--r-sm').trim(),
      panel: cs(q('.panel')).borderTopLeftRadius,
      panelOv: cs(q('.panel')).overflow,
      heat: blocks.map(b => px(cs(b).borderTopLeftRadius)),
      heatCorner: blocks.map(b => [cs(b).borderTopLeftRadius, cs(b).borderTopRightRadius,
                                   cs(b).borderBottomRightRadius, cs(b).borderBottomLeftRadius].join('/')),
      cell: [...new Set(cells.map(c => cs(c).borderTopLeftRadius))],
      bx: px(cs(q('.bx')).borderTopLeftRadius),
      // dock：首块左两角 / 末块右两角有半径，中间接缝必须仍是 0
      btn: btns.map(b => [cs(b).borderTopLeftRadius, cs(b).borderTopRightRadius,
                          cs(b).borderBottomRightRadius, cs(b).borderBottomLeftRadius]),
      // 圆角不能改变几何：三块仍 6px 白隙、dock 盒高 45、按钮 top -6px
      gaps: blocks.slice(1).map((b, i) => +(b.getBoundingClientRect().top - blocks[i].getBoundingClientRect().bottom).toFixed(2)),
      dockH: +q('.bottombar').getBoundingClientRect().height.toFixed(2),
      btnTop: cs(btns[0]).top
    };
  });
  const pxN = v => parseFloat(v);          // Node 侧取数值（页面里的 px 只活在 evaluate 内）
  /* v1.0.0：总览 / 资产 / 账单三页面板全部去外框（radius 0）。
     三态依次切页量 .panel 的左上半径，量完回到总览，不影响后续基于 RD 的断言。 */
  const PR = await hp.evaluate(() => {
    const r = () => parseFloat(getComputedStyle(document.querySelector('.panel')).borderTopLeftRadius);
    const out = {overview:r()};
    document.getElementById('tabAsset').click(); out.asset = r();
    document.getElementById('tabBill').click();   out.bill = r();
    document.getElementById('tabOv').click();     out.back = r();
    return out;
  });
  ok('AB1 v1.0.7 三级半径令牌落到计算样式：--r-lg 18 / --r-md 14 / --r-sm 10px',
     RD.rLg === '18px' && RD.rMd === '14px' && RD.rSm === '10px'
     && RD.rTok === '' && RD.rsTok === '', {lg:RD.rLg, md:RD.rMd, sm:RD.rSm});
  ok('AB2 v1.0.7 三页面板去外框（0px 圆角，纸面直出），本年卡 14px 圆角 + 1px 发丝边',
     PR.overview === 0 && PR.asset === 0 && PR.bill === 0 && PR.back === 0
     && pxN(RD.panel) === 0 && RD.heat.length === 3 && RD.heat.every(v => v === 14)
     && RD.heatCorner.every(s => s === '14px/14px/14px/14px'),
     {panelR:PR, panel:RD.panel, heat:RD.heat, corner:RD.heatCorner, ov:RD.panelOv});
  ok('AB3 顶栏按钮走 --r-sm 10px，月份格仍是直角',
     RD.bx === 10 && RD.cell.length === 1 && pxN(RD.cell[0]) === 0,
     {bx:RD.bx, cell:RD.cell});
  ok('AB4 v1.1.0 竖屏 dock 四键圆角 12px（--ink-r-md），选中由滑块表达',
     RD.btn.length === 4 && RD.btn.every(b => b.join('/') === '12px/12px/12px/12px'), RD.btn);
  ok('AB5 圆角未撬动几何：块间 9px（竖屏压紧档）/ 竖屏 dock 高 48 / 四键 top:0',
     RD.gaps.length === 2 && RD.gaps.every(g => Math.abs(g - 9) < 0.6)
     && Math.abs(RD.dockH - 48) < 0.05 && RD.btnTop === '0px', RD);
  /* 滚到底：末条底边 vs 面板底边，必须留出 >2px 的空隙，不叠成 4px 大黑边 */
  const SC = await hp.evaluate(fx => {
    document.getElementById('tabBill').click();
    const t = [];
    for (let i = 0; i < 30; i++) {
      const c = Object.assign({}, fx.tx[0]);
      c.id = 'aa_scroll_' + i;
      c.date = S.date;
      c.time = String(8 + Math.floor(i / 6)).padStart(2, '0') + ':' + String((i % 6) * 10).padStart(2, '0');
      c.amount = 10 + i;
      t.push(c);
    }
    DB.tx = t; renderAll();
    const f = document.getElementById('flow');
    f.scrollTop = f.scrollHeight;
    const last = document.querySelector('.flow-list .flow-row:last-child');
    const panel = document.querySelector('.panel');
    return {
      border: getComputedStyle(last).borderBottomWidth,
      lastBottom: +last.getBoundingClientRect().bottom.toFixed(1),
      panelInner: +(panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).borderBottomWidth)).toFixed(1),
      listPad: getComputedStyle(document.querySelector('.flow-list')).paddingBottom,
      atBottom: f.scrollTop >= f.scrollHeight - f.clientHeight - 1
    };
  }, FIXTURE);
  const gap = +(SC.panelInner - SC.lastBottom).toFixed(1);
  /* v1.5.0：流水改回卡片后末条自己也是一张卡（四边都有发丝边），
     列表底部留 10px 内距，与面板底边之间保留这段呼吸。 */
  ok('AA8 末条同样成卡（下边框 1px），列表底 10px 内距，与面板底保留 ' + gap + 'px 呼吸',
     SC.atBottom && SC.border === '1px' && parseFloat(SC.listPad) === 10 && Math.abs(gap - 10) < 2,
     Object.assign({}, SC, {gap:gap}));

  /* v1.0.0：账单页（已切过去、已滚到底）量「列表内的控件」圆角。
     徽标 / 日期格是 4px，流水行升级为四边独立边框的卡片、同样 4px 圆角，
     面板已去整页大外框（0px）。 */
  const RB = await hp.evaluate(() => {
    const cs = e => getComputedStyle(e);
    const px = v => parseFloat(v);
    const q = s => document.querySelector(s);
    const rows = [...document.querySelectorAll('.flow-row')];
    return {
      badge: px(cs(q('.badge')).borderTopLeftRadius),
      badgeCorner: [cs(q('.badge')).borderTopLeftRadius, cs(q('.badge')).borderBottomRightRadius].join('/'),
      day: px(cs(q('.day')).borderTopLeftRadius),
      row: [...new Set(rows.map(r => cs(r).borderTopLeftRadius))],
      rowHasRadius: rows.some(r => ['borderTopLeftRadius','borderTopRightRadius',
        'borderBottomLeftRadius','borderBottomRightRadius']
        .some(k => px(cs(r)[k]) > 0)),
      panel: px(cs(q('.panel')).borderTopLeftRadius),
      list: cs(q('.flow-list')).borderTopLeftRadius
    };
  });
  ok('AB6 v1.5.0 账单页徽标 8px、日期格 9px、流水行 12px 圆角卡片、面板 0px',
     RB.badge === 8 && RB.badgeCorner === '8px/8px' && RB.day === 9
     && RB.row.length === 1 && pxN(RB.row[0]) === 12 && RB.rowHasRadius === true
     && RB.panel === 0, RB);
  /* v1.4.3：顶栏六格（前五格等宽）+ 总览金额带正负号 —— 真实 Chrome 量计算样式 */
  await hp.evaluate(() => document.getElementById('tabOv').click());   // AB6 量完账单页停在那里，先切回总览
  await wait(350);
  const TB = await hp.evaluate(() => {
    const R = e => e.getBoundingClientRect();
    const cells = [...document.querySelectorAll('.ov-val')];
    const cards = [...document.querySelectorAll('.ov-cards')].map(g =>
      [...g.querySelectorAll('.card')].map(c =>
        c.querySelector('.lab').textContent + '=' + c.querySelector('.val').textContent));
    return {
      hasTopbar: !!document.querySelector('.topbar'),
      topbarRules: [...document.querySelectorAll('style')].some(t => /(^|\n)\s*\.topbar\s*\{/.test(t.textContent)),
      dockIds: [...document.querySelectorAll('.bottombar>button')].map(b => b.id),
      oldBtns: ['btnSettings','btnBackup','btnRestore','btnTheme','btnAddAccount']
        .filter(id => document.getElementById(id)),
      appTop: +R(document.querySelector('.app')).top.toFixed(2),
      appPT: parseFloat(getComputedStyle(document.querySelector('.app')).paddingTop) || 0,
      topbarH: +R(document.querySelector('.topbar')).height.toFixed(2),
      pageOverX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      panelTop: +R(document.querySelector('.panel')).top.toFixed(2),
      cards: cards,
      sums: [...document.querySelectorAll('.ov-heat-sum')].map(e => e.textContent.trim()),
      cellSigns: [...new Set(cells.map(c => c.textContent.trim()[0]))],
      cellBad: cells.filter(c => {
        const v = c.textContent.trim();
        return !(v === '0.00' || v[0] === '+' || v[0] === '-');
      }).length,
      cellN: cells.length,
      cellEllipsis: cells.filter(c => c.scrollWidth > c.clientWidth + 1).length,
      wide: cells.map(c => c.textContent.trim()).sort((a, b) => b.length - a.length)[0],
      kpi: document.getElementById('monthKpi').textContent
    };
  });
  ok('AC1 v1.0.7 顶栏回归：DOM 有 .topbar 节点、样式表有 .topbar 规则（品牌 + 四键一行）',
     TB.hasTopbar === true && TB.topbarRules === true, {node:TB.hasTopbar, rule:TB.topbarRules});
  ok('AC2 旧顶栏五键全数移除，入口归到 dock 四项（总览 / 记账 / 资产 / 设置）',
     TB.oldBtns.length === 0 && TB.dockIds.join(',') === 'tabOv,tabBill,tabAsset,tabSet',
     {old:TB.oldBtns, dock:TB.dockIds});
  ok('AC3 顶栏移除后总览页仍无横向溢出（内容列不超出视口）',
     TB.pageOverX <= 0, TB.pageOverX);
  ok('AC4 v1.4.3 本月三卡带号（非 0 必带 +/-，支出取负）、资产三卡不加号（余额性质）',
     (() => {
       const CV = TB.cards.map(g => g.map(x => x.split('=')[1]));
       const sg = v => v === '0.00' || v[0] === '+' || v[0] === '-';
       return CV.length === 2
         && CV[1].length === 3 && CV[1].every(sg)
         && CV[0].length === 3 && CV[0].every(v => /^[+\-\d]/.test(v));
     })(), TB.cards);
  ok('AC5 v1.4.3 三块合计与 36 个月份格：非 0 必带 +/-，0 仍是 0.00，无一被省略号截断',
     TB.sums.length === 3 && TB.sums.every(v => v === '0.00' || v[0] === '+' || v[0] === '-')
     && TB.sums.some(v => v !== '0.00')
     && TB.cellN === 36 && TB.cellBad === 0 && TB.cellEllipsis === 0,
     {sums:TB.sums, signs:TB.cellSigns, bad:TB.cellBad, ell:TB.cellEllipsis, wide:TB.wide});
  ok('AC6 v1.1.1 顶栏占位正确：面板顶 = .app 顶 + .app 内距 0 + 顶栏高（状态栏 --sat 在顶栏内）',
     Math.abs(TB.panelTop - (TB.appTop + TB.appPT + TB.topbarH)) < 0.01, TB);
  await hp.close();

  await wp.close();

  await pq.close();
  await browser.close();
  console.log(`\n========== ${pass} PASS / ${fail} FAIL ==========`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
