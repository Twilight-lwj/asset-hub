/* APK 内嵌页面真跑冒烟：从【本版 APK】抽出 assets/index.html，用假 AmhubAndroid 模拟 WebView。
   运行时按 __dirname 向上找当版 APK 自行解包，归档形态也能复跑。
   断言标签里的 vX.Y.Z 是「该规则由哪一版引入」的溯源标记，不是当前版本号。 */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
function pickApk() {
  const dist = path.resolve(__dirname, '..', '发行版');
  const key = f => { const m = f.match(/发行版([\d.]+)\.apk$/); return m ? m[1].split('.').map(Number) : [0]; };
  const list = fs.existsSync(dist) ? fs.readdirSync(dist).filter(f => f.endsWith('.apk')) : [];
  if (!list.length) throw new Error('发行版/ 内没有 APK，先跑 src/android/build-apk.py');
  list.sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; });
  return path.join(dist, list[list.length - 1]);
}
const APK = pickApk();
/* 版本断言不写死：直接从包名解析（如 资产管理中枢-发行版1.0.11.apk），与 build-apk.py 的 VERSION_NAME 同源 */
const APK_VER = (path.basename(APK).match(/(\d+\.\d+\.\d+)\.apk$/) || [])[1] || '';
function apkPage() {
  const buf = fs.readFileSync(APK);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效 APK: ' + APK);
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('central directory 损坏');
    const method = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20);
    const nlen = buf.readUInt16LE(off + 28), xlen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32);
    const name = buf.toString('utf8', off + 46, off + 46 + nlen);
    const loff = buf.readUInt32LE(off + 42);
    const ln = buf.readUInt16LE(loff + 26), lx = buf.readUInt16LE(loff + 28);
    const start = loff + 30 + ln + lx;
    if (name === 'assets/index.html') {
      const raw = buf.slice(start, start + csize);
      const data = method === 0 ? raw : zlib.inflateRawSync(raw);
      const out = path.join(os.tmpdir(), 'amhub_apk_page.html');
      fs.writeFileSync(out, data);
      return 'file://' + out;
    }
    off += 46 + nlen + xlen + clen;
  }
  throw new Error('APK 缺 assets/index.html');
}
const PAGE = apkPage();
let pass = 0, fail = 0;
const ok = (n, c, e) => { if(c){pass++;console.log('PASS  '+n);} else {fail++;console.log('FAIL  '+n+(e!==undefined?'  → '+JSON.stringify(e):''));} };

(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new',
    args:['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files']});
  const p = await b.newPage();
  await p.setViewport({width:470, height:1000});
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.evaluateOnNewDocument(() => {
    window.__bars = []; window.__ns = []; window.__export = null;
    window.AmhubAndroid = {
      setSystemBars:(c,l)=>window.__bars.push([c,l]),
      nsRequest:function(){ window.__ns.push([...arguments]); },
      exportBackup:(n,j)=>{ window.__export={name:n,len:j.length}; },
      toast:()=>{}, quitApp:()=>{}
    };
  });
  await p.goto(PAGE, {waitUntil:'load'});
  await p.evaluate(() => { try{localStorage.clear();}catch(e){} });
  await p.reload({waitUntil:'load'});

  const A = await p.evaluate(() => ({
    app:!!document.querySelector('.app'), ver:document.querySelector('.app').dataset.version,
    db:typeof DB === 'object' && Array.isArray(DB.tx), native:!!AMHUB_NATIVE,
    bars:window.__bars, tx:DB.tx.length, accounts:DB.accounts.length
  }));
  ok('A1 内嵌页启动、DB 就绪，版本戳与包名同源（v' + APK_VER + '）', A.app && A.db && A.ver === APK_VER, A);
  ok('A2 捕获到原生桥 AMHUB_NATIVE', A.native === true, A);
  ok('A3 出厂无内置数据', A.tx === 0 && A.accounts === 0, A);
  /* 资产中枢默认白天（--paper #ffffff）：系统栏不透明白 + 深色图标，杜绝系统动态取色 */
  ok('A4 系统栏默认白天且不透明（#ffffffff + 深色图标，杜绝动态取色）',
     A.bars.length >= 1 && A.bars.every(b => /^#ff[0-9a-f]{6}$/.test(b[0])) && A.bars[0][1] === true, A.bars);
  const A5 = await p.evaluate(async () => {
    window.__bars.length = 0;
    document.getElementById('btnAdd').click();
    await new Promise(r => setTimeout(r, 700));
    document.getElementById('sheetClose').click();
    await new Promise(r => setTimeout(r, 700));
    return {n:window.__bars.length, uniq:[...new Set(window.__bars.map(x=>x.join('|')))]};
  });
  ok('A5 弹层开关重复刷系统栏（含延迟重试），颜色不跳变', A5.n >= 8 && A5.uniq.length === 1 && A5.uniq[0] === '#ffffffff|true', A5);
  /* v1.1.0：竖屏手机（<560px）页签改为底部悬浮 Inkline dock（栏高 48 / 内衬 3 / 滑块 34 / 每格 72 / 图标 22） */
  const A6 = await p.evaluate(() => {
    const cs = e => getComputedStyle(e);
    const tok = v => { const d = document.createElement('div'); d.style.background = 'var(' + v + ')';
      document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
    const R = v => Math.round(v * 100) / 100;
    const bar = document.querySelector('.bottombar'), bs = cs(bar), dr = bar.getBoundingClientRect();
    const btns = [...bar.querySelectorAll('button')];
    const pill = bar.querySelector('.ink-dock-pill');
    const pr = pill.getBoundingClientRect();
    const ico = btns[0].querySelector('.dock-ico'), txt = btns[0].querySelector('.dock-txt');
    return {border:bs.borderTopWidth, radius:bs.borderTopLeftRadius, pad:bs.padding, gap:bs.gap,
            bg:bs.backgroundColor, shadow:bs.boxShadow, pos:bs.position,
            bottom:R(innerHeight - dr.bottom), dockLeft:R(dr.left), dockW:R(dr.width),
            btnBg:btns.map(e => cs(e).backgroundColor),
            h:btns.map(e => R(e.getBoundingClientRect().height)),
            w:btns.map(e => R(e.getBoundingClientRect().width)),
            btnRadius:btns.map(e => cs(e).borderTopLeftRadius),
            iconColor:ico ? cs(ico).color : null, iconW:ico ? R(ico.getBoundingClientRect().width) : 0,
            txtDisp:txt ? cs(txt).display : null,
            pill:{disp:cs(pill).display, w:R(pr.width), h:R(pr.height), bg:cs(pill).backgroundColor,
                  radius:cs(pill).borderTopLeftRadius, left:R(pr.left - dr.left)},
            sel:bar.getAttribute('data-sel'),
            tokBg:tok('--ink-dock-solid-bg'), tokPill:tok('--ink-dock-solid-pill'), tokIcon:tok('--ink-dock-solid-icon'),
            n:btns.length};
  });
  ok('A6 v1.1.0 竖屏悬浮 dock：胶囊 48 高/内衬 3/999px、离底 8、宽 294 居中；四键 72×48 透明底、图标 22px 黑色、文字隐藏；滑块 48×34 白色居首格',
     A6.n === 4 && A6.pos === 'fixed' && A6.border === '0px' && A6.radius === '999px'
     && A6.pad === '3px' && A6.gap === '0px' && A6.bg === A6.tokBg
     && /4px 6px/.test(A6.shadow) && A6.bottom === 8 && A6.dockW === 294 && A6.dockLeft === 88
     && A6.h.every(h => h === 48) && A6.w.every(w => w === 72)
     && A6.btnRadius.every(r => r === '12px') && A6.btnBg.every(c => c === 'rgba(0, 0, 0, 0)')
     && A6.iconColor === A6.tokIcon && A6.iconColor === 'rgb(0, 0, 0)' && A6.iconW === 22
     && A6.txtDisp === 'none' && A6.sel === 'overview'
     && A6.pill.disp === 'block' && A6.pill.w === 48 && A6.pill.h === 34
     && A6.pill.bg === A6.tokPill && A6.pill.bg === 'rgb(255, 255, 255)'
     && A6.pill.radius === '999px' && A6.pill.left === 15, A6);

  // v1.1.3：备份 / 恢复 / 明暗 / 新增账户 全部收进设置整页（顶栏已下线）
  const B = await p.evaluate(async () => {
    window.__export = null;
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="backup"]').click();
    await new Promise(r => setTimeout(r, 80));
    return {exported:window.__export,
            bak:JSON.parse(localStorage.getItem('amhub_v100_autobackup') || 'null')};
  });
  ok('B1 设置页「备份」零弹窗：不调 SAF 导出桥，静默写固定备份区',
     !B.exported && B.bak && B.bak.name.startsWith('资产管理中枢_备份_') && B.bak.json.length > 100,
     {exported:B.exported, name:B.bak && B.bak.name, len:B.bak && B.bak.json.length});
  const C = await p.evaluate(() => ({
    on:S.tab === 'settings' && document.getElementById('settings').classList.contains('on'),
    io:document.querySelectorAll('#settingsBody [data-io]').length,
    ns:document.querySelectorAll('#settingsBody [data-ns]').length
  }));
  ok('C1 「设置」整页切换且功能齐全（io 3 / ns 2）', C.on && C.io === 3 && C.ns === 2, C);
  await p.evaluate(() => document.getElementById('tabBill').click());
  await p.evaluate(() => document.getElementById('btnAdd').click());
  const D = await p.evaluate(() => document.getElementById('sheet').classList.contains('on'));
  ok('D1 抬头「记账」键打开记账弹层', D === true, D);
  await p.evaluate(() => {
    document.getElementById('sheetClose').click();
    document.getElementById('tabAsset').click();
  });
  const E = await p.evaluate(() => ({
    asset:!!document.querySelector('#assetSummary'),
    dock:getComputedStyle(document.querySelector('.bottombar')).position,
    sel:document.getElementById('inkDock').getAttribute('data-sel'),
    dockW:+document.querySelector('.bottombar').getBoundingClientRect().width.toFixed(1),
    panelW:document.querySelector('#cal').closest('.panel').getBoundingClientRect().width
  }));
  ok('E1 v1.1.0 页签「资产」切换正常：竖屏 dock 仍悬浮（fixed、宽 294 居中），滑块索引落到资产',
     E.asset && E.dock === 'fixed' && E.sel === 'asset' && E.dockW === 294 && E.dockW < E.panelW, E);

  // 坚果云：点「备份」应产生 8 参原生请求
  await p.evaluate(() => {
    document.getElementById('tabSet').click();
    document.getElementById('nsUser').value = 'u@example.com';
    document.getElementById('nsPass').value = 'app-pass';
    document.querySelector('#settingsBody [data-ns="save"]').click();
    window.__ns.length = 0;
    document.querySelector('#settingsBody [data-set="backup"]').click();
  });
  await new Promise(r=>setTimeout(r,120));
  const F = await p.evaluate(() => ({
    calls:window.__ns.length,
    argc:window.__ns[0] ? window.__ns[0].length : 0,
    path:window.__ns[0] ? window.__ns[0][4] : '',
    stored:JSON.parse(localStorage.getItem('amhub_v100_nutstore')||'{}').user
  }));
  ok('F1 「备份」触发原生 nsRequest 8 参', F.calls >= 1 && F.argc === 8, F);
  ok('F2 原生 path 为 资产管理中枢/backup.json', F.path === '资产管理中枢/backup.json', F);
  ok('F3 配置写入本机 localStorage', F.stored === 'u@example.com', F);

  // file:// 下 localStorage 持久化（APK WebView 同理）
  await p.evaluate(() => {
    document.querySelector('#settingsBody [data-set="acct-asset"]').click();
    document.getElementById('aName').value = 'APK测试账户';
    document.getElementById('aBalance').value = '88.50';
    document.getElementById('aSave').click();
  });
  await p.reload({waitUntil:'load'});
  const G = await p.evaluate(() => ({n:DB.accounts.length, name:DB.accounts[0] && DB.accounts[0].name, bal:DB.accounts[0] && balanceOf(DB.accounts[0])}));
  ok('G1 刷新后新增账户仍在（WebView 存储可用）', G.n === 1 && G.name === 'APK测试账户' && G.bal === 88.5, G);
  ok('G2 全程无致命运行时错误', errors.length === 0, errors);

  // v1.1.5 起：备份双写 + 「恢复」来源选择框（v1.1.3 移到设置整页，APK 内嵌页真跑）
  const H1 = await p.evaluate(async () => {
    window.__ns.length = 0; window.__export = null;
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="backup"]').click();
    await new Promise(r => setTimeout(r, 80));
    return {bak:!!localStorage.getItem('amhub_v100_autobackup'),
            exportCalled:!!window.__export,
            methods:window.__ns.map(x => x[1]),
            argc:window.__ns[0] ? window.__ns[0].length : 0,
            path:window.__ns[0] ? window.__ns[0][4] : ''};
  });
  ok('H1 设置页「备份」固定备份区 + 云端原生 PUT，不调 SAF 桥',
     H1.bak && !H1.exportCalled && H1.methods.includes('PUT') && H1.argc === 8, H1);
  ok('H2 双写云端 path 为 资产管理中枢/backup.json', H1.path === '资产管理中枢/backup.json', H1.path);
  const H2 = await p.evaluate(() => {
    document.querySelector('#settingsBody [data-set="restore"]').click();
    return {on:document.getElementById('restoreSheet').classList.contains('on'),
            opts:[...document.querySelectorAll('#restoreBtns [data-restore]')].map(x => x.textContent.trim())};
  });
  ok('H3 设置页「恢复」弹出「本地备份 | 云端备份」选择框',
     H2.on && JSON.stringify(H2.opts) === '["本地备份","云端备份"]', H2);
  const H3 = await p.evaluate(() => {
    localStorage.removeItem('amhub_v100_autobackup');
    let clicks = 0;
    const f = document.getElementById('importFile');
    const rec = () => clicks++;
    f.addEventListener('click', rec);
    document.querySelector('[data-restore="local"]').click();
    f.removeEventListener('click', rec);
    return {clicks, closed:!document.getElementById('restoreSheet').classList.contains('on')};
  });
  ok('H4 无自动备份时选「本地备份」关闭选择框并回退文件选择器', H3.closed && H3.clicks === 1, H3);
  const H4 = await p.evaluate(async () => {
    window.__ns.length = 0;
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="restore"]').click();
    document.querySelector('[data-restore="cloud"]').click();
    await new Promise(r => setTimeout(r, 80));
    return {methods:window.__ns.map(x => x[1]),
            closed:!document.getElementById('restoreSheet').classList.contains('on')};
  });
  ok('H5 选「云端备份」关闭选择框并发起原生 GET', H4.methods.includes('GET') && H4.closed, H4);


  // v1.1.6 起：明暗切换 + 系统栏颜色同步 + 固定备份区闭环（APK 内嵌页真跑）
  // v1.4.5：无记忆时默认深色；以下 I/J/K 断言沿用「切到黑夜 → 回白天」的方向语义，
  // 故段首显式置回亮色并持久化，使起点确定（点击 btnTheme 才会切到黑夜）。
  await p.evaluate(() => window.applyTheme(false, true));
  const I1 = await p.evaluate(() => {
    window.__bars.length = 0;
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="night"]').click();
    return {theme:document.documentElement.getAttribute('data-theme'),
            bg:getComputedStyle(document.documentElement).backgroundColor,
            key:localStorage.getItem('amhub_v100_theme'),
            bars:window.__bars.slice(-1)[0]};
  });
  ok('I1 设置页「黑夜模式」：暗色变量 + 持久化（键 night）+ 系统栏不透明黑 + 浅图标',
     I1.theme === 'dark' && I1.bg === 'rgb(0, 0, 0)' && I1.key === 'night'
     && I1.bars && I1.bars[0] === '#ff000000' && I1.bars[1] === false, I1);
  const I2 = await p.evaluate(() => {
    window.__bars.length = 0;
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="day"]').click();
    return {theme:document.documentElement.getAttribute('data-theme'),
            bars:window.__bars.slice(-1)[0]};
  });
  ok('I2 再点「白天模式」，系统栏回到不透明白 + 深图标（v1.1.4 修复保留）',
     I2.theme === null && I2.bars && I2.bars[0] === '#ffffffff' && I2.bars[1] === true, I2);
  const I3 = await p.evaluate(() => {
    window.__export = null;
    DB.tx.push({id:'i1',type:'expense',date:'2026-11-10',time:'10:00',amount:7.5,from:'微信'});
    persistDB(); renderAll();
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="backup"]').click();
    const saved = DB.tx.length;
    applyDB({version:'1.2.8',accounts:[],categories:{},tags:{},tx:[],settings:{},meta:{},
             accountTypes:[{id:'asset',name:'资产账户',mode:'asset'},{id:'credit',name:'信贷账户',mode:'credit'}]});
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="restore"]').click();
    document.querySelector('[data-restore="local"]').click();
    return {saved, after:DB.tx.length, exportCalled:!!window.__export,
            toast:document.getElementById('toast').textContent};
  });
  ok('I3 固定备份区闭环：设置页「备份」不弹窗，「恢复」从固定区读回',
     I3.saved >= 1 && I3.after === I3.saved && !I3.exportCalled
     && /已从本地备份恢复/.test(I3.toast), I3);
  /* ===== J) v1.1.7 起：紧凑选项弹层（APK 内嵌页，带原生桥） ===== */
  const J1 = await p.evaluate(() => {
    DB.accounts = [{id:'j1',name:'微信',kind:'asset',balance:0},
                   {id:'j2',name:'建设银行',kind:'asset',balance:0}];
    persistDB(); renderAll();
    document.getElementById('tabBill').click();
    document.getElementById('btnAdd').click();
    document.querySelector('.sel-hit[data-sel="fFrom"]').click();
    const sh = document.getElementById('pickerSheet');
    const rows = [...document.querySelectorAll('.picker-row')];
    const r0 = rows[0] && rows[0].getBoundingClientRect();
    return {on:sh.classList.contains('on'), rows:rows.length,
            rowH:r0 ? +r0.height.toFixed(1) : 0,
            sheetH:+sh.getBoundingClientRect().height.toFixed(1),
            vh:window.innerHeight, title:document.getElementById('pickerTitle').textContent};
  });
  ok('J1 内嵌页点「支出账户」走网页紧凑弹层（选项行高 44px、列表最高 46vh、整体 < 半屏）',
     J1.on && J1.rows === 3 && J1.rowH === 44 && J1.sheetH < J1.vh * 0.5
     && J1.title === '支出账户', J1);
  const J2 = await p.evaluate(() => {
    [...document.querySelectorAll('.picker-row')].find(x => x.textContent === '建设银行').click();
    return {value:document.getElementById('fFrom').value,
            closed:!document.getElementById('pickerSheet').classList.contains('on'),
            bars:window.__bars.slice(-1)[0]};
  });
  ok('J2 选中写回并关闭；系统栏仍为不透明明确色（v1.1.4 修复零回退）',
     J2.value === '建设银行' && J2.closed && J2.bars
     && J2.bars[0] === '#ffffffff' && J2.bars[1] === true, J2);
  const J3 = await p.evaluate(() => {
    document.querySelector('.sel-hit[data-sel="fFrom"]').click();
    const before = document.getElementById('pickerSheet').classList.contains('on');
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    return {before, pickerClosed:!document.getElementById('pickerSheet').classList.contains('on'),
            addStillOpen:S_ADD.open};
  });
  ok('J3 Escape 只关选择器，不误关底层记账弹层（层级语义正确）',
     J3.before && J3.pickerClosed && J3.addStillOpen, J3);
  /* ===== K) v1.1.8 纯色主题（v1.1.9 沿用） / v1.1.9 dock 黑边（内嵌页 + 原生桥） ===== */
  const kProbe = () => p.evaluate(() => {
    const probe = sel => {
      const el = document.querySelector(sel);
      if(!el) return null;
      const st = getComputedStyle(el);
      return {bg:st.backgroundColor, color:st.color, border:st.borderTopColor, weight:st.fontWeight};
    };
    const tok = v => { const d = document.createElement('div'); d.style.background = 'var(' + v + ')';
      document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const dock = document.querySelector('.bottombar');
    const pill = dock.querySelector('.ink-dock-pill');
    const tabs = [...dock.querySelectorAll('button')];
    const actIdx = tabs.findIndex(b => b.classList.contains('active'));
    const pcs = getComputedStyle(pill), dcs = getComputedStyle(dock);
    const pm = new DOMMatrixReadOnly(pcs.transform);
    const actIco = actIdx >= 0 ? tabs[actIdx].querySelector('.dock-ico') : null;
    return {theme:document.documentElement.getAttribute('data-theme'),
            btn:probe('#settingsBody .bx.cur'),
            idle:probe('#settingsBody [data-set="' + (dark ? 'day' : 'night') + '"]'),
            day:probe('.day.sel'), tab:probe('.tab.active'),
            actIdx, dockBg:dcs.backgroundColor, dockShadow:dcs.boxShadow,
            pillBg:pcs.backgroundColor, pillH:+pill.getBoundingClientRect().height.toFixed(1),
            pillX:Math.round(pm.m41), tabIconColor:actIco ? getComputedStyle(actIco).color : null,
            tokDockBg:tok('--ink-dock-solid-bg'), tokDockPill:tok('--ink-dock-solid-pill'),
            tokDockIcon:tok('--ink-dock-solid-icon'),
            surface:tok('--surface'), ink:tok('--ink'), edge:tok('--edge'),
            accent:tok('--accent'), accentSoft:tok('--accent-soft'), onAccent:tok('--on-accent'),
            meta:document.querySelector('meta[name="theme-color"]').getAttribute('content'),
            bars:window.__bars.slice(-1)[0]};
  });
  const settle = () => new Promise(r => setTimeout(r, 320));  // 令牌切换有 .15s 过渡，等收敛再取色
  await p.evaluate(() => {
    document.querySelectorAll('.sheet.on').forEach(x => x.classList.remove('on'));
    document.querySelectorAll('.sheet-mask.on, .picker-mask.on').forEach(x => x.classList.remove('on'));
    if(!document.querySelector('.day.sel')){
      const b = document.querySelector('.day[data-day]');
      if(b) b.click();
    }
    if(!document.querySelector('.tab.active')) document.getElementById('tabBill').click();
  });
  await settle();
  const K1 = await kProbe();
  ok('K1 v1.1.0 白天：dock 浅灰栏 + 白色滑块，选中键透明底黑色图标（选中只由滑块表达），明暗未选键面色 + ink 字 + 发丝边，系统栏不透明白',
     K1.theme === null
     && K1.idle && K1.idle.color === K1.ink && K1.idle.border !== 'rgba(0, 0, 0, 0)'
     && K1.btn && K1.btn.bg === K1.accent && K1.btn.color === K1.onAccent
     && K1.day && K1.day.bg === K1.accent && K1.day.color === K1.onAccent && K1.day.weight === '700'
     && K1.tab && K1.tab.bg === 'rgba(0, 0, 0, 0)' && K1.tab.color === K1.tokDockIcon && K1.tab.weight === '700'
     && K1.dockBg === K1.tokDockBg && K1.dockBg === 'rgb(223, 227, 235)' && /4px 6px/.test(K1.dockShadow)
     && K1.pillBg === K1.tokDockPill && K1.pillBg === 'rgb(255, 255, 255)' && K1.pillH === 34
     && K1.tabIconColor === 'rgb(0, 0, 0)' && K1.actIdx >= 0 && K1.pillX === K1.actIdx * 72
     && K1.bars && K1.bars[0] === '#ffffffff' && K1.meta === '#ffffff', K1);
  const K2 = await p.evaluate(() => {
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="night"]').click();
    document.getElementById('tabBill').click();
    return true;
  });
  await settle();
  const K2p = await kProbe();
  ok('K2 v1.1.0 夜晚：dock 深灰栏 + 黑滑块、图标转白，选中键仍透明底；系统栏不透明黑、meta 同步',
     K2 && K2p.theme === 'dark'
     && K2p.btn && K2p.btn.bg === K2p.accent && K2p.btn.color === K2p.onAccent
     && K2p.idle && K2p.idle.color === K2p.ink && K2p.idle.border !== 'rgba(0, 0, 0, 0)'
     && K2p.day && K2p.day.bg === K2p.accent && K2p.day.color === K2p.onAccent && K2p.day.weight === '700'
     && K2p.tab && K2p.tab.bg === 'rgba(0, 0, 0, 0)' && K2p.tab.color === K2p.tokDockIcon && K2p.tab.weight === '700'
     && K2p.dockBg === K2p.tokDockBg && K2p.dockBg === 'rgb(46, 46, 46)'
     && K2p.pillBg === K2p.tokDockPill && K2p.pillBg === 'rgb(0, 0, 0)' && K2p.pillH === 34
     && K2p.tabIconColor === 'rgb(255, 255, 255)' && K2p.pillX === K2p.actIdx * 72
     && K2p.bars && K2p.bars[0] === '#ff000000' && K2p.meta === '#000000', K2p);
  const K3 = await p.evaluate(() => {
    document.getElementById('tabSet').click();
    document.querySelector('#settingsBody [data-set="day"]').click();
    document.getElementById('tabBill').click();
    return true;
  });
  await settle();
  const K3p = await kProbe();
  ok('K3 v1.1.0 切回白天无残留：dock / 滑块 / 图标令牌全部复位（系统栏回 #ffffffff）',
     K3 && K3p.theme === null
     && K3p.idle.color === K3p.ink && K3p.idle.border !== 'rgba(0, 0, 0, 0)'
     && K3p.day.bg === K3p.accent && K3p.day.color === K3p.onAccent
     && K3p.tab.bg === 'rgba(0, 0, 0, 0)' && K3p.tab.color === 'rgb(0, 0, 0)'
     && K3p.dockBg === 'rgb(223, 227, 235)' && K3p.pillBg === 'rgb(255, 255, 255)'
     && K3p.bars && K3p.bars[0] === '#ffffffff', K3p);
  const K4 = await p.evaluate(() => {
    const bar = document.querySelector('.bottombar');
    const act = document.querySelector('.tab.active');
    const bs = getComputedStyle(bar), as = getComputedStyle(act);
    const af = getComputedStyle(act, '::after'), bf = getComputedStyle(bar, '::before');
    const pill = bar.querySelector('.ink-dock-pill'), ps = getComputedStyle(pill);
    const pr = pill.getBoundingClientRect(), br = bar.getBoundingClientRect();
    const actIdx = [...bar.querySelectorAll('button')].findIndex(b => b.classList.contains('active'));
    const tok = v => { const d = document.createElement('div'); d.style.background = 'var(' + v + ')';
      document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
    return {barShadow:bs.boxShadow, barBorder:bs.borderTopWidth, barRadius:bs.borderTopLeftRadius,
            barPad:bs.padding, barGap:bs.gap, barBg:bs.backgroundColor, barEdge:bs.borderTopColor,
            actShadow:as.boxShadow, actBorder:as.borderBottomWidth, actRadius:as.borderTopLeftRadius,
            actBg:as.backgroundColor, actColor:as.color, actWeight:as.fontWeight, actIdx,
            pillW:+pr.width.toFixed(1), pillH:+pr.height.toFixed(1),
            pillLeft:+(pr.left - br.left).toFixed(1), pillBg:ps.backgroundColor, pillRadius:ps.borderTopLeftRadius,
            afterContent:af.content, beforeContent:bf.content,
            surface:tok('--surface'), edge:tok('--edge'), accentSoft:tok('--accent-soft'), accent:tok('--accent')};
  });
  ok('K4 v1.1.0 dock 几何：999px 胶囊 + 内衬 3px + 0 间距 + 卡片投影；滑块 48×34 白底 999px 圆角随选中格位移，选中键透明底 12px 按压圆角图标不变色',
     /4px 6px/.test(K4.barShadow) && K4.barBorder === '0px' && K4.barRadius === '999px'
     && K4.barPad === '3px' && K4.barGap === '0px' && K4.barBg === 'rgb(223, 227, 235)'
     && K4.actShadow === 'none' && K4.actBorder === '0px' && K4.actRadius === '12px'
     && K4.actBg === 'rgba(0, 0, 0, 0)' && K4.actColor === 'rgb(0, 0, 0)' && K4.actWeight === '700'
     && K4.pillW === 48 && K4.pillH === 34 && K4.pillRadius === '999px'
     && K4.pillBg === 'rgb(255, 255, 255)' && Math.abs(K4.pillLeft - (15 + K4.actIdx * 72)) < 0.6
     && K4.afterContent === 'none' && K4.beforeContent === 'none', K4);
  /* ===== K5) v1.2.0 三处反色高亮归一（APK 内嵌页） ===== */
  const K5 = await p.evaluate(() => {
    const rules = [...document.styleSheets[0].cssRules].map(r => (r.cssText || '').replace(/\s*\{/, '{'));
    const find = s => rules.find(t => t.trim().startsWith(s + '{')) || '';
    return {
      typeRule:find('.type-row button.active'),
      curRule:find('.picker-row.cur'),
      onRule:find('.set-btns .bx.on'),
      pressRule:find('.picker-row:active'),
      darkPressRule:find('html[data-theme="dark"] .picker-row:active'),
      badgeCss:rules.filter(t => t.indexOf('[data-type=') >= 0).join(' ')
    };
  });
  ok('K5 v1.1.4 选中态走令牌：类型主色实心 / 选项淡底主色 / 清空警示淡底，按压 --surface-3，暗色只覆盖令牌；流水徽标按类型着色',
     /background:\s*var\(--accent\)/.test(K5.typeRule)
     && /color:\s*var\(--on-accent\)/.test(K5.typeRule)
     && /font-weight:\s*700/.test(K5.typeRule)
     && /background:\s*var\(--accent-soft\)/.test(K5.curRule)
     && /color:\s*var\(--accent\)/.test(K5.curRule)
     && /font-weight:\s*700/.test(K5.curRule)
     && /background:\s*var\(--warn-soft\)/.test(K5.onRule)
     && /color:\s*var\(--warn\)/.test(K5.onRule)
     && /font-weight:\s*700/.test(K5.onRule)
     && /background:\s*var\(--surface-3\)/.test(K5.pressRule)
     && K5.darkPressRule === ''
     && K5.badgeCss.includes('--pos-soft') && K5.badgeCss.includes('--violet-soft')
     && K5.badgeCss.includes('--gold-soft') && K5.badgeCss.includes('--blue-soft')
     && K5.badgeCss.includes('--neg-soft') && K5.badgeCss.includes('color: var(--pos)'), K5);
  /* ===== K6) v1.2.1 平板等比适配（APK 内嵌页 CSSOM + 真实视口） ===== */
  const K6 = await p.evaluate(() => {
    const rules = [...document.styleSheets[0].cssRules];
    const media = rules.find(r => /@media\s*\(min-width:\s*560px\)/.test(r.cssText || ''));
    return {has:!!media, text:media ? media.cssText : ''};
  });
  // CSSOM cssText 会把 clamp() 的逗号后补空格（2.45vw, 31px），先归一化再比对
  const K6norm = K6.text.replace(/\s+/g, '');
  /* v5：宽屏字号 14~17px / 内容列 560~940px / 控件 28px；左侧竖栏已下线（无 --rail-w），弹层居中 */
  ok('K6 v5 >=560px 断点：字号 14~17px / 内容列 560~940px / 控件 28px / 居中对话框，无侧栏变量',
     K6.has && K6norm.includes('clamp(14px,1.5vw,17px)')
     && K6norm.includes('--pad-w:clamp(560px,calc(100vw-200px),940px)')
     && K6norm.includes('--ctl-h:28px') && !K6norm.includes('--rail-w')
     && K6norm.includes('max-width:min(600px,92vw)'),
     {has:K6.has, head:K6.text.slice(0,160)});
  await p.setViewport({width:900, height:1200});
  await new Promise(r => setTimeout(r, 240));
  const K6b = await p.evaluate(() => {
    const R = s => { const r = document.querySelector(s).getBoundingClientRect();
      return {w:+r.width.toFixed(1), h:+r.height.toFixed(1), left:+r.left.toFixed(1),
              top:+r.top.toFixed(1), right:+r.right.toFixed(1)}; };
    const b = getComputedStyle(document.body);
    return {vw:document.documentElement.clientWidth, vh:document.documentElement.clientHeight,
            sw:document.documentElement.scrollWidth,
            fs:parseFloat(b.fontSize), bodyPad:[b.paddingTop, b.paddingRight, b.paddingBottom, b.paddingLeft],
            app:R('.app'), dock:R('.bottombar'),
            flexDir:getComputedStyle(document.querySelector('.bottombar')).flexDirection,
            dockRadius:getComputedStyle(document.querySelector('.bottombar')).borderTopLeftRadius};
  });
  /* v5：body 内距 14/18/0/18（上下不等是故意的——底部整页滚动不腾位），内容列左右等距居中 */
  ok('K6b v5 900px 宽屏：内容列 700px 居中（左右留白相等），body 内距 14/18/0/18，字号 14px、无横向溢出',
     K6b.app.w / K6b.vw >= 0.60
     && K6b.bodyPad.join('/') === '14px/18px/0px/18px'
     && Math.abs(K6b.app.left - (K6b.vw - K6b.app.right)) < 1.5
     && K6b.fs === 14 && K6b.sw <= K6b.vw, K6b);
  /* ===== K7) v1.2.5 手机端上移 + 平板 dock 左侧竖栏（APK 内嵌页） ===== */
  // 900px 命中平板断点：body padding 被 em 值覆盖，4px/112px 固定值须切回 360px 手机视口验证
  const K7 = await p.evaluate(() => {
    const bar = document.querySelector('.bottombar'), cs = getComputedStyle(bar);
    return {
      dockW:+bar.getBoundingClientRect().width.toFixed(1),
      dockLeft:+bar.getBoundingClientRect().left.toFixed(1),
      borderRight:cs.borderRightWidth, borderTop:cs.borderTopWidth,
      radius:cs.borderTopLeftRadius, pad:cs.padding, gap:cs.gap,
      bodyPadLeft:getComputedStyle(document.body).paddingLeft,
      vw:document.documentElement.clientWidth
    };
  });
  ok('K7a v5 900px 页签条在顶栏右端（static、无边框无内距），body 左内距 18px',
     K7.dockLeft > K7.vw / 2 && K7.borderRight === '0px' && K7.borderTop === '0px'
     && K7.pad === '0px' && K7.gap === '6px' && K7.bodyPadLeft === '18px', K7);
  await p.setViewport({width:360, height:791});
  await new Promise(r => setTimeout(r, 240));
  const K7b = await p.evaluate(() => {
    const bar = document.querySelector('.bottombar'), sheet = document.getElementById('sheet');
    const sc = getComputedStyle(sheet);
    return {
      padTop:getComputedStyle(document.body).paddingTop,
      padBottom:getComputedStyle(document.body).paddingBottom,
      appPT:getComputedStyle(document.querySelector('.app')).paddingTop,
      dockW:+bar.getBoundingClientRect().width.toFixed(1),
      dockLeft:+bar.getBoundingClientRect().left.toFixed(1),
      dockBottom:+(innerHeight - bar.getBoundingClientRect().bottom).toFixed(1),
      dockPad:getComputedStyle(bar).padding,
      sheet:{pos:sc.position, bottom:sc.bottom, tr:sc.borderTopLeftRadius,
             br:sc.borderBottomLeftRadius, vis:sc.visibility},
      vw:document.documentElement.clientWidth
    };
  });
  ok('K7b v1.1.1 360px 竖屏手机：body 上下内距 0 / 左右 10px，.app 顶 0（状态栏 --sat 归顶栏），dock 悬浮居中（宽 294、内衬 3、离底 8）；弹层为贴底 bottom sheet',
     K7b.padTop === '0px' && K7b.padBottom === '0px' && K7b.appPT === '0px'
     && K7b.dockW === 294 && K7b.dockLeft === 33 && K7b.dockPad === '3px' && K7b.dockBottom === 8
     && K7b.sheet.pos === 'fixed' && K7b.sheet.bottom === '0px'
     && K7b.sheet.tr === '20px' && K7b.sheet.br === '0px' && K7b.sheet.vis === 'hidden', K7b);
  /* ===== K8) v1.2.5：平板竖屏贴顶 + 弹层垂直居中（APK 内嵌页） ===== */
  await p.setViewport({width:768, height:1024});
  await new Promise(r => setTimeout(r, 260));
  const K8 = await p.evaluate(() => {
    /* UI 重构：竖屏贴顶特判已删，顶部留白只来自 body 的 14px；侧栏是四边发丝边的悬浮胶囊 */
    const app = document.querySelector('.app');
    const bar = document.querySelector('.bottombar');
    return {bodyPT:getComputedStyle(document.body).paddingTop,
            appPT:getComputedStyle(app).paddingTop,
            appTop:+app.getBoundingClientRect().top.toFixed(2),
            railW:+bar.getBoundingClientRect().width.toFixed(1),
            railLeft:+bar.getBoundingClientRect().left.toFixed(1),
            railRight:getComputedStyle(bar).borderRightWidth,
            portrait:document.documentElement.outerHTML.indexOf('@media (orientation:portrait){') >= 0};
  });
  ok('K8 v1.1.0 768px 平板竖屏（≥560px）不命中 dock 媒体查询：顶部留白只来自 body 14px，页签条在顶栏右侧无发丝边',
     K8.bodyPT === '14px' && K8.appPT === '0px' && K8.appTop === 14
     && K8.railW < 260 && K8.railLeft > 300 && K8.railRight === '0px' && !K8.portrait, K8);
  await p.click('#btnAdd');
  await new Promise(r => setTimeout(r, 460));
  const K8s = await p.evaluate(() => {
    const e = document.getElementById('sheet'); const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return {top:+r.top.toFixed(2), bottom:+r.bottom.toFixed(2), vh:document.documentElement.clientHeight,
            bb:cs.borderBottomWidth, bbc:cs.borderBottomColor, btc:cs.borderTopColor};
  });
  ok('K8b 宽屏记账弹层为居中对话框（上下留白相等、上边框 1px 发丝边）',
     Math.abs(K8s.top - (K8s.vh - K8s.bottom)) < 2 && K8s.btc === 'rgb(212, 217, 226)', K8s);
  await p.evaluate(() => document.getElementById('sheetClose').click());
  await new Promise(r => setTimeout(r, 240));
  /* ===== K9) v1.2.6：内容区字号分级 --fs-c（APK 内嵌页） ===== */
  const K9 = await p.evaluate(() => {
    const f = s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize);
    return {fs:parseFloat(getComputedStyle(document.body).fontSize), rail:f('.bottombar>button'),
            month:f('.month-label'),
            kpi:f('.kpi span'), day:f('.date-label'), sheet:f('.sheet-head'), numpad:f('.numpad button')};
  });
  /* UI 重构：宽屏 --fs=clamp(16px,1.6vw,19px)，768px 取下限 16；各级字号以 em 相对正文分级 */
  const k9r = (a, r) => Math.abs(a / K9.fs - r) < 0.002;
  ok('K9 v5 768px：正文 14px（月标题 18 / 日期 15 / KPI 12 / 弹层 15 / 键盘 17 / 页签 12）',
     K9.fs === 14 && K9.rail === 12 && K9.month === 18 && K9.kpi === 12
     && K9.day === 15 && K9.sheet === 15 && K9.numpad === 17, K9);
  await p.setViewport({width:360, height:791});
  await new Promise(r => setTimeout(r, 260));
  const K9b = await p.evaluate(() => {
    const f = s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize);
    const ico = document.querySelector('.bottombar .dock-ico');
    return {fs:parseFloat(getComputedStyle(document.body).fontSize), rail:f('.bottombar>button'),
            iconW:ico ? +ico.getBoundingClientRect().width.toFixed(1) : 0,
            month:f('.month-label'), day:f('.date-label')};
  });
  ok('K9b v1.1.0 360px：正文 12px（月 16 / 日期 12），dock 键文字隐藏（font-size 0）、图标 22px',
     K9b.fs === 12 && K9b.rail === 0 && K9b.iconW === 22 && K9b.month === 16 && K9b.day === 12, K9b);
  /* ===== K10) v1.2.7：记账页四类选项按字数排序 ===== */
  const KDB = {version:'1.2.8',
    accounts:[{id:'a1',name:'招商银行储蓄卡',kind:'asset',opening:900},
              {id:'a2',name:'微信',kind:'asset',opening:200},
              {id:'a3',name:'支付宝余额宝',kind:'asset',opening:300},
              {id:'a4',name:'现金',kind:'asset',opening:50},
              {id:'c1',name:'中信信用卡',kind:'credit',opening:-300,limit:5000},
              {id:'c2',name:'花呗',kind:'credit',opening:-100,limit:2000}],
    categories:{expense:['餐饮','宠物','交通费','日用','数码电器'],income:[],transfer:[],repay:[],reimburse:[]},
    tags:{expense:['出差','报销','聚会AA'],income:[],transfer:[],repay:[],reimburse:[]},
    tx:[],settings:{},meta:{},
    accountTypes:[{id:'asset',name:'资产账户',mode:'asset'},{id:'credit',name:'信贷账户',mode:'credit'}]};
  await p.evaluate(d => { applyDB(d); openSheet(); }, KDB);
  await new Promise(r => setTimeout(r, 220));
  const K10 = await p.evaluate(() => {
    const val = id => [...document.getElementById(id).options].map(o => o.value);
    const asc = a => a.slice(1).map(v => [...v].length).every((x,i,arr) => i === 0 || arr[i-1] <= x);
    return {cat:val('fCategory'), tag:val('fTag'), from:val('fFrom'), to:val('fTo'),
            ok:['fCategory','fTag','fFrom','fTo'].every(id => asc(val(id)))};
  });
  ok('K10 内嵌页四类选项按字数由少到多（空项仍在最前）',
     K10.ok && JSON.stringify(K10.cat) === JSON.stringify(['','餐饮','宠物','日用','交通费','数码电器'])
     && JSON.stringify(K10.tag) === JSON.stringify(['','出差','报销','聚会AA'])
     && JSON.stringify(K10.from) === JSON.stringify(['','微信','现金','花呗','中信信用卡','支付宝余额宝','招商银行储蓄卡']), K10);

  /* ===== K11) v1.2.8：资产页长按高亮（真实指针事件）+ 拖拽已下线 ===== */
  await p.evaluate(() => { closeSheet(); document.getElementById('tabAsset').click(); });
  await new Promise(r => setTimeout(r, 320));
  const kAt = (g, i) => p.evaluate((gg, n) => {
    const els = [...document.querySelectorAll('.asset-list .asset-group')[gg].querySelectorAll('.asset-item[data-acct]')];
    const r = els[n].getBoundingClientRect();
    return {id:els[n].dataset.acct, x:r.left + r.width/2, y:r.top + r.height/2};
  }, g, i);
  const k0 = await kAt(0, 0);
  await p.mouse.move(k0.x, k0.y);
  await p.mouse.down();
  await new Promise(r => setTimeout(r, 640));
  const kHold = await p.evaluate(() => ({d:!!document.querySelector('.asset-item.dragging'), ph:!!document.querySelector('.asset-ph')}));
  await p.mouse.up();
  await new Promise(r => setTimeout(r, 320));
  const K11 = await p.evaluate(() => ({
    order:[...document.querySelectorAll('.asset-list .asset-group')[0].querySelectorAll('.asset-item[data-acct]')].map(e => e.dataset.acct),
    hl:[...document.querySelectorAll('.asset-item.hl')].map(e => e.dataset.acct),
    bg:(() => { const e = document.querySelector('.asset-item.hl'); return e ? getComputedStyle(e).backgroundColor : ''; })(),
    shadow:(() => { const e = document.querySelector('.asset-item.hl'); return e ? getComputedStyle(e).boxShadow : ''; })(),
    store:(DB.settings.acctHl || []).slice(),
    stored:((JSON.parse(localStorage.getItem('amhub_v100_db') || '{}').settings || {}).acctHl || []).slice(),
    acct:document.getElementById('acctSheet').classList.contains('on')
  }));
  ok('K11 v5 内嵌页长按 → 主色淡底 + 左侧主色竖条高亮并落盘（不再有拖拽态、不误弹修改账户；顺序：现金 50 → 微信 200 → 支付宝余额宝 300 → 招商银行储蓄卡 900）',
     !kHold.d && !kHold.ph && !K11.acct && K11.bg === 'rgb(233, 235, 250)'
     && K11.shadow.indexOf('63, 73, 173') >= 0 && K11.shadow.indexOf('inset') >= 0
     && JSON.stringify(K11.hl) === JSON.stringify([k0.id])
     && JSON.stringify(K11.store) === JSON.stringify([k0.id])
     && JSON.stringify(K11.stored) === JSON.stringify([k0.id])
     && JSON.stringify(K11.order) === JSON.stringify(['a4','a2','a3','a1']), {hold:kHold, got:K11});

  /* 长按「资产」清除全部高亮（APK 内嵌页同一套手势） */
  const kTab = await p.evaluate(() => { const r = document.getElementById('tabAsset').getBoundingClientRect(); return {x:r.left + r.width/2, y:r.top + r.height/2}; });
  await p.mouse.move(kTab.x, kTab.y);
  await p.mouse.down();
  await new Promise(r => setTimeout(r, 640));
  await p.mouse.up();
  await new Promise(r => setTimeout(r, 320));
  const K11b = await p.evaluate(() => ({
    hl:document.querySelectorAll('.asset-item.hl').length,
    store:(DB.settings.acctHl || []).length,
    tab:document.getElementById('tabAsset').classList.contains('active')
  }));
  ok('K11b 内嵌页长按「资产」清除全部高亮（并保持停在资产页）',
     K11b.hl === 0 && K11b.store === 0 && K11b.tab === true, K11b);

  /* ===== K12) v1.2.9：页脚版本行移除，面板底边直落到 .app 内容区下沿 ===== */
  const K12 = await p.evaluate(() => {
    const app = document.querySelector('.app'), panel = document.querySelector('.panel');
    const ar = app.getBoundingClientRect(), pr = panel.getBoundingClientRect();
    const appPadB = parseFloat(getComputedStyle(app).paddingBottom);
    return {
      hasVer: !!document.querySelector('.ver'),
      verRules: [...document.querySelectorAll('style')].some(s => /(^|\n)\s*\.ver\s*\{/.test(s.textContent)),
      text: (document.body.innerText.match(/资产管理中枢\s*v\d+\.\d+\.\d+/g) || []),
      gap: Math.round((ar.bottom - appPadB - pr.bottom) * 100) / 100,
      appPadB: appPadB
    };
  });
  ok('K12 v1.1.0 内嵌页无页脚版本行（无 .ver 节点 / 无 .ver 规则 / 正文无「资产管理中枢 vX.Y.Z」），.app 底部留 68px 给悬浮 dock',
     !K12.hasVer && !K12.verRules && K12.text.length === 0
     && Math.abs(K12.appPadB - 68) < 0.6, K12);

  /* ===== K13) v1.1.0 竖屏 Inkline dock：离底 8px 悬浮胶囊（盒高 48 / 内衬 3 / 滑块 34 / 每格 72） ===== */
  await p.setViewport({width:360, height:791});
  await new Promise(r => setTimeout(r, 240));
  const K13 = await p.evaluate(() => {
    const dock = document.querySelector('.bottombar');
    const cs = getComputedStyle(dock);
    const btns = [...dock.querySelectorAll('button')];
    const pill = dock.querySelector('.ink-dock-pill');
    const R = v => Math.round(v * 100) / 100;
    const btnBottom = Math.max(...btns.map(e => e.getBoundingClientRect().bottom));
    const dr = dock.getBoundingClientRect(), pr = pill.getBoundingClientRect();
    return {
      vh: innerHeight, gapBtnToVH: R(innerHeight - btnBottom),
      dockH: R(dr.height), dockTop: R(dr.top), dockBottom: R(dr.bottom),
      dockLeft: R(dr.left), dockW: R(dr.width),
      padTop: cs.paddingTop, padLeft: cs.paddingLeft, padB: cs.paddingBottom,
      gap: cs.gap, radius: cs.borderTopLeftRadius,
      btnH: btns.map(e => R(e.getBoundingClientRect().height)),
      btnW: btns.map(e => R(e.getBoundingClientRect().width)),
      btnRadius: btns.map(e => getComputedStyle(e).borderTopLeftRadius),
      pillW: R(pr.width), pillH: R(pr.height), pillLeft: R(pr.left - dr.left),
      actIdx: btns.findIndex(b => b.classList.contains('active')),
      panelBottom: R(document.querySelector('.panel').getBoundingClientRect().bottom)
    };
  });
  ok('K13 v1.1.0 竖屏 dock 离底 8px 悬浮：盒高 48px、内衬 3px、999px 胶囊、宽 294 居中',
     K13.dockH === 48 && K13.padTop === '3px' && K13.padB === '3px'
     && K13.dockBottom === K13.vh - 8 && K13.gapBtnToVH === 8
     && K13.dockW === 294 && K13.dockLeft === 33
     && K13.radius === '999px' && K13.gap === '0px', K13);
  ok('K13b v1.1.0 dock 四键等宽 72px、高 48px、12px 按压圆角；滑块 48×34 随选中格位移；面板在 dock 上方不重叠',
     K13.btnH.length === 4 && K13.btnH.every(h => h === 48)
     && new Set(K13.btnW).size === 1 && K13.btnW.every(w => w === 72)
     && K13.btnRadius.every(r => r === '12px')
     && K13.pillW === 48 && K13.pillH === 34
     && Math.abs(K13.pillLeft - (15 + K13.actIdx * 72)) < 0.6
     && K13.panelBottom <= K13.dockTop, K13);

  /* ---- K14 v1.3.1：产物内嵌页的标签列对齐（不只是源码，APK 里也要生效） ---- */
  const K14 = await p.evaluate(() => {
    const tx = [
      {id:'a',type:'expense',date:'2026-11-08',time:'10:00',category:'奶茶',note:'示例奶茶店',from:'支付宝',to:'',tag:'示例标签',amount:12.34},
      {id:'b',type:'expense',date:'2026-11-08',time:'10:01',category:'便利店',note:'',from:'微信',to:'',tag:'示例标签',amount:2.00},
      {id:'c',type:'expense',date:'2026-11-08',time:'10:02',category:'水果',note:'示例水果店',from:'示例银行信用卡',to:'',tag:'示例标签',amount:5.00},
      {id:'d',type:'expense',date:'2026-11-08',time:'10:03',category:'便利店',note:'',from:'支付宝',to:'',tag:'',amount:1.00}
    ];
    DB.tx = tx; S.date = '2026-11-08'; S.tab = 'bill'; renderFlow();
    const R = e => e.getBoundingClientRect();
    const rows = [...document.querySelectorAll('.flow-row')];
    const tagged = rows.filter(r => r.querySelector('.line2 .l .piece.tag:not(.holder)'));
    const plain  = rows.filter(r => r.querySelector('.line2 .l .piece.tag.holder'));
    const src = document.documentElement.outerHTML;
    return {
      amtR: rows.map(r => +R(r.querySelector('.line1 .r')).right.toFixed(2)),
      tagInLine2: tagged.every(r => !!r.querySelector('.line2 .l .piece.tag')),
      taggedN: tagged.length, plainN: plain.length,
      r2HTML: tagged.map(r => r.querySelector('.line2 .r').outerHTML),
      r2HasTag: tagged.some(r => r.querySelector('.line2 .r.has-tag')),
      /* v1.1.2：金额按符号带 pos/neg 类，连续串由源码里的 amtCls 拼出。 */
      hasNewCss: src.indexOf('.line2 .l .piece.tag{display:inline-block;max-width:calc(4em + 12px);') >= 0
        && src.indexOf('const tagPill = t.tag ? piece(t.tag, ') >= 0,
      hasV117Css: src.indexOf('.line2 .l .piece.tag.holder{color:var(--muted);') >= 0
        && src.indexOf('.line1 .l .piece.cat{flex:0 0 auto;font-weight:600;font-size:11.5px}') >= 0
        && src.indexOf('.line1 .r .amt{font-weight:700;font-size:11.5px;') >= 0
        && src.indexOf('.line2 .l{font-size:10.5px;color:var(--muted)}') >= 0
        && src.indexOf('.line2 .r{font-size:11.5px;color:var(--muted)}') >= 0,
      noOldCss: !/grid-template-columns:var\(--tag-w/.test(src)
        && !/\.line2 \.r\.has-tag/.test(src) && !/class="acct"/.test(src)
        && typeof measureTagSlots !== 'function'
    };
  });
  const krng = a => Math.max.apply(null, a) - Math.min.apply(null, a);
  ok('K14 内嵌页含 v1.1.7 标签高亮限四字 CSS，两槽机制 / 测量函数零残留',
     K14.hasNewCss && K14.noOldCss, K14);
  ok('K14b 内嵌页真实 DOM：3 条带标签流水的标签均在第二行首块、金额右边缘零漂移',
     K14.taggedN === 3 && K14.tagInLine2 && krng(K14.amtR) < 0.01, K14);
  ok('K14c UI重构 内嵌页含无标签横线占位 + 分类金额标签账户11.5px + 优惠备注10.5px CSS',
     K14.hasV117Css, K14);
  ok('K14c 内嵌页第二行仅纯账户串（不再拆槽），无标签行仍是 v1.3.0 单串',
     K14.plainN === 1 && !K14.r2HasTag
     && K14.r2HTML.every(h => h.indexOf('<span class="r" title="账户">') === 0), K14);


  /* ===== K15) v1.4.1：APK 内嵌页三块直出 + 顶边 / 竖线 / 页签 / 四框上移 + 末条底边 / KPI ===== */
  const K15 = await p.evaluate(() => {
    document.getElementById('tabOv').click();
    const src = document.documentElement.outerHTML;
    const R = e => e.getBoundingClientRect();
    const st = e => getComputedStyle(e);
    const blocks = [...document.querySelectorAll('#flow .ov-heat')];
    const cells = [...document.querySelectorAll('#flow .ov-cell')];
    const sep = blocks[0].querySelector('.ov-sep');
    const tabA = document.querySelector('.tab.active'), tabI = document.querySelector('.tab:not(.active)');
    const bar = document.querySelector('.bottombar'), btns = [...bar.querySelectorAll('button')];

    /* v1.4.1：总览侧所有节点的量测必须在切到账单页之前完成——切页后它们脱离 #flow，
       getComputedStyle 会返回空串、getBoundingClientRect 会归零。先缓存成局部量。 */
    const nBlocks = blocks.length, kinds = blocks.map(b => b.dataset.ovKind),
      titles = blocks.map(b => b.querySelector('.ov-heat-title').textContent);
    const borderTop = blocks.map(b => st(b).borderTopWidth);
    const gaps = blocks.slice(1).map((b, i) => +(R(b).top - R(blocks[i]).bottom).toFixed(2));
    const heatRadius = blocks.map(b => st(b).borderTopLeftRadius);
    const heatBg = st(blocks[0]).backgroundColor;
    const cellBorder = st(cells[0]).borderTopWidth, cellColor = st(cells[0]).borderTopColor;
    const nCells = cells.length,
      labels = cells.slice(0, 12).map(c => c.querySelector('.ov-mo').textContent),
      entries = document.querySelectorAll('.ov-entry,[data-ov-back],[data-ov-page]').length;
    const sepFs = st(sep).fontSize, sepColor = st(sep).color,
      titleFs = st(blocks[0].querySelector('.ov-heat-title')).fontSize;
    const tabW = st(tabA).fontWeight, tabWI = st(tabI).fontWeight,
      tabFs = st(tabA).fontSize, tabFsI = st(tabI).fontSize;
    const btnTop = btns.map(b => st(b).top),
      btnGap = +(innerHeight - Math.max(...btns.map(b => R(b).bottom))).toFixed(2),
      dockH = +R(bar).height.toFixed(2), dockPadB = st(bar).paddingBottom;

    document.getElementById('tabBill').click();       // 再切账单，量末条底边 / KPI
    const last = document.querySelector('.flow-list .flow-row:last-child');
    const rows = [...document.querySelectorAll('.flow-list .flow-row')];
    return {
      src: src,
      nBlocks, kinds, titles, borderTop, gaps, nCells, labels, entries,
      heatRadius, heatBg, cellBorder, cellColor,
      sepFs, sepColor, titleFs, tabW, tabWI, tabFs, tabFsI,
      btnTop, btnGap, dockH, dockPadB,
      lastBorder: last ? st(last).borderBottomWidth : null,
      sepBefore: rows.length > 1 ? getComputedStyle(rows[1], '::before').height : null,
      rowRadius: rows.length ? st(rows[0]).borderTopLeftRadius : null,
      rowBg: rows.length ? st(rows[0]).backgroundColor : null,
      hasSepRule: src.indexOf('.flow-row + .flow-row::before{content:none}') >= 0,
      hasListCss: src.indexOf('.flow-list{display:flex;flex-direction:column;gap:6px;padding:4px 0 10px}') >= 0,
      kpiFs: parseFloat(st(document.querySelector('#dayKpi')).fontSize),
      panelFs: parseFloat(st(document.querySelector('.panel')).fontSize)
    };
  });
  ok('v5 流水条为独立卡片（12px 圆角 + 面色底 + 1px 发丝边 + 6px 行距），行间伪元素分隔线已下线',
     (K15.lastBorder === null || K15.lastBorder === '0px' || K15.lastBorder === '1px')
     && K15.hasSepRule && (K15.sepBefore === null || K15.sepBefore === '0px' || K15.sepBefore === 'auto')
     && K15.rowRadius === '12px' && K15.rowBg !== 'rgba(0, 0, 0, 0)'
     && K15.hasListCss, {last:K15.lastBorder, sep:K15.sepBefore, rule:K15.hasSepRule, list:K15.hasListCss, r:K15.rowRadius, bg:K15.rowBg});
  /* v1.1.2：KPI 与标题同行，基准 .78em；本段视口 360px 命中 ≤380px 再缩到 .72em。 */
  ok('K15b UI重构 KPI 基准 78%、极窄屏 ≤380px 降到 72%（--fs-c 分级保留）',
     Math.abs(K15.kpiFs / K15.panelFs - 0.72) < 0.01
     && K15.src.indexOf('@media (max-width:380px){') >= 0
     && K15.src.indexOf('.kpi,.datebar .kpi{font-size:.72em}') >= 0,
     {kpi:K15.kpiFs, panel:K15.panelFs});
  ok('K15c APK 内嵌页：三块直出（结余 / 收入 / 支出）12 格 × 3 = 36 格，入口卡 / 返回键零残留',
     K15.nBlocks === 3 && JSON.stringify(K15.kinds) === JSON.stringify(['bal','inc','exp'])
     && JSON.stringify(K15.titles) === JSON.stringify(['本年结余','本年收入','本年支出'])
     && K15.nCells === 36 && K15.entries === 0
     && K15.labels.join(',') === '1,2,3,4,5,6,7,8,9,10,11,12'
     && K15.src.indexOf('<span>分类支出</span>') < 0, K15);
  ok('v5 三块本年卡：14px 圆角 + --surface 底 + 1px 发丝边，块间 9px（竖屏压紧档），格子 1px --edge 网格线',
     K15.borderTop.every(w => w === '1px') && K15.gaps.length === 2
     && K15.gaps.every(g => Math.abs(g - 9) < 0.6)
     && K15.heatRadius.every(r => r === '14px') && K15.heatBg === 'rgb(238, 240, 244)'
     && K15.cellBorder === '1px' && K15.cellColor === 'rgb(212, 217, 226)',
     {tops:K15.borderTop, gaps:K15.gaps, radius:K15.heatRadius, bg:K15.heatBg, cell:[K15.cellBorder,K15.cellColor]});
  ok('v5 竖线走 --edge-strong、标题 11.5px；选中页签 700 / 未选 600，字号一致',
     K15.sepColor === 'rgb(194, 201, 214)' && K15.titleFs === '11.5px'
     && K15.tabW === '700' && K15.tabWI === '600' && K15.tabFs === K15.tabFsI,
     {sep:[K15.sepFs,K15.sepColor], title:K15.titleFs, tab:[K15.tabW,K15.tabWI]});
  ok('v1.1.0 竖屏 dock 无旧 top:-6px 偏移，盒高 48px、内衬 3px、离底 8px',
     K15.btnTop.every(t => t === 'auto' || t === '0px')
     && K15.src.indexOf('top:-6px') < 0
     && K15.dockH === 48 && K15.dockPadB === '3px' && K15.btnGap === 8, K15);
  ok('K15g 6 列网格、本年格已取消、无深浅、月份格不可点',
     K15.src.indexOf('grid-template-columns:repeat(6,minmax(0,1fr))') >= 0
     && K15.src.indexOf('ov-year') < 0
     && K15.src.indexOf('data-ov-month') < 0 && K15.src.indexOf('--heat') < 0, K15.nCells);
  ok('K15h v1.1.4 宽屏单行月份样式已进 APK 内嵌页（≥900px 12 列），手机仍 4 列三行',
     K15.src.indexOf('@media (min-width:900px){') >= 0
     && K15.src.indexOf('grid-template-columns:repeat(12,minmax(0,1fr))') >= 0
     && K15.src.indexOf('.ov-cell:nth-child(12n){border-right:0}') >= 0
     && K15.src.indexOf('grid-template-columns:repeat(4,minmax(0,1fr))') >= 0);

  /* ===== K16) UI 重构：v1.1.3 三级圆角 15/12/10px，三页面板统一面色卡片 ===== */
  const K16 = await p.evaluate(() => {
    document.getElementById('tabOv').click();
    const cs = e => getComputedStyle(e);
    const px = v => parseFloat(v);
    const q = s => document.querySelector(s);
    const blocks = [...document.querySelectorAll('#flow .ov-heat')];
    const cells = [...document.querySelectorAll('#flow .ov-cell')];
    const btns = [...document.querySelectorAll('.bottombar>button')];
    // 先取总览侧所有样式：切到账单页会重绘 #flow，旧节点引用会失效
    const ovPanel = px(cs(q('.panel')).borderTopLeftRadius);
    const panelBorder = px(cs(q('.panel')).borderTopWidth), panelBg = cs(q('.panel')).backgroundColor;
    const panelOv = cs(q('.panel')).overflow;
    const heat = blocks.map(b => cs(b).borderTopLeftRadius);
    const heatOv = cs(blocks[0]).overflow;
    const cell = [...new Set(cells.map(c => cs(c).borderTopLeftRadius))];
    document.getElementById('tabBill').click();
    const billPanel = px(cs(q('.panel')).borderTopLeftRadius);
    document.getElementById('tabOv').click();
    const root = cs(document.documentElement);
    return {
      rFrame:root.getPropertyValue('--r-frame').trim(), rMd:root.getPropertyValue('--r-md').trim(),
      rSm:root.getPropertyValue('--r-sm').trim(), rDockBtn:root.getPropertyValue('--r-dock-btn').trim(),
      noLegacy:root.getPropertyValue('--r').trim() === '' && root.getPropertyValue('--r-s').trim() === '',
      panel:ovPanel, billPanel, panelBorder, panelBg, panelOv,
      heat, heatOv, cell,
      bx:px(cs(q('.bx')).borderTopLeftRadius),
      btn:btns.map(b => [cs(b).borderTopLeftRadius, cs(b).borderTopRightRadius,
                         cs(b).borderBottomRightRadius, cs(b).borderBottomLeftRadius])
    };
  });
  ok('v5 圆角体系 16/14/10：三页面板为透明容器（0 圆角，卡片自带 14px），旧 --r / --r-s 已删除',
     K16.rFrame === '16px' && K16.rMd === '14px' && K16.rSm === '10px' && K16.noLegacy
     && K16.panel === 0 && K16.billPanel === 0 && K16.panelBorder === 0
     && K16.panelBg === 'rgba(0, 0, 0, 0)'
     && K16.heat.length === 3 && K16.heat.every(v => v === '14px') && K16.heatOv === 'hidden', K16);
  const pxN = v => parseFloat(v);          // Node 侧取数值
  ok('v1.1.0 控件 10px 圆角、月份格保持直角、竖屏 dock 四键按压圆角 12px',
     K16.bx === 10 && K16.cell.length === 1 && pxN(K16.cell[0]) === 0
     && K16.btn.length === 4 && K16.btn.every(b => b.join('/') === '12px/12px/12px/12px'), K16);

  /* ===== K17) v1.4.3：内嵌页顶栏六格 + 总览 0 值不加号 ===== */
  const K17 = await p.evaluate(() => {
    document.getElementById('tabOv').click();
    const R = e => e.getBoundingClientRect();
    const topbar = document.querySelector('.topbar');
    const cells = [...document.querySelectorAll('.ov-val')];
    const r = {
      noTopbar: topbar === null,
      vals: cells.map(c => c.textContent.trim()),
      cellEllipsis: cells.filter(c => c.scrollWidth > c.clientWidth + 1).length,
      sums: [...document.querySelectorAll('.ov-heat-sum')].map(e => e.textContent.trim()),
      cards: [...document.querySelectorAll('.ov-cards .card')].map(c => c.querySelector('.val').textContent.trim()),
      cssSigned: document.documentElement.outerHTML.indexOf('function signedMoney(kind, v){') > -1,
      hasAdd: document.querySelectorAll('#flow #btnAddAccount').length
    };
    document.getElementById('tabSet').click();
    const secs = [...document.querySelectorAll('#settingsBody .set-sec')].slice(0, 5);
    const btns = secs.flatMap(s => [...s.querySelectorAll('.bx')]);
    const body = document.getElementById('settingsBody');
    Object.assign(r, {
      secTitles: secs.map(s => (s.querySelector('h3').childNodes[0].nodeValue || '').trim()),
      btnIds: btns.map(b => b.getAttribute('data-set')),
      h: btns.map(b => +R(b).height.toFixed(2)),
      w: btns.map(b => +R(b).width.toFixed(2)),
      cardEq: secs.map(s => { const ws = [...s.querySelectorAll('.bx')].map(b => R(b).width);
        return Math.max.apply(null, ws) - Math.min.apply(null, ws) < 0.6; }),
      bodyScroll: body.scrollWidth, bodyClient: body.clientWidth
    });
    document.getElementById('tabBill').click();
    return r;
  });
  ok('K17 v1.1.0 顶栏存在（品牌 + 四药丸页签）；设置页五张功能卡顺序不变，键高 28px、同卡等宽（含屏幕方向三键）',
     K17.noTopbar === false
     && JSON.stringify(K17.secTitles) === JSON.stringify(['坚果云服务','明暗切换','屏幕方向','添加账户','日期行列显示'])
     && ['backup','restore','day','night','ori-system','ori-portrait','ori-landscape','acct-asset','acct-credit','rows2','rows4'].every(k => K17.btnIds.includes(k))
     && K17.h.every(v => Math.abs(v - 28) < 0.6)
     && K17.cardEq.length === 5 && K17.cardEq.every(Boolean), K17);
  ok('K17b v1.4.3 内嵌页无横向溢出，资产页内已无新增账户按钮（新增入口在设置页）',
     K17.bodyScroll <= K17.bodyClient + 1 && K17.hasAdd === 0, K17);
  ok('K17c v1.4.3 内嵌页金额带号：非 0 值必带 +/-，0 仍是 0.00，36 格无一被截断',
     K17.cssSigned
     && K17.vals.length === 36
     && K17.vals.every(v => v === '0.00' || v[0] === '+' || v[0] === '-')
     && K17.sums.length === 3
     && K17.sums.every(v => v === '0.00' || v[0] === '+' || v[0] === '-')
     && K17.sums.some(v => v !== '0.00')
     && K17.cards.length === 6 && K17.cards.every(v => /^[+\-\d]/.test(v))
     && K17.cellEllipsis === 0, K17);

  await b.close();
  console.log(`\n========== APK 内嵌页冒烟: ${pass} PASS / ${fail} FAIL ==========`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
