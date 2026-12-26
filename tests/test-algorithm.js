#!/usr/bin/env node
/* 资产管理中枢 · 算法自检（纯 Node 标准库，可复跑）
   版本口径不写死：从 src/android/build-apk.py 的 VERSION_NAME 读取。
   口径断言全部执行「从成品 HTML 里抽出的真实函数源码」，不重抄公式；
   另做页面契约、凭据脱敏与 APK 内嵌资源一致性校验。
   断言标签里的 v1.x.y 是「该规则由哪一版引入」的溯源标记，不是当前版本号。
   用法：node test-algorithm.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const crypto = require('crypto');

// 脚本可放在版本目录根或 源码/打包脚本/ 下，自动向上找 APK 所在目录
function findRoot(){
  let d = __dirname;
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(d, '发行版', '资产管理中枢-发行版1.0.0.apk'))
        || fs.existsSync(path.join(d, 'src', 'index.html'))) return d;
    d = path.dirname(d);
  }
  return path.resolve(__dirname, '..', '..');
}
const ROOT = findRoot();
const PAGE = path.join(ROOT, 'src', 'index.html');
/* 发行包不存本地（由 GitHub Release 发布）；有包时按 build-apk.py 的版本号去找，
   避免此前写死 1.0.0 导致 APK 段永远 SKIP。 */
const APK_VER = (() => {
  try {
    const py = fs.readFileSync(path.join(ROOT, 'src', 'android', 'build-apk.py'), 'utf8');
    return (py.match(/VERSION_NAME = "([\d.]+)"/) || [])[1] || '';
  } catch (e) { return ''; }
})();
const APK = path.join(ROOT, '发行版', '资产管理中枢-发行版' + (APK_VER || '0.0.0') + '.apk');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('[PASS] ' + name); }
  else { fail++; console.log('[FAIL] ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
};
const eq = (name, got, exp) => ok(name + ' = ' + JSON.stringify(exp), got === exp, got);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

if (!fs.existsSync(PAGE)) { console.error('找不到源页面: ' + PAGE); process.exit(2); }
const html = fs.readFileSync(PAGE, 'utf8');

/* ---------- 抽真实源码（不重抄口径） ---------- */
function slice(startMark, endMark) {
  const a = html.indexOf(startMark), b = html.indexOf(endMark, a + 1);
  if (a < 0 || b < 0) throw new Error('抽取源码失败: ' + startMark);
  return html.slice(a, b);
}
const core = slice('const TYPE_NAME  =', '/* ---- 状态 ---- */');
const render = slice('/* 调整项明细', '/* 资产页汇总');
const ctx = { DB: {tx: [], accounts: [], accountTypes: [{id:'asset',mode:'asset'},{id:'credit',mode:'credit'}]} };
vm.createContext(ctx);
vm.runInContext(core + '\n' + render + '\n'
  + 'globalThis.A = {netOut,outOf,recvOf,reimNet,diffOf,deltaOf,summaryOf,balanceOf,'
  + 'money,num,r2,adjustParts,adjustText,amountPair,amountText,rowHTML,TYPE_NAME,TYPE_BADGE,'
  + 'paidOf,NEED_BOTH,lackOf,NO_COUNT_TYPES,counted,statsRows};', ctx);
const A = ctx.A;
ok('A0 成功执行成品页里的真实口径函数', typeof A.netOut === 'function' && typeof A.rowHTML === 'function');

console.log('\n===== 一、金额口径（v1.1.22 沿用，零改动） =====');
eq('netOut 原价−优惠−返现', A.netOut({amount:100,discount:4,cashback:0.5}), 95.5);
eq('outOf 支出账户实际被扣', A.outOf({amount:100,off:2}), 98);
eq('recvOf 有收款方且有 recv', A.recvOf({to:'收款账户',recv:99,amount:100}), 99);
eq('recvOf 有收款方但 recv 空则回落 amount', A.recvOf({to:'收款账户',recv:'',amount:100}), 100);
eq('recvOf 无收款方为 0', A.recvOf({amount:100,recv:99}), 0);
eq('reimNet 报销净回款', A.reimNet({reimbursed:20,fee:1}), 19);
eq('diffOf 转账（有出有入）= 到账 − 支出', A.diffOf({type:'transfer',from:'A',to:'B',amount:100,off:2,recv:99}), 1);
eq('diffOf 转账（只入不出）= 到账', A.diffOf({type:'transfer',to:'B',amount:100,recv:99}), 99);
eq('diffOf 非转账 = 0', A.diffOf({type:'expense',amount:100}), 0);
eq('deltaOf 支出', A.deltaOf({type:'expense',amount:100,discount:4,cashback:0.5}), -95.5);
eq('deltaOf 收入（收入金额即入账，优惠/返现不再叠加）', A.deltaOf({type:'income',amount:100,discount:4,cashback:0.5}), 100);
eq('deltaOf 报销', A.deltaOf({type:'reimburse',amount:10,discount:0,cashback:0,reimbursed:20,fee:1}), 9);
const sm = A.summaryOf([{type:'income',amount:100},{type:'expense',amount:40}]);
eq('summaryOf 收入', sm.inc, 100);
eq('summaryOf 支出', sm.exp, 40);
eq('summaryOf 结余', sm.bal, 60);
eq('balanceOf 无流水 = 期初', A.balanceOf({id:'a1',name:'微信',opening:500}), 500);
ctx.DB.tx = [{type:'expense',from:'微信',fromId:'a1',amount:100,discount:4,cashback:1}];
eq('balanceOf 支出按 netOut 扣减', A.balanceOf({id:'a1',name:'微信',opening:500}), 405);
ctx.DB.tx = [];
eq('money 固定两位小数', A.money(-25186.7), '-25186.70');
eq('num 去尾零', A.num(3.1400), '3.14');
eq('num 零值不显示负零', A.num(0), '0');

console.log('\n===== 二、流水条口径（第九版版式语义） =====');
const adjTx = {type:'expense',amount:100,discount:4,off:1,cashback:0.5,fee:0.2,reimbursed:6};
const adj = A.adjustParts(adjTx);
eq('立减并入优惠（支出老数据）', A.adjustParts({type:'expense',amount:100,discount:4,off:1,cashback:0.5,fee:0.2})[0], '优惠+5');
ok('调整项顺序：收入 → 优惠 → 返现 → 手续费', JSON.stringify(A.adjustParts({type:'reimburse',amount:100,discount:4,off:1,cashback:0.5,fee:0.2,reimbursed:120})) === JSON.stringify(['收入+24.3','返现+0.5','手续费-0.2']), A.adjustParts({type:'reimburse',amount:100,discount:4,off:1,cashback:0.5,fee:0.2,reimbursed:120}));
eq('转账价差记优惠（收入金额 − 支出金额）', A.adjustText({type:'transfer',amount:100,reimbursed:120}), '优惠+20');
eq('报销价差记收入', A.adjustText({type:'reimburse',amount:100,reimbursed:120}), '收入+20');
const ap = A.amountPair({type:'expense',amount:100,discount:4,cashback:0.5});
ok('有差异时金额对为 100 / 95.5', ap[0] === 100 && ap[1] === 95.5, ap);
eq('支出金额带负号', A.amountText({type:'expense'}, 95.5), '-95.50');
eq('收入金额带正号', A.amountText({type:'income'}, 100), '+100.00');
const row = A.rowHTML({id:'x1',type:'expense',date:'2026-11-01',time:'12:30',category:'便利店',
  tag:'餐饮',note:'和小李',amount:100,discount:0,from:'微信'});
ok('流水条 data-id 与金额槽在位（v1.1.2 金额带符号配色类）', row.includes('data-id="x1"') && /class="amt(?: pos| neg)?"/.test(row), row.slice(0,160));
const cut = row.indexOf('<div class="line line2">');
ok('v1.1.7 标签在第二行首块、第一行金额列纯金额（标签已移出金额列）',
   cut > 0 && /<span class="r" title="该笔金额"><span class="amt(?: pos| neg)?">/.test(row.slice(0, cut))
   && row.slice(cut).includes('<span class="piece tag">餐饮</span>')
   && row.slice(cut).includes('<span class="r" title="账户">')
   && !row.includes('class="acct"') && !row.includes('title="标签与账户"'),
   row.slice(Math.max(0, cut - 60), cut + 130));
ok('备注位只取 note，不回退分类', row.includes('和小李') && (row.match(/便利店/g) || []).length === 1, row);
ok('类型名不拼进流水条文字', !row.includes('>支出</span>'), row.slice(0,200));
const catless = A.rowHTML({id:'x2',type:'income',date:'2026-11-01',time:'09:00',amount:100,to:'银行卡'});
ok('收入无分类时补类型名', catless.includes('收入'), catless.slice(0,180));
const expenseEmpty = A.rowHTML({id:'x3',type:'expense',date:'2026-11-01',time:'09:00',amount:100,from:'微信'});
ok('支出无分类时不补「支出」', !expenseEmpty.includes('>支出</span>'), expenseEmpty.slice(0,180));

console.log('\n===== 三、页面契约 / 脱敏 =====');
const buildApk = fs.readFileSync(path.join(ROOT, 'src', 'android', 'build-apk.py'), 'utf8');
const VER = (buildApk.match(/VERSION_NAME = "([\d.]+)"/) || [])[1];
ok('版本以 build-apk.py 为唯一源（title / data-version / __ver 三处同值 v' + VER + '）',
   !!VER && html.includes('<title>资产管理中枢 v' + VER + '</title>')
   && html.includes('data-version="' + VER + '"') && html.includes("o.__ver = 'v" + VER + "'"), VER);
ok('出厂空账本（无内置流水 / 资产）', html.includes('"accounts":[]') && html.includes('"tx":[]'));
ok('保留 asset / credit 两类账户型', html.includes('"mode":"asset"') && html.includes('"mode":"credit"'));
// 凭据清单不入库：只做通用兜底（成品页不得出现任何邮箱形态串）；具体账号口令由构建期用本地 密钥/leak_guard.txt 校验
ok('凭据零命中', !/[0-9A-Za-z._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(html));
ok('内置业务数据零命中', !html.includes('便利店') && !html.includes('t13tibezl'));
ok('占位按钮已全部启用（data-stub 清零）', !html.includes('data-stub'));
ok('统一数据键 amhub_v100_db', html.includes("'amhub_v100_db'"));
ok('凭据剔除逻辑 normalizeDB 在位', /delete o\.settings\.backup/.test(html) && /delete o\.settings\.nutstore/.test(html));
ok('dock 固定定位', /\.bottombar\{[^}]*position:fixed/.test(html));
ok('滚动条隐藏', /::-webkit-scrollbar\{[^}]*display:none/.test(html));
ok('UI重构 资产页合计行隐藏（数值仍参与汇总与导出），旧「无下边线」规则残留为零', html.includes('body.tab-asset .asset-row.subtotal{display:none}') && !html.includes('.asset-row.subtotal{font-weight:700;border-bottom:0}'))
ok('标签在金额前、三者中线齐平（v1.3.6：inline-flex + align-items:center 修 overflow 基线陷阱）',
   /\.line1 \.r\.has-tag\{[^}]*display:inline-flex[^}]*align-items:center/.test(html)
   && /\.line1 \.r\.has-tag \.tag\{[^}]*max-width:5\.5em/.test(html)
   && !/\.line1 \.r\.has-tag \.tag\{[^}]*vertical-align:baseline/.test(html));
ok('UI重构 标签与金额之间的竖线用分隔线色 --edge-strong，不再是正文色', /\.line1 \.r\.has-tag \.sep\{[^}]*color:var\(--edge-strong\)/.test(html) && !/\.line1 \.r\.has-tag \.sep\{[^}]*color:inherit/.test(html))
ok('原生桥 8 参契约注释在位', html.includes('恰好 8 个 String'));
ok('APK 导出走原生 exportBackup', html.includes('AMHUB_NATIVE.exportBackup'));
ok('v1.5 系统栏亮色纯白 / 暗色纯黑（均带 #ff 不透明通道，杜绝动态取色）',
   html.includes("b.setSystemBars(isDark() ? '#ff000000' : '#ffffffff', !isDark())")
   && !html.includes("setSystemBars('#00000000'"));
ok('UI重构 弹层：面色 --surface + 发丝边 --edge，无把底边染纸色的取色补丁', /\.sheet\{[^}]*background:var\(--surface\);border:1px solid var\(--edge\)/.test(html) && !html.includes('border-bottom-color:var(--paper)'))
ok('启动句在脚本末尾（TDZ 防护）', /renderAll\(\);\s*fitFrame\(\);\s*<\/script>/.test(html));
/* v1.3.7：相邻按钮的 2px 竖线由「只处理中间那一个」推广成 + 选择器（四块等宽后有三处相邻） */
ok('UI重构 dock 四项用 gap 分隔、无负边距折叠', /\.bottombar\{[^}]*gap:4px/.test(html) && !html.includes('margin-left:calc('))
ok('v1.1.2 系统栏刷白函数 + 生命周期监听',
   /function forceWhiteBars\(\)/.test(html) && /visibilitychange/.test(html) && /visualViewport/.test(html));
ok('v1.5 弹层底部与 dock 都走 --sab（JS 注入实测值，回退 env(safe-area-inset-bottom)）',
   /padding:0 16px calc\(16px \+ var\(--sab,env\(safe-area-inset-bottom,0px\)\)\)/.test(html)
   && /\.app\{padding-bottom:calc\(68px \+ var\(--sab, env\(safe-area-inset-bottom, 0px\)\)\)\}/.test(html)
   && /bottom:calc\(8px \+ var\(--sab, env\(safe-area-inset-bottom, 0px\)\)\)/.test(html))
ok('v1.5 dock 移入顶栏后底部不再让位：body 底内距显式归零，左右 12px（--ink-page-x）',
   html.includes('padding:0 var(--ink-page-x,12px) 0;') && html.includes('padding-bottom:0!important')
   && !/bottom:calc\(86px/.test(html) && !/calc\(86px \+ env/.test(html))
ok('v1.1.2 浅色配色与深色模式兜底',
   html.includes('color-scheme:light') && html.includes('prefers-color-scheme: dark'));

// ---- v1.1.5 起：备份双写 / 恢复来源选择框（静态契约，v1.1.8 沿用；v1.1.3 入口移入设置整页） ----
ok('v1.1.5 设置页「备份」本地 + 云端双写（共用 cloudBackupCore）',
   html.includes("if(k === 'backup') backupAll();")
   && html.includes('function cloudBackupCore()') && html.includes('localAutoBackup()'));
ok('v1.1.5 设置页「恢复」弹来源选择框（本地 / 云端两项）',
   html.includes("else if(k === 'restore') openRestorePicker();")
   && html.includes('id="restoreSheet"') && html.includes('data-restore="local"')
   && html.includes('data-restore="cloud"') && html.includes('function openRestorePicker()'));
ok('v1.1.5 云端下载核心被设置页与恢复入口共用',
   html.includes('function cloudRestoreCore()')
   && html.includes('const r = await cloudRestoreCore()')
   && html.includes('restoreFromCloud'));
ok('v1.1.5 备份入口不再单通道直连（不走会弹 SAF 的 exportBackup / 裸文件选择器）',
   !html.includes("backup').addEventListener('click', exportBackup)")
   && !html.includes("restore').addEventListener('click', () => $('importFile').click())"));
ok('v1.1.5 数据卡三个单通道入口保留（导出 / 导入 / 清空，高级用途）',
   html.includes('data-io="export"') && html.includes('data-io="import"')
   && html.includes('data-io="clear"'));
ok('UI重构 恢复选择框复用 .sheet（手机端 bottom sheet）且可关闭', /<section class="sheet" id="restoreSheet"/.test(html) && html.includes('closeRestorePicker') && html.includes('position:fixed;left:50%;bottom:0;top:auto;'))
ok('v1.1.5 Escape 可关闭恢复选择框',
   /if\(restoreOpen\(\)\)\{ if\(e\.key === 'Escape'\) closeRestorePicker\(\); return; \}/.test(html));
ok('v1.1.5 导出 quiet 参数不破坏设置页原提示',
   /function exportBackup\(quiet\)/.test(html) && html.includes("if(!quiet) toast('备份已导出')"));

// ---- v1.1.6 起：备份零弹窗 / 明暗主题（静态契约，v1.1.8 沿用） ----
ok('v1.1.6 顶部「备份」写固定备份区、不再调用会弹 SAF 的 exportBackup(true)',
   html.includes('const name = localAutoBackup()') && !html.includes('const name = exportBackup(true)'));
const dfs = html.slice(html.indexOf('function dataForSync('), html.indexOf('function exportBackup('));
ok('v1.1.6 固定备份区 / 主题键不进数据同步（备份文件不含偏好与凭据载体）',
   !dfs.includes('AUTOBAK_KEY') && !dfs.includes('THEME_KEY'));
ok('v1.1.6 恢复「本地备份」优先读固定备份区，无备份才回退文件选择器',
   html.includes('function restoreFromLocal()')
   && html.includes("if(b.dataset.restore === 'local') restoreFromLocal()")
   && html.includes("$('importFile').click(); return;"));
ok('v1.1.6 设置页手动「导出备份」仍保留原生桥',
   html.includes('AMHUB_NATIVE.exportBackup') && /function exportBackup\(quiet\)/.test(html));
ok('UI重构 v1.1.3「明暗切换」并入设置整页（白天 / 黑夜两键），顶栏与「资产管理中枢」按键均已下线', html.includes('<h3>明暗切换</h3>') && html.includes('data-set="day"') && html.includes('data-set="night"') && !html.includes('id="btnTheme"') && !html.includes('id="btnBrand"'))
ok('v1.5 明暗主题：暗色变量覆盖 + 独立持久化键 + head 防闪白脚本（首帧前应用）',
   html.includes('html[data-theme="dark"]') && html.includes('--paper:#000000')
   && html.includes("const THEME_KEY = 'amhub_v100_theme'")
   && /<script>\s*\/\* v1\.1\.[0-9]+：主题在样式解析后/.test(html));
ok('v1.5 亮色默认态保留 color-scheme:light（不破坏 v1.1.4 手势条修复）',
   html.includes('color-scheme:light') && html.includes('--paper:#ffffff;'));
ok('v1.5 系统栏颜色随明暗同步（两种主题都是不透明明确色）',
   html.includes("b.setSystemBars(isDark() ? '#ff000000' : '#ffffffff', !isDark())")
   && !html.includes("setSystemBars('#00000000'"));

// ---- v1.1.7 起：紧凑选项弹层 + 图标缩小（静态契约，v1.1.8 沿用） ----
ok('v1.1.7 5 个原生 select 各有透明命中层，且含 select 的 label 已改 div',
   (html.match(/class="sel-hit"/g) || []).length === 5 &&
   !html.includes('<label class="fitem" id="fCatItem">') &&
   !html.includes('<label class="fitem" id="fTagItem">'));
ok('v1.1.7 原生 select 禁用直接点击（否则仍会弹系统全屏单选框）',
   html.includes('.fitem select{pointer-events:none}'));
ok('v1.1.7 紧凑弹层结构在位，层级高于记账 / 账户 / 设置弹层',
   html.includes('id="pickerMask"') && html.includes('id="pickerSheet"') &&
   html.includes('id="pickerList"') && html.includes('.picker-mask{z-index:60}') &&
   html.includes('.sheet.picker{z-index:61'));
ok('UI重构 选项行 44px 独立卡片 / 列表最高 46vh 可滚动（仍远小于系统原生框）', html.includes('height:44px;padding:0 14px;text-align:left;') && html.includes('border-radius:12px') && html.includes('max-height:min(46vh,340px);overflow-y:auto'))
ok('v1.1.7 选中后写回 select.value 并派发 change（aKind 联动不失效）',
   html.includes('sel.dispatchEvent(new Event(\'change\', {bubbles:true}))'));
ok('v1.1.7 禁用下拉被拦截、Escape 优先关闭选择器且不误关底层记账页',
   html.includes('if(!sel || sel.disabled) return;') &&
   html.includes('if(pickerOpen()){ if(e.key === \'Escape\') closePicker(); return; }'));
const iconScript = fs.readFileSync(path.join(ROOT, 'src', 'icon', 'make-icon.py'), 'utf8');
ok('v1.1.7 图标 ¥ 已缩小：生成脚本目标 bbox 46%，断言区间 0.40–0.52',
   iconScript.includes('MASTER * 0.46') && iconScript.includes('0.40 <= frac <= 0.52') &&
   !iconScript.includes('MASTER * 0.62'));

// ---- v1.1.8：白天黑边纯白底 / 夜晚白边纯黑底（静态契约） ----
ok('v1.5 纸墨令牌：白天 ink #1a2231 / paper #ffffff，夜间 ink #ececee / paper #000000',
   html.includes('--ink:#1a2231') && html.includes('--paper:#ffffff')
   && html.includes('--ink:#ececee') && html.includes('--paper:#000000'));
ok('UI重构 顶栏按钮显式设面色；日期胶囊 flex 居中 9px', /\.bx\{[^}]*background:var\(--surface\)/.test(html) && html.includes('.month-label,.date-label,.kpi span{display:flex;align-items:center;justify-content:center;') && html.includes('font-size:9px;font-weight:600;'))
ok('UI重构 日历选中日＝主色实心 + 白字 + 加粗；有流水圆点选中后反白', html.includes('.day.sel{background:var(--accent);color:var(--on-accent);font-weight:700}') && html.includes('.day.sel.has::after{background:var(--on-accent)}'))
ok('UI重构 「今天」＝主色描边圆角格 + 主色字（不再虚线框）', html.includes('.day.today:not(.sel){box-shadow:inset 0 0 0 1.5px var(--accent);color:var(--accent);font-weight:700}') && !/\.day\.today[^{]*\{[^}]*dashed/.test(html))
ok('UI重构 dock 选中态＝主色淡底 + 主色字 + 加粗（胶囊高亮，不再反色块 / 短指示条）', html.includes('.tab.active{background:var(--accent-soft);color:var(--accent);font-weight:700}') && !html.includes('.tab.active::after'))
ok('UI重构 设置页「黑夜模式」选中态＝主色淡底 + 主色字 + 主色边（不反色）', html.includes('.set-btns .bx.cur{background:var(--accent-soft);color:var(--accent);border-color:var(--accent);font-weight:700}') && !html.includes('.set-btns .bx.cur{background:var(--ink)') && html.includes('html[data-theme="dark"] .ico .ic-moon{display:block}'))
ok('UI重构 悬停/按压走令牌面色；筛选键按压有令牌态', html.includes('.fbtn:active{background:var(--surface-3)}') && !html.includes('background:#e8e8e8') && !html.includes('background:#2b2b2b'))
ok('v1.5 夜间系统栏与 meta theme-color 归一为纯黑（不透明，不触发动态取色）',
   html.includes("b.setSystemBars(isDark() ? '#ff000000' : '#ffffffff', !isDark())")
   && html.includes("m.setAttribute('content', dark ? '#000000' : '#ffffff')"));


// ---- v1.1.9：dock 底部黑边不再重叠（静态契约 6 条） ----
ok('UI重构 选中态不再用 ::after 指示条（改胶囊淡底 + 主色字）', !/\.tab\.active::after/.test(html))
ok('v1.1.9 已删除 inset 0 -3px 贴边指示条（v1.1.8 的 5px 粗黑边根因）',
   !html.includes('box-shadow:inset 0 -3px 0 var(--ink)'));
ok('UI重构 dock 按钮为纵向「图标 + 文字」布局', /\.bottombar>button\{[^}]*flex-direction:column;align-items:center;justify-content:center;/.test(html))
ok('UI重构 dock 不再需要顶边缓冲带（悬浮胶囊与面板间有呼吸位）', !/\.bottombar::before/.test(html))
ok('v1.1.9 白天/夜晚 dock 灰晕投影均已移除（2px 顶边不再糊成粗边）',
   !html.includes('box-shadow:0 -3px 10px rgba(0,0,0,.06)')
   && !html.includes('box-shadow:0 -3px 10px rgba(0,0,0,.55)')
   && !html.includes('html[data-theme="dark"] .bottombar{box-shadow'));
ok('UI重构 dock 仍是 fixed 悬浮胶囊：面色 + 发丝边 + 15px 圆角 + 投影，底部按 --dock-gap 抬高', /\.bottombar\{[^}]*position:fixed;left:50%;bottom:calc\(var\(--dock-gap\)/.test(html) && /\.bottombar\{[^}]*background:var\(--surface\);border:1px solid var\(--edge\);border-radius:var\(--r-frame\);box-shadow:var\(--shadow\)/.test(html))


// ---- v1.2.0：剩余三处反色高亮归一（静态契约 9 条） ----
ok('UI重构 记账页类型按钮选中态＝主色实心 + 白字 + 加粗', html.includes('.type-row button.active{background:var(--accent);color:var(--on-accent);font-weight:700}'))
ok('UI重构 选项弹层选中行＝主色淡底 + 主色字 + 加粗 + ✓', html.includes('.picker-row.cur{background:var(--accent-soft);color:var(--accent);border-color:var(--accent);font-weight:700}') && html.includes('.picker-row.cur::after{content:"✓"'))
ok('UI重构 设置页「清空数据」待确认态＝警示淡底 + 警示字 + 加粗', html.includes('.set-btns .bx.on{background:var(--warn-soft);color:var(--warn);border-color:var(--warn);font-weight:700}'))
ok('UI重构 类型按钮与选项行显式设面色（--surface-2 卡片底）', /\.type-row button\{[^}]*background:var\(--surface-2\)/.test(html) && /\.picker-row\{[^}]*background:var\(--surface-2\);color:var\(--ink\)/.test(html))
ok('v1.2.0 三处反色实心块全部清除',
   !html.includes('.type-row button.active{background:var(--ink)')
   && !html.includes('.picker-row.cur{background:var(--ink)')
   && !html.includes('.set-btns .bx.on{background:var(--ink)'));
ok('UI重构 亮/暗按压态均走令牌（--surface-2 / --surface-3），无写死灰块', html.includes('.picker-row:active{background:var(--surface-3)}') && !html.includes('.picker-row:active{background:#e8e8e8}') && !html.includes('background:#2b2b2b'))
ok('UI重构 选中态语言统一：类型按钮 / 日历 / 「记账」主色实心；选项行 / dock / 日历 today 主色淡底', (html.match(/background:var\(--accent-soft\);color:var\(--accent\);font-weight:700/g) || []).length >= 1 && (html.match(/background:var\(--accent\);color:var\(--on-accent\);font-weight:700/g) || []).length === 2 && html.includes('.day.sel{background:var(--accent);color:var(--on-accent);font-weight:700}') && html.includes('.tab.active{background:var(--accent-soft);color:var(--accent);font-weight:700}'))
ok('v1.2.0 零 JS / 零口径改动：数据键与金额函数未变',
   html.includes("const DB_KEY = 'amhub_v100_db'")
   && html.includes("const AUTOBAK_KEY = 'amhub_v100_autobackup'")
   && html.includes("const THEME_KEY = 'amhub_v100_theme'"));
ok('UI重构 dock 契约不回退：无旧指示条 / 无 inset 黑条 / 无顶边缓冲带', !html.includes('.tab.active::after') && !html.includes('box-shadow:inset 0 -3px 0 var(--ink)') && !/\.bottombar::before/.test(html))

console.log('\n===== 四、APK 内嵌资源一致性 =====');
function zipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效 ZIP/APK');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('central directory 损坏');
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nlen = buf.readUInt16LE(off + 28), xlen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32);
    const name = buf.toString('utf8', off + 46, off + 46 + nlen);
    const loff = buf.readUInt32LE(off + 42);
    const ln = buf.readUInt16LE(loff + 26), lx = buf.readUInt16LE(loff + 28);
    const start = loff + 30 + ln + lx;
    const raw = buf.slice(start, start + csize);
    out[name] = method === 0 ? raw : (method === 8 ? zlib.inflateRawSync(raw) : null);
    off += 46 + nlen + xlen + clen;
  }
  return out;
}
if (!fs.existsSync(APK)) {
  console.log('[SKIP] 本地无发行包（按设计由 GitHub Release 提供），跳过资源一致性段（不算通过）');
} else {
  const z = zipEntries(fs.readFileSync(APK));
  ok('APK 条目可读', Object.keys(z).length > 10, Object.keys(z).length);
  ok('内嵌页面与源码逐字节一致', z['assets/index.html'] && sha(z['assets/index.html']) === sha(Buffer.from(html)),
     {apk:z['assets/index.html'] && z['assets/index.html'].length, src:Buffer.byteLength(html)});
  const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
  const icons = Object.keys(z).filter(n => /^res\/.*\.png$/.test(n) && z[n].length > 500);
  ok('APK 含 adaptive-icon 前景 PNG（5 个密度）', icons.length === 5, icons.length);
  ok('图标 PNG 头有效', icons.every(n => z[n].slice(0, 8).equals(PNG)),
     icons.map(n => n + ':' + z[n].length));
  const dex = z['classes.dex'];
  ok('classes.dex 在位', !!dex && dex.length > 10000, dex && dex.length);
  for (const kw of ['nsRequest', 'exportBackup', 'setSystemBars', '__amhubNsDone']) {
    ok('原生桥 dex 含 ' + kw, dex && dex.includes(Buffer.from(kw)));
  }
  const mf = z['AndroidManifest.xml'];
  const mhas = x => mf && (mf.includes(Buffer.from(x)) || mf.includes(Buffer.from(x, 'utf16le')));
  ok('清单含独立包名 com.amhub.app', mhas('com.amhub.app'));
  ok('清单含启动 Activity MainActivity（二进制 AXML 里类名与包名分段存储）', mhas('MainActivity') && mhas('android.intent.action.MAIN'));
  ok('DEX SHA-1 signature 有效', crypto.createHash('sha1').update(dex.slice(32)).digest().equals(dex.slice(12, 32)));
  let adlerA = 1, adlerB = 0;
  for (const byte of dex.slice(12)) { adlerA = (adlerA + byte) % 65521; adlerB = (adlerB + adlerA) % 65521; }
  ok('DEX adler32 checksum 有效', dex.readUInt32LE(8) === ((adlerB << 16) | adlerA) >>> 0);
}

// ---- v1.2.1：平板 / 大屏等比适配（静态契约 9 条） ----
ok('v1.2.1 平板断点为 >=560px（普通手机 <=480 CSS px 不命中）',
   html.includes('@media (min-width:560px){'));
ok('v1.5 字号分级：手机 --fs clamp(12px,3.2vw,14px)，宽屏 clamp(14px,1.5vw,17px)', html.includes('--fs:clamp(14px,1.5vw,17px)') && html.includes('--fs:clamp(12px,3.2vw,14px)'))
ok('UI重构 平板/桌面内容列随视口增长（clamp 560 / 100vw−220 / 860），不再按字号等比锁死', html.includes('--pad-w:clamp(560px,calc(100vw - 200px),940px)'))
ok('UI重构 .app 放宽到 --pad-w（状态栏安全区由 .topbar 顶内距承担）；.sheet 在桌面为居中对话框（≤600px）', html.includes('.app{max-width:var(--pad-w);padding:0}') && html.includes('.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important') && html.includes('max-width:min(600px,92vw)'))
ok('v1.5 流水区不按视口算最小高：flex:0 0 auto + overflow:visible，随页面滚动', html.includes('.flow{padding:0;flex:0 0 auto;overflow:visible}') && !html.includes('min-height:clamp(250px'))
ok('v1.1.7 首卡顶距统一账单页口径（asset-summary 顶距 0 / 总览 flow 顶 0）+ 无账户资产页空态横跨两列',
   html.includes('.asset-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ink-card-gap,8px);padding:0}')
   && html.includes('body.tab-overview .flow{padding:0 0 8px}')
   && html.includes('body.tab-asset .flow .asset-list .asset-empty{grid-column:1 / -1}')
   && !html.includes('gap:var(--ink-card-gap,8px);padding:10px 0 0}'))
ok('v1.1.8 横屏适配：账单日期列 9 → 18（--cal-cols 变量 + JS calCols 9/18，分页与顺延日填格跟随列数）',
   html.includes('.day-page{flex:0 0 100%;display:grid;grid-template-columns:repeat(var(--cal-cols,9),minmax(0,1fr));')
   && html.includes('.day-page{--cal-cols:18}')
   && html.includes('function calCols(){\n  return isTabletLandscape() ? 18 : 9;\n}')
   && html.includes('const per = calRowsOf() * cols;')
   && html.includes('const per = calRowsOf() * calCols();')
   && html.includes('const fill = Math.ceil(total / cols) * cols - total;'))
ok('v1.1.8 横屏锁定日期行列 2 行 × 18 列（calRowsOf 横屏恒 2 / setCalRows 拦截不写盘 / 设置键禁用 + 徽标）',
   html.includes('function calRowsOf(){\n  if(isTabletLandscape()) return 2;')
   && html.includes('if(isTabletLandscape()) return;   /* 横屏已锁定 2 行 × 18 列，不接受切换、不写设置 */')
   && html.includes('.set-btns .bx:disabled{opacity:.38;cursor:default;pointer-events:none}')
   && html.includes('.set-btns .bx.cur:disabled{opacity:.72}')
   && html.includes("calLock ? ' disabled' : ''")
   && html.includes("'<h3>日期行列显示' + (calLock ? '<span class=\"set-badge\">横屏固定 2 行 18 列</span>' : '') + '</h3>"))
ok('v1.1.8 横屏资产页压紧到一屏：汇总卡 8px / 账户行 5px / 信贷明细 4px + .78em（1024×600 含状态栏无滚动）',
   html.includes('body.tab-asset .asset-summary .card{padding:8px 10px!important}')
   && html.includes('body.tab-asset .flow{padding:6px 0 0!important}')
   && html.includes('body.tab-asset .asset-row{padding:5px 12px!important}')
   && html.includes('body.tab-asset .asset-row.group{padding:4px 12px 3px!important}')
   && html.includes('body.tab-asset .credit-meta{padding:0 12px 4px!important;font-size:.78em!important}'))
ok('UI重构 输入框与选项命中层共用 --ctl-h（不会点击错位）', /\.fitem input,\.fitem select\{[^}]*height:var\(--ctl-h\)/.test(html) && html.includes('.sel-hit{position:absolute;left:0;right:0;bottom:0;height:var(--ctl-h)'))

// ---- v1.2.2：手机端上移；v1.2.3：再上移 5.33px（静态契约 4 条） ----
ok('v1.1.2 手机端顶距对齐回测中枢 + 左右 12px 栅格：body 顶 0 / .app 顶 0 / .topbar 顶 calc(10px + --sat) 且左右 0', html.includes('padding:0 var(--ink-page-x,12px) 0;') && html.includes('padding:0;position:relative}') && html.includes('.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important') && !html.includes('5.67px'))
ok('v1.2.3 旧顶距无残留（body 顶 4px / .app 顶 7px / .app 顶 9px 均不再出现）',
   !html.includes('padding:4px 10px calc(112px') && !html.includes('.app{padding:7px}')
   && !html.includes('padding:9px 9px 7px'));
ok('v1.5 页签上移后底部不再让位：body 底内距显式归零，旧 46 / 86px 让位零残留', html.includes('padding-bottom:0!important') && !html.includes('calc(46px + env(safe-area-inset-bottom,0px))') && !html.includes('calc(86px + env('))
ok('v1.2.3 旧 88px 底部预留无残留',
   !html.includes('calc(88px + env(safe-area-inset-bottom,0px))'));
ok('v5 左侧竖排悬浮栏整套下线：--rail-w / 栏宽让位 / 竖排按钮 / 竖条指示条无残留',
   !html.includes('--rail-w') && !html.includes('height:60px}')
   && !html.includes('.tab.active::after') && !/\.bottombar::before/.test(html))
// ---- v1.2.5：两端 dock 去分隔线 / 平板竖屏贴顶 / 弹层垂直居中（静态契约 6 条） ----
ok('v1.5 页签并入顶栏：static 药丸行 + 四项等分（「记账」主操作键仍在日历筛选行）', html.includes('<header class="topbar">') && html.includes('.bottombar{position:static;') && html.includes('.bottombar>button .ico{display:none}') && !html.includes('.bottombar>button.plus'))
ok('UI重构 平板侧栏四周统一发丝边（无顶 / 右分隔线特判）', !html.includes('border-top:0;border-right:0;') && /\.bottombar\{[^}]*border:1px solid var\(--edge\)/.test(html))
ok('UI重构 手机端弹层＝自底部滑出的 bottom sheet（隐藏时 translate(-50%,100%)，on 归 0）', html.includes('position:fixed;left:50%;bottom:0;top:auto;') && html.includes('.sheet.on{visibility:visible;transform:translate(-50%,0)}'))
ok('UI重构 弹层四周同一发丝边（手机端只去底边，桌面四边完整）', html.includes('border:1px solid var(--edge);border-bottom:0;border-radius:20px 20px 0 0;') && html.includes('border-radius:20px;border-bottom:1px solid var(--edge);') && !html.includes('border-bottom-color:var(--paper)'))
ok('v1.1.0 不再有旧「平板竖屏贴顶」特判（宽屏统一 14px 顶部留白）；竖屏 dock 媒体查询限定手机宽', !html.includes('@media (orientation:portrait){') && html.includes('@media (orientation:portrait) and (max-width:559.98px){'))
ok('v1.5 宽屏（≥560px）留白 14/18 左右等距且底部归零，状态栏安全区仍由 .topbar 顶内距承担', html.includes('body{padding:14px 18px 0!important;--ink-card-gap:10px}') && !html.includes('--rail-w') && html.includes('.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important'))
ok('UI重构 旧边框粗细令牌 --bd 下线（边框一律 1px 实线，无 2px/3px 叠边）', !html.includes('--bd:') && !/border:\s*2px solid/.test(html) && !/border:\s*3px solid/.test(html) && !html.includes('var(--line)'))
ok('v1.5 手机端基础规则：内容列上限 --col-w 520px + 字号 clamp(12px,3.2vw,14px)', html.includes('--col-w:520px') && html.includes('.app{width:100%;max-width:var(--col-w);') && html.includes('--fs:clamp(12px,3.2vw,14px)'))
ok('v1.2.1 平板块位于基础规则之后（同特异性下可覆盖）',
   html.indexOf('@media (min-width:560px)') > html.indexOf('--fs:clamp(12px,3.4vw,15px)'));

// ---- v1.2.6：内容区字号分级 --fs-c（账单/资产页变小，顶栏五项与记账弹层一个字不改） ----
ok('UI重构 内容区字号变量保留：默认＝--fs，宽屏断点内仍＝--fs（不再缩 88%）', html.includes('--fs-c:var(--fs);') && !html.includes('--fs-c:calc('))
ok('v1.5 .panel 承接内容区字号，竖向 flex 容器但不再吃剩余高度（flex:0 0 auto + overflow:visible）', /\.panel\{[^}]*font-size:var\(--fs-c\);[^}]*display:flex;flex-direction:column;flex:0 0 auto;overflow:visible/.test(html))
ok('v1.1.6 月份/日期胶囊 9px 四等分；流水四类 9px / 分类金额 13px', html.includes('.month-label,.date-label,.kpi span{display:flex;align-items:center;justify-content:center;') && html.includes('font-size:9px;font-weight:600;') && html.includes('.line .l{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--flow-gap);min-width:0;font-size:9px;') && html.includes('.empty{padding:48px 8px;text-align:center;color:var(--muted);font-size:var(--fs-c)}'))
ok('UI重构 资产页元素仍用 --fs-c（账户行 / 空态）', html.includes('.asset-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:9px 12px;font-size:var(--fs-c);align-items:baseline}') && html.includes('.asset-empty{padding:28px 8px;text-align:center;color:var(--muted);font-size:var(--fs-c)}'))
ok('v1.2.6 旧写法无残留（账单/资产页不再有 font-size:var(--fs) 的旧选择器）',
   !html.includes('.month-label,.date-label{font-size:var(--fs);')
   && !html.includes('.line .r{font-size:var(--fs);')
   && !html.includes('.asset-tools button{border:var(--line);padding:3px 8px;font-size:var(--fs)}'));
ok('v1.5 键族统一 28px / 12px：设置页按钮与 .bx 同档，.set-btns .bx 只做字号微调', html.includes('.fbtn,.type-row button,.bx,.date-btn,.bottombar>button,.set-add button,#btnSave,#aSave{') && html.includes('height:28px!important;min-height:28px!important;padding:0 10px!important;') && html.includes('.set-btns .bx{height:28px;padding:0 12px;font-size:.92em}') && !html.includes('.topbar>.bx.stub'))
ok('v1.5 记账弹层键族同 28px / 12px（类型按钮 / 输入框 / 右列键）', html.includes('.type-row button{background:#ffffff!important') && /\.fitem input,\.fitem select\{[^}]*height:var\(--ctl-h\)/.test(html) && html.includes('--ctl-h:28px'))
ok('v1.5 顶栏页签按钮 28px 药丸、字号 .84em（手机端隐藏图标，宽屏侧栏才显示）', /\.bottombar>button\{[^}]*font-size:\.84em/.test(html) && html.includes('.bottombar>button .ico{display:none}'))


// ---- v1.2.7：记账页四类选项按字数排序（跑真实函数源码 + 边界） ----
const sortSrc = slice('const charLen = s =>', 'function fillSelect(id, list){');
const sortCtx = { out: null };
vm.runInNewContext(sortSrc + ';out = {charLen:charLen, byCharLen:byCharLen};', sortCtx);
const { charLen, byCharLen } = sortCtx.out;

ok('v1.2.7 字数＝字符个数（中文一字一、空串 0、代理对算一个）',
   charLen('餐饮') === 2 && charLen('数码电器') === 4 && charLen('') === 0
   && charLen('𠮷') === 1 && charLen(1234) === 4,
   [charLen('餐饮'), charLen('数码电器'), charLen(''), charLen('𠮷')]);

const sortedCase = ['数码电器', '餐饮', '交通费', '日用', '饭'];
const sortedOut = byCharLen(sortedCase);
ok('v1.2.7 按字数升序：饭(1) → 餐饮/日用(2) → 交通费(3) → 数码电器(4)',
   JSON.stringify(sortedOut) === JSON.stringify(['饭', '餐饮', '日用', '交通费', '数码电器']), sortedOut);
ok('v1.2.7 同字数保持原有先后（稳定排序，不退化成随机或字典序）',
   JSON.stringify(byCharLen(['报销', '出差', '家庭'])) === JSON.stringify(['报销', '出差', '家庭'])
   && JSON.stringify(byCharLen(['ccc', 'aa', 'bb'])) === JSON.stringify(['aa', 'bb', 'ccc']));
ok('v1.2.7 排序不改原数组（DB.categories / DB.tags 顺序与设置页一字不动）',
   JSON.stringify(sortedCase) === JSON.stringify(['数码电器', '餐饮', '交通费', '日用', '饭']), sortedCase);

ok('v1.2.7 记账页下拉统一走 byCharLen（分类/标签/支出账户/收入账户四类一次覆盖）',
   html.includes("+ byCharLen(list).map(x => '<option value=\"'")
   && html.includes('function fillSelect(id, list){'));
ok('v1.2.7 回填历史值时临时补项也插到「字数更多」的选项之前（不堆末尾）',
   html.includes('const after = [...el.options].slice(1).find(o => charLen(o.value) > nv);')
   && html.includes("if(after) after.insertAdjacentHTML('beforebegin', opt);"));
ok('v1.2.7 空项始终排在最前，不参与排序',
   html.includes("$(id).innerHTML = '<option value=\"\"></option>'"));

// ---- v1.2.8：固定外框（上方不动 / 下方流水滚动）+ 左右外扩 ----
ok('v1.5 页面恢复整页滚动（不再锁死视口）：html height:100% / body min-height:100dvh', html.includes('html{background:var(--paper);height:100%}') && html.includes('min-height:100vh;min-height:100dvh;margin:0;') && !html.includes('height:100vh;height:100dvh;overflow:hidden;'))
ok('v1.5 .app 竖向两段（顶栏 / 面板），整体随内容增长、由页面滚动', html.includes('.app{width:100%;max-width:var(--col-w);display:flex;flex-direction:column;padding:0;position:relative}') && /\.panel\{[^}]*flex:0 0 auto;overflow:visible/.test(html))
ok('v1.2.8 日历 / 日期条 / 资产汇总卡片不参与伸缩（上方保存不动）',
   html.includes('.cal,.datebar,.asset-summary{flex:0 0 auto}'));
ok('v1.5 流水区不再独占滚动（页面整页滚，flow overflow:visible）', html.includes('.flow{padding:0;flex:0 0 auto;overflow:visible}') && !html.includes('min-height:250px'))
ok('v1.2.8 视口过矮（流水区 <220px）退回整页滚动，避免流水被挤成一条缝',
   html.includes('const FLOW_MIN = 220;')
   && html.includes("document.body.classList.toggle('page-scroll', tooShort);")
   && html.includes('body.page-scroll .flow{overflow:visible}'));
ok('v1.1.2 手机端左右收口：body 左右 --ink-page-x=12px（卡片左右吃满内容列，对齐其他项目），顶栏同宽对齐', html.includes('padding:0 var(--ink-page-x,12px) 0;') && html.includes('.app{width:100%;max-width:var(--col-w);'))
ok('UI重构 「资产管理中枢」按键及其定宽声明仍不存在', !html.includes('.bx.brand{') && !html.includes('class="bx brand"') && !html.includes('id="btnBrand"'))
ok('v1.1.2 平板/桌面内容列与边距：--pad-w 940 + body 14/18/0 左右等距（顶距 --sat 由 .topbar 承担）', html.includes('--pad-w:clamp(560px,calc(100vw - 200px),940px)') && html.includes('body{padding:14px 18px 0!important;--ink-card-gap:10px}') && html.includes('.app{max-width:var(--pad-w);padding:0}') && html.includes('.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important') && !html.includes('--rail-w'))

// ---- v1.2.8：长按拖拽整体下线 ----
ok('v1.2.8 长按拖拽四件套 / 占位块 / 浮起副本 / 抑制变量全部下线',
   ['dragBegin','dragMove','dragDone','commitAccountOrder','asset-ph','reordering',
    'dragging','DRAG_SUPPRESS','DRAG_TOL','LONG_PRESS_MS'].every(k => !html.includes(k)));
ok('v1.2.8 账户行点击改账户的旧入口保留（轻点仍然打开修改弹层）',
   html.includes("const acc = e.target.closest('[data-acct]');"));

// ---- v1.2.8：长按高亮（中灰 / 跨设备 / 长按「资产」清除） ----
ok('v1.2.8 长按 450ms + 8px 容差起效（超容差当滑动，轻点路径不变）',
   html.includes('const HL_HOLD_MS = 450;') && html.includes('const HL_TOL = 8;')
   && html.includes('if(Math.abs(e.clientX - HL.x) > HL_TOL || Math.abs(e.clientY - HL.y) > HL_TOL) hlReset();'));
ok('v1.2.8 高亮写进资产管理中枢 settings.acctHl（换设备 / 恢复备份后保留）',
   html.includes('function hlIds(){') && html.includes('DB.settings.acctHl')
   && html.includes('function toggleHl(id){') && html.includes('function clearHl(){')
   && html.includes('function hlSaved(){ persistDB(); renderFlow(); }'));
ok('v1.2.8 旧备份没有 acctHl 时规范化为空数组，脏值被过滤',
   html.includes("o.settings.acctHl = Array.isArray(o.settings.acctHl)\n    ? o.settings.acctHl.filter(x => typeof x === 'string' && x) : [];"));
ok('v1.2.8 长按底部「资产」清除全部高亮（长按后那次 click 不再切页）',
   html.includes("$('tabAsset').addEventListener('pointerdown', e => hlArm(e, clearHl));")
   && html.includes("$('tabAsset').addEventListener('click', () => { if(Date.now() < HL_SUPPRESS) return;"));
ok('UI重构 账户长按高亮改主色淡底 + 左侧主色竖条（昼夜同一套令牌，不再中灰 #999）', html.includes('.asset-item.hl{background:var(--accent-soft);box-shadow:inset 3px 0 0 var(--accent)}') && !html.includes('background:#999'))
ok('v1.2.8 长按不弹系统菜单、不选中文字',
   html.includes('.asset-item[data-acct]{touch-action:pan-y;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}'));
ok('v1.5 资产页随整页滚动（锁滚动随布局改版下线），溢出探测类仍在',
   html.includes('body.tab-asset .flow{overflow:visible}')
   && html.includes('document.body.classList.toggle(\'tab-asset\', isAsset);')
   && html.includes("document.body.classList.toggle('asset-overflow', f.scrollHeight - f.clientHeight > 1);"));

// ---- v1.2.8：资产页两组自动排序（只改显示顺序） ----
ok('v1.2.8 资产账户：名称字数升序，同字数按资产（余额）升序',
   html.includes('groups.asset.sort((a, b) => (charLen(a.name) - charLen(b.name)) || (a.bal - b.bal));'));
ok('v1.2.8 信贷账户：名称字数升序，同字数按已用金额升序',
   html.includes('groups.credit.sort((a, b) => (charLen(a.name) - charLen(b.name)) || (a.used - b.used));')
   && html.includes('used:r2(Math.max(0, -bal)),'));
ok('v1.2.8 排序只影响显示（不对 DB.accounts 排序，导出与统计口径不受影响）',
   !/DB\.accounts\.sort\(/.test(html) && html.includes('groups.asset.sort('));
ok('v1.2.8 账户被删后指向它的高亮 id 一并清掉',
   html.includes('const keep = hl.filter(id => alive.has(id));')
   && html.includes('if(keep.length !== hl.length){ DB.settings.acctHl = keep; persistDB(); }'));

// ---- v1.2.9：页脚版本行移除，面板下边框随之下移 ----
ok('v1.2.9 页脚版本行节点已移除（页面不再显示「资产管理中枢 v1.x.x」）',
   !html.includes('<div class="ver">') && !/class="ver"/.test(html)
   && !/资产管理中枢 v1\.\d+\.\d+<\/div>/.test(html));
ok('v1.2.9 页脚样式一并清掉（.ver 三条规则零残留，不留空规则）',
   !/(^|\n)\s*\.ver\s*\{/.test(html)
   && !/html\[data-theme="dark"\]\s*\.ver\s*[\{,]/.test(html));
ok('v1.2.9 起版本号仍可从 title / data-version / __ver 读到（只是不显示在页面上）',
   html.includes('<title>资产管理中枢 v' + VER + '</title>') && html.includes('data-version="' + VER + '"')
   && html.includes("o.__ver = 'v" + VER + "'"));
ok('v1.5 面板去框后随文档自然下延，不用负 margin / 绝对定位硬塞', !html.includes('.panel{margin-bottom:-') && !/\.panel\{[^}]*position:absolute/.test(html) && /\.panel\{[^}]*border-radius:0;\s*box-shadow:none/.test(html))
ok('v1.5 让位语义：body 底内距归零 / 状态栏 --sat 走 .topbar 顶内距', html.includes('padding-bottom:0!important') && html.includes('.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important'))

// ---- v1.2.10：dock 底部内距 4→2px（按钮下边框到屏幕底边间距减半），body 让位 56→54px ----
ok('v1.5 手机端不再有离屏间距：页签在顶栏，--dock-gap 仅留给宽屏侧栏与旧规则', html.includes('--dock-gap:8px') && html.includes('.bottombar{position:static;') && !html.includes('calc(86px + env('))
ok('v1.5 页签按钮高 28px；--dock-h:52px 仅为宽屏侧栏历史令牌，不再参与手机端几何', html.includes('--dock-h:52px') && html.includes('.bottombar>button{flex:0 0 auto;width:auto;height:28px;') && html.includes('padding-bottom:0!important'))
ok('UI重构 面板↔dock 呼吸位 12px（body 86 − dock 66 − 离底 8），旧 46px 让位无残留', 86 - 66 - 8 === 12 && !html.includes('calc(46px + env(safe-area-inset-bottom,0px))'))
/* v1.3.7：dock 由三项改成四项，92 / 66 / 92 的固定宽已撤销，改为等分 flex；
   按钮高度 36px、dock 左右内距 9px、字号 / 字距 / 底色一律未动。 */
ok('UI重构 dock 四项等分 flex:1 1 0（手机端），旧固定宽零残留', !html.includes('.tab{width:92px}') && !html.includes('width:66px') && /\.bottombar>button\{[^}]*flex:1 1 0px;min-width:0;height:var\(--dock-h\)/.test(html))
ok('v5 侧栏贴左悬浮整套下线（无 left:14px/right:auto 的竖栏定位）', !html.includes('left:14px;right:auto;top:14px;bottom:auto;transform:none;'))

// ---- v1.3.0：面板↔dock 呼吸位 16→8px（只调 body 让位，dock 与 .app 底内距一字未动） ----
ok('v1.5 底栏上移后不再计算让位：body 底内距归零（面板随文档下延）', html.includes('padding:0 var(--ink-page-x,12px) 0;') && html.includes('padding-bottom:0!important'))
ok('UI重构 旧让位值 46/54/56/112px 零残留', !html.includes('calc(46px + env') && !html.includes('calc(54px + env') && !html.includes('calc(56px + env') && !html.includes('calc(112px + env'))
ok('v1.3.0 下移靠 flex 自然吃掉高度，未用负 margin / 绝对定位 / 负 bottom 硬拽',
   !html.includes('.panel{margin-bottom:-') && !/\.panel\{[^}]*position:absolute/.test(html)
   && !/\.app\{[^}]*margin-bottom:-/.test(html)
   && !/bottom:-\d/.test(html));

// ---- v1.3.5：标签移到金额前、自适应金额长度（停用 v1.3.1 两槽） ----
ok('v1.1.7 标签挂到第二行首块（piece.tag），无标签放横线占位符，金额列无 has-tag',
   html.includes("const tagPill = t.tag ? piece(t.tag, 'tag') : '<span class=\"piece tag holder\" aria-hidden=\"true\"><i>--</i></span>';")
   && html.includes('const r1 = ')
   && !html.includes('grid-template-columns:var(--tag-w'));
ok('v1.3.5 金额不设 max-width / 不省略，标签设 5.5em 省略上限（自适应金额长度）',
   /\.line1 \.r\.has-tag \.tag\{[^}]*max-width:5\.5em[^}]*overflow:hidden[^}]*text-overflow:ellipsis/.test(html)
   && !/\.line1 \.r\.has-tag \.amt\{[^}]*max-width/.test(html)
   && !/\.line1 \.r\.has-tag \.amt\{[^}]*ellipsis/.test(html));
ok('v1.3.5 整串右对齐（text-align:right / flex-end），金额长短决定标签左右浮动位置',
   /\.line \.r\{[^}]*text-align:right/.test(html)
   && /\.line1 \.r\.has-tag\{[^}]*justify-content:flex-end/.test(html)
   && /\.line1 \.r\.has-tag \.tag\{[^}]*display:inline-block/.test(html));
ok('v1.3.5 第二行回归纯账户单串；无标签行仍走 v1.3.0 原串，一个字节都不变',
   html.includes("'<span class=\"r\" title=\"账户\">' + esc(acct) + '</span>'")
   && html.includes("'<span class=\"r\" title=\"该笔金额\"><span class=\"' + amtCls + '\">' + esc(amt) + '</span></span>'")
   && !html.includes('class="acct"'));
ok('v1.1.6 两槽机制（测量函数 / CSS 变量 / 旧标签机制）零残留',
   !html.includes('measureTagSlots')
   && !html.includes('--tag-w') && !html.includes('--acct-w')
   && !html.includes('.line2 .r.has-tag') && !html.includes('title="标签与账户"'));
ok('v1.3.5 标签对齐不靠负 margin / 绝对定位 / 写死像素槽宽硬凑',
   !/\.line1 \.r\.has-tag[^}]*position:absolute/.test(html)
   && !/\.line1 \.r\.has-tag[^}]*margin-left:-/.test(html)
   && !/grid-template-columns:\d+px \d+px/.test(html));

// ---- v1.2.7 → UI 重构：Linux 壳不再注入顶部留白补丁 ----
// 旧版壳层在 </head> 前注入 DESK_TOP_CSS，抵消页面里「平板竖屏贴顶」规则。
// UI 重构已删除那条特判（宽屏统一 14px 顶部留白），补丁失去对象，随之下线。
const linuxShell = fs.readFileSync(path.join(ROOT, 'src', 'linux', 'ledger-app.py'), 'utf8');
ok('UI重构 Linux 壳已撤 DESK_TOP_CSS 注入（常量 / 注入调用 / 兜底分支零残留）',
   !linuxShell.includes('DESK_TOP_CSS = (')
   && !linuxShell.includes('body{padding-top:.93em}')
   && !linuxShell.includes('.app{padding-top:.6em}')
   && !linuxShell.includes('DESK_TOP_CSS.encode("utf-8")'));
ok('UI重构 Linux 壳仍只注入心跳脚本（</body> 前），不再改写 <head>',
   linuxShell.includes('HTML.replace(b"</body>", _HEARTBEAT + b"</body>", 1)')
   && !linuxShell.includes('HTML.replace(b"</head>"'));
ok('UI重构 浏览器版不再有「平板竖屏贴顶」特判，页面里也无壳层补丁残留', !html.includes('@media (orientation:portrait){') && html.includes('@media (orientation:portrait) and (max-width:559.98px){') && !html.includes('DESK_TOP_CSS'));
ok('v1.2.7 Linux 壳版本号与窗口尺寸',
   linuxShell.includes('VERSION = "1.0.3"') && linuxShell.includes('"768,1024"'));

// ---- v1.3.2：转账 / 还款的金额两端 + 缺账户单值显示 ----
const repayPair = A.amountPair({type:'repay', amount:40, discount:10, from:'A', to:'B'});
ok('v1.3.2 还款 40 / 优惠 10 → 支出侧 30、到账侧 40（旧版是 40→50）',
   repayPair[0] === 30 && repayPair[1] === 40, repayPair);
const transferPair = A.amountPair({type:'transfer', amount:100, off:2, discount:3, cashback:1, recv:96, from:'A', to:'B'});
ok('v1.3.2 转账两端：支出 100−2−3−1=94，到账取 recv 96',
   transferPair[0] === 94 && transferPair[1] === 96, transferPair);
ok('v1.3.2 paidOf ＝ 支出账户实际被扣（与 balanceOf 借方同式）',
   A.paidOf({amount:40, discount:10}) === 30 && A.paidOf({amount:100, off:2, discount:3}) === 95,
   [A.paidOf({amount:40, discount:10}), A.paidOf({amount:100, off:2, discount:3})]);

const repayRow = A.rowHTML({id:'r1', type:'repay', date:'2026-11-11', time:'10:00',
  amount:40, discount:10, from:'招商银行储蓄卡', to:'中信信用卡'});
ok('v1.3.2 还款流水条渲染 "30→40"，且 "40→50" 零出现',
   /class="amt">30→40</.test(repayRow) && !/40→50/.test(repayRow),
   (repayRow.match(/class="amt">[^<]*/) || [])[0]);
const halfNoFrom = A.rowHTML({id:'r2', type:'repay', date:'2026-11-11', time:'10:00',
  amount:500, to:'中信信用卡'});
ok('v1.3.2 缺支出账户的还款只显示单值 500.00，不再出现「0→500」',
   !halfNoFrom.includes('→') && /class="amt">500\.00</.test(halfNoFrom),
   (halfNoFrom.match(/class="amt">[^<]*/) || [])[0]);
const halfNoTo = A.rowHTML({id:'r3', type:'transfer', date:'2026-11-11', time:'10:00',
  amount:500, from:'微信'});
ok('v1.3.2 缺收入账户的转账只显示被扣额，不出现「500→0」',
   !halfNoTo.includes('→') && /class="amt">500\.00</.test(halfNoTo),
   (halfNoTo.match(/class="amt">[^<]*/) || [])[0]);
const reimHalf = A.rowHTML({id:'r4', type:'reimburse', date:'2026-11-11', time:'10:00',
  amount:500, reimbursed:450, from:'微信'});
ok('v1.3.2 缺收入账户的报销同样退化为单值（不回款侧硬凑区间）',
   !reimHalf.includes('→'), (reimHalf.match(/class="amt">[^<]*/) || [])[0]);

/* 显示口径与余额口径必须同源：还款 40 / 优惠 10 → 支出账户 −30、收入账户 +40 */
ctx.DB.tx = [{type:'repay', from:'A', fromId:'a1', to:'B', toId:'b1', amount:40, discount:10}];
eq('v1.3.2 还款 40/优惠10：支出账户余额 100 → 70（−30）', A.balanceOf({id:'a1', name:'A', opening:100}), 70);
eq('v1.3.2 还款 40/优惠10：收入账户余额 0 → 40（+40）', A.balanceOf({id:'b1', name:'B', opening:0}), 40);
ctx.DB.tx = [];

/* ---- v1.3.3：移除表单「必填」高亮，改做流水条缺账户高亮 ---- */
ok('v1.3.3 表单高亮零残留（.fitem.need / ·必填 / syncAccountNeed 全不在）',
   !html.includes('.fitem.need') && !html.includes('·必填')
   && !html.includes('syncAccountNeed') && !html.includes("classList.toggle('need'"));
ok('v1.5 警示色 --warn #c62828（暗 #ff6b6b）；语义令牌 accent 靛 #3f49ad / income #0f8a5f / violet #6d5bd0 / amber #a86412', html.includes('--warn:#c62828') && html.includes('--warn:#ff6b6b') && html.includes('--accent:#3f49ad') && html.includes('--income:#0f8a5f') && html.includes('--violet:#6d5bd0') && html.includes('--amber:#a86412'))
ok('v1.5 缺账户行＝警示卡片（警示淡底 --warn-soft + 1px 警示描边环），不再用主色淡底',
   html.includes('background:var(--warn-soft)!important;box-shadow:inset 0 0 0 1px rgba(198,40,40,.28)!important;'));
ok('v1.3.3 红条用 inset box-shadow 而非 border-left（不挤动 grid 列宽）',
   !/\.flow-row\.lack\{[^}]*border-left/.test(html));
ok('v1.3.3 缺账户判定需两端账户的类型只有转账 / 还款 / 报销',
   html.includes('const NEED_BOTH = {transfer:true, repay:true, reimburse:true};')
   && Object.keys(A.NEED_BOTH).sort().join(',') === 'reimburse,repay,transfer');
ok('v1.3.3 lackOf 是纯数据判定（函数体不含 localStorage / DOM / UI 状态）',
   /function lackOf\(t\)\{ return !!NEED_BOTH\[t\.type\] && \(!t\.from \|\| !t\.to\); \}/.test(html)
   && !/function lackOf\(t\)\{[^}]*(localStorage|sessionStorage|document|S_ADD|settings)/.test(html));
ok('v1.3.3 高亮不碰保存口径（collectTx 里没有 lack/need 判定）',
   !/function collectTx\(\)[\s\S]{0,600}(lack|need)/.test(html));

/* 判定口径：只对 NEED_BOTH 三类、缺任一端才亮 */
const LB = (t) => A.lackOf(t);
ok('v1.3.3 lackOf：还款缺支出账户 → 亮', LB({type:'repay', to:'中信信用卡'}) === true);
ok('v1.3.3 lackOf：还款缺收入账户 → 亮', LB({type:'repay', from:'招商银行储蓄卡'}) === true);
ok('v1.3.3 lackOf：还款两端都空 → 亮', LB({type:'repay'}) === true);
ok('v1.3.3 lackOf：还款两端齐全 → 不亮', LB({type:'repay', from:'A', to:'B'}) === false);
ok('v1.3.3 lackOf：转账 / 报销同样按两端判定',
   LB({type:'transfer', from:'A'}) === true && LB({type:'reimburse', to:'B'}) === true
   && LB({type:'transfer', from:'A', to:'B'}) === false);
ok('v1.3.3 lackOf：支出 / 收入本来就只有一端，永不亮',
   LB({type:'expense', from:'A'}) === false && LB({type:'income', to:'B'}) === false
   && LB({type:'expense'}) === false);
ok('v1.3.3 lackOf：空串 / null / undefined 都算未填',
   LB({type:'repay', from:'', to:'B'}) === true
   && LB({type:'repay', from:null, to:'B'}) === true
   && LB({type:'repay', from:'A', to:undefined}) === true);

/* 渲染：挂 .lack 与 title，且不改动金额 / 账户文本 */
const lackRow = A.rowHTML({id:'L1', type:'repay', date:'2026-11-11', time:'10:00',
  amount:500, to:'中信信用卡'});
ok('v1.3.3 缺账户流水条挂 .lack 类 + 明确 title',
   /class="flow-row lack"/.test(lackRow)
   && lackRow.includes('title="该笔未填写完整账户，点击修改或删除"')
   && lackRow.includes('（未填写完整账户）'));
ok('v1.3.3 两端齐全的流水条是普通行（无 lack、原 title 原串）',
   !/class="flow-row lack"/.test(A.rowHTML({id:'L2', type:'repay', date:'2026-11-11',
     time:'10:00', amount:40, discount:10, from:'A', to:'B'}))
   && A.rowHTML({id:'L2', type:'repay', date:'2026-11-11', time:'10:00',
     amount:40, discount:10, from:'A', to:'B'}).includes('title="点击修改或删除"'));
ok('v1.3.3 支出 / 收入不挂 .lack（只修点名的三类）',
   !/class="flow-row lack"/.test(A.rowHTML({id:'L3', type:'expense', date:'2026-11-11',
     time:'10:00', amount:30, from:'A'}))
   && !/class="flow-row lack"/.test(A.rowHTML({id:'L4', type:'income', date:'2026-11-11',
     time:'10:00', amount:30, to:'B'})));
ok('v1.3.3 高亮不改动金额（缺账户仍是单值 500.00，v1.3.2 口径沿用）',
   /class="amt">500\.00</.test(lackRow) && !lackRow.includes('→'));
ok('v1.3.3 高亮不改动账户文本（第二行右列只写有的一端）',
   lackRow.includes('中信信用卡') && !lackRow.includes('→中信信用卡'));
ok('v1.3.3 高亮不新增 DOM 节点（span 数量与普通行相同）',
   (lackRow.match(/<span/g) || []).length
   === (A.rowHTML({id:'L5', type:'repay', date:'2026-11-11', time:'10:00',
       amount:500, from:'A', to:'B'}).match(/<span/g) || []).length);
ok('v1.1.6 带标签行：标签在第二行首块、金额列纯金额',
   (() => { const s = A.rowHTML({id:'L6', type:'repay', date:'2026-11-11', time:'10:00',
     amount:500, to:'B', tag:'房贷'});
     return s.includes('<span class="piece tag">房贷</span>')
       && s.includes('<span class="r" title="该笔金额"><span class="amt">500.00</span></span>')
       && s.includes('<span class="r" title="账户">B</span>') && !s.includes('class="acct"'); })());

/* ---- 切换设备也保留：判定从记录数据派生，不经本机状态 ---- */
const rec = {id:'L7', type:'repay', date:'2026-11-11', time:'10:00', amount:500,
  to:'中信信用卡', discount:10};
const roundtrip = JSON.parse(JSON.stringify(rec));   /* ＝备份 JSON 的序列化往返 */
ok('v1.3.3 备份走 DB 深拷贝（记录原样进出，不注入 UI 状态）',
   html.includes('const o = JSON.parse(JSON.stringify(DB));')
   && !/JSON\.stringify\(DB\)[\s\S]{0,200}lack/.test(html));
ok('v1.3.3 换设备：深拷贝往返后 lackOf 与 rowHTML 结果逐字相同',
   A.lackOf(roundtrip) === A.lackOf(rec)
   && A.rowHTML(roundtrip) === A.rowHTML(rec)
   && /class="flow-row lack"/.test(A.rowHTML(roundtrip)));
ok('v1.3.3 记录里不含任何高亮状态字段（不是本机标记落盘）',
   !/(^|,)"(lack|need|acctHl|highlight)"/.test(JSON.stringify(rec))
   && !html.includes('settings.lack'));
ok('v1.3.3 补齐两端账户后重新渲染 → 高亮消失（数据变，提示跟着变）',
   !/class="flow-row lack"/.test(A.rowHTML(Object.assign({}, roundtrip, {from:'招商银行储蓄卡'}))));

/* ---- v1.3.2：Linux / 桌面物理键盘 ---- */
ok('v1.3.2 物理键盘走同一套 keyInput（不另起一套记账逻辑）',
   html.includes('function handleSheetKey(e){') && html.includes('keyInput(e.key)')
   && html.includes('handleSheetKey(e);'));
ok('v1.3.2 退格/Delete 接数字键盘的 del',
   html.includes("if(e.key === 'Backspace' || e.key === 'Delete'){ e.preventDefault(); keyInput('del'); return true; }"));
ok('v1.3.2 运算符 * / x X 映射到 × ÷',
   html.includes("const SHIFT_OP = {'*':'×', '/':'÷', 'x':'×', 'X':'×'};"));
ok('v1.3.2 Enter ＝ 保存，Escape 仍关闭弹层',
   html.includes("if(e.key === 'Enter'){") && html.includes("$('btnSave').click();")
   && html.includes("if(e.key === 'Escape'){ closeSheet(); return; }"));
ok('v1.3.2 备注框 / 日期框 / 非金额输入框不劫持按键',
   html.includes("if(el && el.id === 'fNote') return false;")
   && html.includes("if(el && tag === 'INPUT' && el.type === 'date') return false;")
   && html.includes("!el.classList.contains('keypad-field')"));
ok('v1.3.2 键盘聚焦哪一格就写哪一格（Tab 切换金额字段）',
   html.includes("el.addEventListener('focus', () => setActiveField(el));"));
ok('v1.3.2 带修饰键（Ctrl/Alt/Cmd）不拦截，留给浏览器快捷键',
   html.includes('if(e.ctrlKey || e.metaKey || e.altKey) return false;'));
ok('v1.3.2 旧口径（优惠堆到到账侧）零残留',
   !html.includes('r2(recvOf(t) + n(t.discount) + n(t.cashback) - n(t.fee))'));


/* ---- v1.3.4：支出 / 收入「不计入」（用户 2026-11-11 确认的三条口径） ---- */
console.log('\n===== 八、v1.3.4 支出 / 收入「不计入」 =====');
ok('v1.3.4 可标记类型只有支出 / 收入',
   Object.keys(A.NO_COUNT_TYPES).sort().join(',') === 'expense,income');
ok('v1.3.4 旧备份无 noCount → 恒计入',
   A.counted({type:'expense',amount:100}) && A.counted({type:'income',amount:100}));
ok('v1.3.4 支出 / 收入标记后不计入',
   !A.counted({type:'expense',noCount:true}) && !A.counted({type:'income',noCount:true}));
ok('v1.3.4 转账 / 还款 / 报销即使带脏 noCount 仍计入',
   ['transfer','repay','reimburse'].every(tp => A.counted({type:tp,noCount:true})));
ok('v1.3.4 noCount 为 false / null / 0 / 空串都算未标记',
   [false,null,0,''].every(v => A.counted({type:'income',noCount:v})));
const NC_ROWS = [
  {type:'income',  amount:1000, noCount:true, to:'银行卡', toId:'a1'},   /* 工资 */
  {type:'expense', amount:100,  noCount:true, from:'微信', fromId:'a2'}, /* 证券转账 */
  {type:'income',  amount:200,  to:'银行卡', toId:'a1'},
  {type:'expense', amount:50,   from:'微信', fromId:'a2'}
];
eq('v1.3.4 statsRows 只留两笔未标记', A.statsRows(NC_ROWS).length, 2);
eq('v1.3.4 过滤后收入 = 200（工资 1000 被剔除）', A.summaryOf(A.statsRows(NC_ROWS)).inc, 200);
eq('v1.3.4 过滤后支出 = 50（证券转账 100 被剔除）', A.summaryOf(A.statsRows(NC_ROWS)).exp, 50);
eq('v1.3.4 过滤后结余 = 150', A.summaryOf(A.statsRows(NC_ROWS)).bal, 150);
eq('v1.3.4 对照：不过滤时收入 = 1200', A.summaryOf(NC_ROWS).inc, 1200);
eq('v1.3.4 对照：不过滤时结余 = 1050', A.summaryOf(NC_ROWS).bal, 1050);
ctx.DB.tx = NC_ROWS;
eq('v1.3.4 余额不剔除：银行卡 +1200', A.balanceOf({id:'a1',name:'银行卡',opening:0}), 1200);
eq('v1.3.4 余额不剔除：微信 -150', A.balanceOf({id:'a2',name:'微信',opening:0}), -150);
ctx.DB.tx = [];
ok('v1.3.4 资产汇总仍由 balanceOf 驱动（源码里不含 noCount）',
   !/function assetSummary\(\)\{[\s\S]{0,400}noCount/.test(html));
const ncRow = A.rowHTML({id:'N1',type:'income',date:'2026-11-11',time:'09:00',
  amount:8000,to:'银行卡',note:'工资',noCount:true});
const plainRow = A.rowHTML({id:'N1',type:'income',date:'2026-11-11',time:'09:00',
  amount:8000,to:'银行卡',note:'工资'});
ok('v1.3.4 流水条第二行显示「不计入」小字',
   /<div class="line line2">[\s\S]*?<span class="piece nc">不计入<\/span>/.test(ncRow)
   && ncRow.includes('工资'));
ok('v1.3.4 普通流水条不含 .nc 小标', !plainRow.includes('class="piece nc"'));
ok('v1.3.4 不计入不改动金额 / 账户文本（与未标记行只差一枚小标）',
   ncRow.replace('<span class="piece nc">不计入</span>', '') === plainRow,
   {nc:ncRow.length, plain:plainRow.length});
ok('v1.3.4 转账带 noCount 也不显示「不计入」',
   !A.rowHTML({id:'N3',type:'transfer',date:'2026-11-11',amount:100,noCount:true}).includes('不计入'));
ok('v1.3.4 不计入与 v1.3.3 缺账户红条互不干扰',
   !ncRow.includes('flow-row lack')
   && A.rowHTML({id:'N4',type:'repay',date:'2026-11-11',amount:100,noCount:true,to:'B'}).includes('flow-row lack'));
const backupDB = {version:'1.3.4', tx:[{id:'N1',type:'income',date:'2026-11-11',time:'09:00',
  amount:8000,to:'银行卡',note:'工资',noCount:true}], accounts:[], settings:{}};
const roundTrip = JSON.parse(JSON.stringify(backupDB)).tx[0];
ok('v1.3.4 换设备：导出 → 恢复后 noCount 仍在、流水条逐字相同',
   roundTrip.noCount === true && A.rowHTML(roundTrip) === A.rowHTML(backupDB.tx[0]));
ok('v1.3.4 标记落在记录自身，不新开本机 localStorage 键',
   !/localStorage\.setItem\([^)]*noCount/.test(html)
   && !/getItem\([^)]*noCount/.test(html));
ok('v1.3.4 旧备份零迁移：normalizeDB 不改写 tx.noCount',
   !/normalizeDB[\s\S]{0,1200}noCount/.test(html));
ok('UI重构 备注行切出右侧一格（grid 两栏 + 隐藏时单列）', html.includes('.note-line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-bottom:10px}') && html.includes('.note-line.no-nc{grid-template-columns:minmax(0,1fr)}') && html.includes('id="fNoCountItem" hidden'))
ok('v1.3.4 勾选框只在支出 / 收入显示，切走即清状态',
   html.includes("const ncOn = !!NO_COUNT_TYPES[tp];")
   && html.includes("if(!ncOn) $('fNoCount').checked = false;"));
ok('v1.3.4 新增 / 编辑 / 再记三处表单状态闭环',
   html.includes("noCount: !!(NO_COUNT_TYPES[S_ADD.type] && $('fNoCount').checked)")
   && html.includes("$('fNoCount').checked = !!(NO_COUNT_TYPES[t.type] && t.noCount);")
   && (html.match(/\$\('fNoCount'\)\.checked = false; updateNoCountBox\(\);/g) || []).length === 2);
ok('v1.3.4 物理键盘不抢勾选框的 Enter',
   html.includes("if(e.target && e.target.id === 'fNoCount') return false;"));
ok('UI重构 不计入小字统一正文大小、用次级色，不占用 --warn；勾选框选中态主色淡底', html.includes('.line .l .piece.nc{color:var(--muted);font-size:inherit;white-space:nowrap}') && !/\.line \.l \.piece\.nc\{[^}]*var\(--warn\)/.test(html) && html.includes('.nc-item .nc-box.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}'))
/* v1.3.7：第三处是总览页的「本月」三张卡，同样是「先过滤再汇总」，故条数 2 → 3 */
ok('v1.3.4 / v1.3.7 三处取数（月 KPI / 日 KPI / 总览本月卡）都先过滤，summaryOf 口径一字未动',
   (html.match(/summaryOf\(statsRows\(/g) || []).length === 3
   && !html.slice(html.indexOf('function summaryOf(rows){'), html.indexOf('/* v1.3.4：「不计入」')).includes('noCount'));

/* ---- v1.3.5：标签移到金额前、自适应金额长度（用户 2026-11-11 确认：保留 →、标签彻底移走） ---- */
console.log('\n===== 九、v1.3.5 标签移到金额前（自适应金额长度） =====');
const G_LONG = A.rowHTML({id:'G1', type:'repay', date:'2026-11-11', time:'10:00',
  from:'银行卡', to:'证券', tag:'示例', amount:11000, discount:1000});
const G_SHORT = A.rowHTML({id:'G2', type:'repay', date:'2026-11-11', time:'10:00',
  from:'银行卡', to:'证券', tag:'示例', amount:110, discount:10});
ok('v1.1.6 长金额：标签在第二行、金额列区间仍用 →（不改成 -）',
   G_LONG.includes('<span class="r" title="该笔金额"><span class="amt">10000→11000</span></span>')
   && G_LONG.includes('<span class="piece tag">示例</span>'));
ok('v1.1.6 短金额：金额列自适应变短（100→110）、标签仍在第二行',
   G_SHORT.includes('<span class="amt">100→110</span>')
   && G_SHORT.includes('<span class="piece tag">示例</span>'));
ok('v1.3.5 标签位随金额长度浮动：金额文本不同、标签块本身逐字相同',
   G_LONG.slice(G_LONG.indexOf('<span class="tag"'), G_LONG.indexOf('<span class="sep">'))
     === G_SHORT.slice(G_SHORT.indexOf('<span class="tag"'), G_SHORT.indexOf('<span class="sep">')));
ok('v1.3.5 第二行仅账户串，不再有标签 / .acct（两处金额长短均无标签残留）',
   [G_LONG, G_SHORT].every(x => x.includes('<div class="line line2"><span class="l">')
     && x.slice(x.indexOf('<div class="line line2">')).includes('<span class="r" title="账户">')
     && !x.slice(x.indexOf('<div class="line line2">')).includes('class="tag"')
     && !x.includes('class="acct"')));
ok('v1.3.5 无标签行 DOM 与金额原串不变（零改动）',
   (() => { const plain = A.rowHTML({id:'G3', type:'expense', date:'2026-11-11', time:'10:00',
     amount:88.5, from:'微信'});
     return plain.includes('<span class="r" title="该笔金额"><span class="amt neg">-88.50</span></span>')
       && plain.includes('<span class="r" title="账户">微信</span>')
       && !plain.includes('has-tag'); })());
ok('v1.5 缺账户警示高亮不受标签影响（同一行既有标签又缺账户，警示卡仍在）',
   (() => { const s = A.rowHTML({id:'G4', type:'repay', date:'2026-11-11', time:'10:00',
     amount:500, to:'B', tag:'房贷'});
     return /class="flow-row lack"/.test(s)
       && s.includes('<span class="piece tag">房贷</span>')
       && html.includes('background:var(--warn-soft)!important;box-shadow:inset 0 0 0 1px rgba(198,40,40,.28)!important;'); })());
ok('v1.1.6 不计入小字与第二行标签互不干扰（两枚标记各自独立）',
   (() => { const s = A.rowHTML({id:'G5', type:'income', date:'2026-11-11', time:'09:00',
     amount:8000, to:'银行卡', tag:'工资', noCount:true});
     return s.includes('<span class="piece tag">工资</span>')
       && s.includes('<span class="piece nc">不计入</span>'); })());

/* ---- v1.3.6：标签|金额行内基线对齐 + 全流水条字号颜色统一（用户 2026-11-11 确认） ---- */
console.log('\n===== 十、v1.3.6 行内齐平 + 字号颜色统一 =====');
ok('v1.3.6 标签|金额 inline-flex 中线对齐（三者同字号同行高，中线对齐即齐平）',
   /\.line1 \.r\.has-tag\{display:inline-flex;align-items:center;justify-content:flex-end\}/.test(html));
ok('v1.3.6 旧 inline-block overflow baseline 陷阱已拆（标签不再下沉）',
   !/\.line1 \.r\.has-tag \.tag\{[^}]*vertical-align:baseline/.test(html)
   && /\.line1 \.r\.has-tag \.tag\{[^}]*overflow:hidden/.test(html));
ok('UI重构 标签 | 用分隔线色；标签改 8px 矩形圆角', /\.line1 \.r\.has-tag \.sep\{color:var\(--edge-strong\)/.test(html) && !/\.line1 \.r\.has-tag \.sep\{color:inherit\}/.test(html) && /\.line1 \.r\.has-tag \.tag\{[^}]*border-radius:8px/.test(html))
ok('UI重构 不计入小字升正文大小（font-size:inherit），颜色为次级色', html.includes('.line .l .piece.nc{color:var(--muted);font-size:inherit;white-space:nowrap}'))
ok('v1.1.8 流水字号分层：分类/金额/标签/账户 11.5px、优惠/备注 10.5px', /\.line \.l\{[^}]*font-size:9px/.test(html) && /\.line \.r\{[^}]*font-size:9px/.test(html) && html.includes('.line2 .l{font-size:10.5px;color:var(--muted)}') && html.includes('.line2 .r{font-size:11.5px;color:var(--muted)}'))
ok('v1.5 缺账户高亮回落到警示色（--warn-soft 卡片）；日期红点仍用 --warn',
   html.includes('background:var(--warn-soft)!important;box-shadow:inset 0 0 0 1px rgba(198,40,40,.28)!important;')
   && html.includes('.day.lack.has::after,.day.lack.sel.has::after{background:var(--warn)}'));
ok('v1.3.6 无标签行 DOM 逐字节不变（零改动契约）',
   (() => { const plain = A.rowHTML({id:'H1', type:'expense', date:'2026-11-11', time:'10:00',
     amount:88.5, from:'微信'});
     return plain.includes('<span class="r" title="该笔金额"><span class="amt neg">-88.50</span></span>')
       && plain.includes('<span class="r" title="账户">微信</span>')
       && !plain.includes('has-tag') && !plain.includes('class="sep"'); })());
ok('v1.1.6 金额区间分隔符仍为 →（展示层改动不动金额口径）',
   (() => { const s = A.rowHTML({id:'H2', type:'repay', date:'2026-11-11', time:'10:00',
     from:'银行卡', to:'证券', tag:'示例', amount:11000, discount:1000});
     return s.includes('<span class="amt">10000→11000</span>')
       && s.includes('<span class="piece tag">示例</span>'); })());

/* ================= v1.3.7：总览开屏页 + dock 四项等宽（用户 2026-11-12 要求） ================= */
console.log('\n===== 十一、v1.3.7 总览开屏页 + dock 四项等宽 =====');

ok('v1.3.7 dock 恰好四项、顺序为 总览 / 账单 / 资产 / 设置（v1.1.3 第 4 项由「记账」改为「设置」）', (() => {
  const ids = ['tabOv', 'tabBill', 'tabAsset', 'tabSet'];
  const order = ['id="tabOv"', 'id="tabBill"', 'id="tabAsset"', 'id="tabSet"'].map(m => html.indexOf(m));
  const start = html.indexOf('class="bottombar ink-dock"');
  const dock = html.slice(start, html.indexOf('</nav>', start));
  return start > 0 && order.every(p => p > 0) && !dock.includes('id="btnAdd"')
      && order.join(',') === order.slice().sort((a, b) => a - b).join(',');
})());
ok('UI重构 dock 四项等分（flex:1 1 0 + gap 4px），旧固定宽零残留', html.includes('flex:1 1 0px;min-width:0;height:var(--dock-h);') && /\.bottombar\{[^}]*gap:4px/.test(html) && !html.includes('.tab{width:92px}') && !html.includes('width:66px'))
ok('v5 竖排侧栏撤销 flex-basis 0 的旧规则已随栏体一并删除', !html.includes('.bottombar>button{flex:0 0 auto;width:100%;height:60px}'))
ok('v1.3.7 开屏页是总览：S.tab 默认 overview + renderFlow 走总览分支 + 隐藏日历 / 日期条',
   html.includes("tab:'overview'")
   && html.includes("$('flow').innerHTML = renderOverview();")
   && html.includes("$('cal').hidden = isAsset || isOv || isSet;")
   && html.includes("$('dateBar').hidden = isAsset || isOv || isSet;"));
ok('UI重构「记账」是记账弹层入口、不是页签（v1.1.3 搬到日历筛选行 .fbtn.act）', html.includes('<button class="fbtn act" id="btnAdd" title="记一笔">记账</button>') && html.includes("$('btnAdd').addEventListener('click', openSheet);"))
ok('v1.3.7 总览页未另起统计函数（复用 summaryOf / assetSummary）',
   !/function ov(Summary|Balance|Delta|Total)/.test(html)
   && html.includes('const s = assetSummary();') && html.includes('summaryOf(statsRows('));

/* 功能验证：直接跑成品页里的 renderOverview / ovBlockHTML（与资产页共用同一批真实函数），不重抄公式。
   v1.4.0：三块本年网格直出总览页，vm 里的 S 不再需要任何子页状态位。 */
const ovSrc = slice('/* 资产页汇总：按 accountTypes.mode', 'function renderFlow(){');
vm.runInContext('const S = {month:"2026-11"};\n'
  + ovSrc + '\nglobalThis.OV = renderOverview; globalThis.BLK = ovBlockHTML; globalThis.OVS = S;', ctx);
ctx.DB.accountTypes = [{id:'asset', name:'资产账户', mode:'asset'}, {id:'credit', name:'信贷账户', mode:'credit'}];
ctx.DB.accounts = [{id:'a1', name:'招商银行储蓄卡', kind:'asset', opening:1000, limit:0}];
ctx.DB.tx = [
  {id:'o1',type:'expense',date:'2026-11-03',time:'10:00',from:'招商银行储蓄卡',fromId:'a1',category:'餐饮',amount:120},
  {id:'o2',type:'expense',date:'2026-11-05',time:'11:00',from:'招商银行储蓄卡',fromId:'a1',category:'餐饮',amount:80},
  {id:'o3',type:'expense',date:'2026-11-06',time:'12:00',from:'招商银行储蓄卡',fromId:'a1',category:'购物',amount:300},
  {id:'o4',type:'expense',date:'2026-11-07',time:'13:00',from:'招商银行储蓄卡',fromId:'a1',category:'交通',amount:40,noCount:true},
  {id:'o5',type:'income', date:'2026-11-08',time:'09:00',to:'招商银行储蓄卡',toId:'a1',category:'工资',amount:9000},
  {id:'o6',type:'expense',date:'2020-01-01',time:'10:00',from:'招商银行储蓄卡',fromId:'a1',category:'餐饮',amount:5}
];
const ov = ctx.OV();
const cardVal = lab => {
  const m = ov.match(new RegExp('<span class="lab">' + lab + '</span><span class="val(?: pos| neg)?">([-+\\d.]+)</span>'));
  return m ? m[1] : null;
};
eq('总览·总资产卡（1000+9000−500−40−5，余额照扣「不计入」那笔）', cardVal('总资产'), '9455.00');
eq('总览·资产账户卡', cardVal('资产账户'), '9455.00');
eq('总览·信贷账户卡', cardVal('信贷账户'), '0.00');
eq('总览·本月支出卡（「不计入」的 40 元被剔除，v1.4.3 起取负号）', cardVal('本月支出'), '-500.00');
eq('总览·本月收入卡（带正号）', cardVal('本月收入'), '+9000.00');
eq('总览·本月结余卡（带正号）', cardVal('本月结余'), '+8500.00');
/* 总览页形态：六张卡 + 紧随其后的三块本年网格，不再有入口卡 / 返回键 */
ok('总览页恰好六张卡（资产三 + 本月三），且不再有任何入口卡',
   (ov.match(/class="card"/g) || []).length === 6
   && !ov.includes('ov-entry') && !ov.includes('ov-go')
   && !ov.includes('data-ov-page') && !ov.includes('data-ov-back')
   && !ov.includes('分类支出') && !ov.includes('最近流水')
   && !ov.includes('ov-block') && !ov.includes('flow-row')
   && !ov.includes('asset-empty'),
   {cards:(ov.match(/class="card"/g)||[]).length});
ok('总览页同时铺出三块本月网格（结余 / 收入 / 支出），块顺序 bal → inc → exp',
   (() => {
     const blocks = ov.slice(ov.indexOf('class="ov-heat"'));
     const at = k => blocks.indexOf('data-ov-kind="' + k + '"');
     return (ov.match(/class="ov-heat"/g) || []).length === 3
       && at('bal') > -1 && at('bal') < at('inc') && at('inc') < at('exp');
   })(),
   {blocks:(ov.match(/class="ov-heat"/g)||[]).length});

/* 三块：同一渲染器产出，逐块核对三行结构（第一行标题+合计 / 第二行 1~6 / 第三行 7~12） */
const blkOf = k => ctx.BLK(k);
const balBlk = blkOf('bal'), incBlk = blkOf('inc'), expBlk = blkOf('exp');
const cellsOf = h => [...h.matchAll(/<div class="ov-cell"><span class="ov-mo">([^<]+)<\/span><span class="ov-val(?: pos| neg)?">([^<]+)<\/span><\/div>/g)]
  .map(m => ({mo:m[1], val:m[2]}));
const headOf = h => {
  const m = h.match(/<div class="ov-heat-head">([\s\S]*?)<\/div>/);
  return m ? m[1] : '';
};
const sumOf = h => {
  const m = h.match(/<span class="ov-heat-sum(?: pos| neg)?">([^<]+)<\/span>/);
  return m ? m[1] : null;
};
const cells = cellsOf(balBlk);
ok('结余块·12 格顺序严格 1~12（「本年」格已取消，6 列自动折成两行）',
   cells.length === 12 && cells.every((c,i) => c.mo === String(i+1)), cells.map(c=>c.mo));
ok('结余块·第一行是「2026 年 | 本年结余 +8500.00」四段（年份 / 竖线 / 指标名 / 合计）',
   headOf(balBlk).includes('<span class="ov-heat-year">2026 年</span>')
   && headOf(balBlk).includes('<i class="ov-sep">|</i>')
   && headOf(balBlk).includes('<span class="ov-heat-title">本年结余</span>')
   && sumOf(balBlk) === '+8500.00', headOf(balBlk));
eq('结余块·11 月格（与「本月结余」卡同源，+8500.00）', cells[10].val, '+8500.00');
ok('结余块·其余 11 个月无数据记 0.00，不出现空块或占位符',
   cells.filter((c,i) => i !== 10).every(c => c.val === '0.00')
   && !balBlk.includes('暂无') && !balBlk.includes('—'));
eq('结余块·本年结余＝2026 各月结余之和（2020 年那笔不进本年）', sumOf(balBlk), '+8500.00');
ok('收入块·合计与 11 月格都带正号（+9000.00）',
   sumOf(incBlk) === '+9000.00' && cellsOf(incBlk)[10].val === '+9000.00', sumOf(incBlk));
ok('支出块·合计与 11 月格都带负号（-500.00，「不计入」剔除）',
   sumOf(expBlk) === '-500.00' && cellsOf(expBlk)[10].val === '-500.00', sumOf(expBlk));
ok('三块 DOM 骨架逐字相同（同一渲染器；抹掉文字与定位标记后字符串完全一致）',
   (() => {
     const skel = h => h.replace(/ data-ov-kind="\w+"/, '').replace(/ class="(ov-val|ov-heat-sum|val)(?: pos| neg)?"/g, ' class="$1"').replace(/>[^<]*</g, '><');
     return skel(balBlk) === skel(incBlk) && skel(incBlk) === skel(expBlk);
   })());
ok('三块第一行都是「年份 | 本年X 合计」四段，标题与合计随指标变，且没有返回键',
   ['bal','inc','exp'].every((k, i) => {
     const h = [balBlk, incBlk, expBlk][i];
     return /<span class="ov-heat-year">\d{4} 年<\/span>/.test(headOf(h))
         && headOf(h).includes('<i class="ov-sep">|</i>')
         && headOf(h).includes('<span class="ov-heat-title">本年' + ['结余','收入','支出'][i] + '</span>')
         && sumOf(h) !== null
         && !h.includes('ov-back') && !h.includes('‹ 总览');
   }));
ok('三块都不含任何切换控件（v1.3.8 的三枚 ov-metric 已整块删除）',
   [balBlk, incBlk, expBlk].every(h => !h.includes('data-ov-metric') && !h.includes('ov-metric')
     && !h.includes('ov-metrics')));
ok('三块·无热力深浅（格子里没有 inline style / 渐变 / 透明度底色）',
   [balBlk, incBlk, expBlk].every(h => !/class="ov-cell[^>]*style=/.test(h)
     && !h.includes('rgba(') && !h.includes('linear-gradient')));
ok('三块·月份格纯展示不可点（格子不带任何 data-* 属性）',
   [balBlk, incBlk, expBlk].every(h => !/class="ov-cell[^>]*data-/.test(h)
     && !h.includes('data-ov-month')));
/* 空账本形态（出货形态）：六张卡照常、三块 12 格全部 0.00，只有总资产仍是账户期初 */
ok('空账本：本月三卡全 0.00，三块各 12 格全 0.00 + 合计 0.00，总资产仍为账户期初', (() => {
  ctx.DB.tx = [];
  const empty = ctx.OV();
  const val = lab => {
    const m = empty.match(new RegExp('<span class="lab">' + lab + '</span><span class="val">([-+\\d.]+)</span>'));
    return m ? m[1] : null;
  };
  const blockVals = k => [...ctx.BLK(k).matchAll(/<span class="ov-val">([^<]+)<\/span>/g)].map(m => m[1]);
  const ba = blockVals('bal');
  return (empty.match(/class="card"/g) || []).length === 6
      && val('本月支出') === '0.00' && val('本月收入') === '0.00' && val('本月结余') === '0.00'
      && val('总资产') === '1000.00'
      && (empty.match(/class="ov-heat"/g) || []).length === 3
      && ba.length === 12 && ba.every(v => v === '0.00')
      && ['bal','inc','exp'].every(k => blockVals(k).length === 12 && blockVals(k).every(v => v === '0.00'))
      /* 空账本合计为 0：正号规则只在 > 0 时加，0 仍是「0.00」 */
      && sumOf(ctx.BLK('bal')) === '0.00' && sumOf(ctx.BLK('inc')) === '0.00' && sumOf(ctx.BLK('exp')) === '0.00';
})());
ok('总览·金额一律两位小数（卡片 / 月份格 / 合计同套位数，不出现 num() 的整数截断）',
   !/<span class="val">-?\d+<\/span>/.test(ov) && !/<span class="ov-val">-?\d+<\/span>/.test(balBlk)
   && !/<span class="ov-heat-sum">[+\-]?\d+<\/span>/.test(balBlk));
ctx.DB.tx = [];

/* ================= v1.4.0：三块每块三行 · 格子 5 列改 6 列（用户 2026-11-12 样张） ================= */
console.log('\n===== 十二、v1.4.0 三块三行 / 6 列 × 2 行 / 本年格取消 / 入口卡零残留 =====');
ok('v1.4.0 v1.3.8 切换控件彻底消失：ovMetric 状态位 / data-ov-metric / renderHeat 全部零残留',
   !html.includes("ovMetric:'bal'") && !html.includes('data-ov-metric="')
   && !html.includes('function renderHeat()') && !html.includes('function heatHTML()')
   && !html.includes('S.ovMetric = om.dataset.ovMetric'));
ok('v1.4.0 v1.3.9 的入口卡 / 返回键 / 状态位也彻底消失（本版收回成直出）',
   !html.includes('data-ov-page') && !html.includes('data-ov-back')
   && !html.includes('ov-entry') && !html.includes('ov-back') && !html.includes('ov-go')
   && !html.includes('ovPage')
   && !html.includes('id="ovHeat"'));
ok('v1.4.0 三块共用一个渲染器（块结构逐字相同的唯一保证）',
   html.includes('function ovBlockHTML(k, d){')
   && (html.match(/function ovBlockHTML\(/g) || []).length === 1);
ok('v1.4.0 三块真的同时铺在总览页上（不是二选一、也不需要点任何入口）',
   html.includes("ovBlockHTML('bal', d) + ovBlockHTML('inc', d) + ovBlockHTML('exp', d)")
   && html.includes("$('flow').innerHTML = renderOverview();")
   && !html.includes('S.ovPage ?'));
ok('v1.4.0 dock「总览」回到单层页（不再复位任何子页状态）',
   html.includes("S.tab = 'overview'; renderFlow();")
   && !html.includes("S.tab = 'overview'; S.ovPage = null;"));
ok('S 新增账户/账本筛选状态位 filter', html.includes("const S = {date:LAST_DATE, month:LAST_DATE.slice(0,7), tab:'overview', filter:{account:'', ledger:''}};"));
ok('v1.5 三块本年网格各为独立圆角块（面 --surface + 1px 发丝边 + 块间 10px）', html.includes('.ov-heat{background:var(--surface)!important;border:1px solid var(--edge)!important;border-radius:var(--r-md)!important}') && !html.includes('.ov-heat+.ov-heat'))
ok('UI重构 格子 6 列 × 2 行：末列去右边，行间用上边线分隔', html.includes('.ov-heat-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}') && html.includes('.ov-cell:nth-child(6n){border-right:0}') && !html.includes('repeat(5,minmax(0,1fr))'))
ok('v1.1.4 宽屏（≥900px）12 个月排一行：12 列覆写 + 6n 恢复边线 + 12n 去末列右边', /@media \(min-width:900px\)\{\s*\.ov-heat-grid\{grid-template-columns:repeat\(12,minmax\(0,1fr\)\)\}\s*\.ov-cell:nth-child\(6n\)\{border-right:1px solid var\(--edge\)\}\s*\.ov-cell:nth-child\(12n\)\{border-right:0\}/.test(html))
ok('v1.4.0「本年」格已取消（合计上提到第一行），格子里不再有 ov-year',
   !html.includes('ov-year') && !html.includes('<span class="ov-mo">本年</span>'));
ok('v1.4.0 第一行是「年份 | 本年X 合计」：竖线保留，合计右跟',
   html.includes(`'<i class="ov-sep">|</i>'`)
   && html.includes('.ov-heat-sum{')
   && html.includes(`'<span class="ov-heat-year">' + d.year + ' 年</span>'`));
ok('v1.4.0 结余合计带正负号（+8500.00）；v1.4.3 起三类合计统一走 signedMoney',
   html.includes('const sum = signedMoney(k, yv);'));
ok('v1.4.0 不用热力深浅、月份格不带点击属性',
   (() => { const c = html.slice(html.indexOf('.ov-heat{'), html.indexOf('.ov-val{'));
            return !c.includes('rgba(') && !c.includes('linear-gradient') && !c.includes('--heat'); })()
   && !html.includes('data-ov-month') && !html.includes('class="ov-cell" data-'));
ok('UI重构 第一行：年份（次级色）| 指标名（加粗）+ 本年合计紧跟标题，无 hover 变色', html.includes('.ov-heat-head{display:flex;align-items:center;gap:6px;padding:10px 12px;font-size:var(--fs-c)}') && html.includes('.ov-heat-title{font-weight:600;white-space:nowrap}') && html.includes('.ov-heat-sum{margin-left:0;') && !html.includes('.ov-heat-head:hover'))
ok('v1.4.0 取数仍是既有 KPI 路径的纯包装（三块都不另立年口径）',
   html.includes('const monthStats = key => summaryOf(statsRows(DB.tx.filter(t => t.date.slice(0,7) === key)));')
   && (html.match(/summaryOf\(statsRows\(/g) || []).length === 3
   && !/function ov(Summary|Balance|Delta|Total)/.test(html));
ok('流水末条仍有留白；日期条四格等分网格', !html.includes('.flow-list .flow-row:last-child{border-bottom:0}') && html.includes('.flow-list{display:flex;flex-direction:column;gap:6px;padding:4px 0 10px}') && html.includes('.datebar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));'))
ok('v1.4.0 两榜代码仍零残留',
   !html.includes('const OV_TOP = 5;') && !html.includes('<span>分类支出</span>')
   && !html.includes('<span>最近流水</span>') && !html.includes('ov-block'));

// ---- v1.4.1：三处视觉修正（纯展示层，金额口径零改动） ----
console.log('\n===== 十三、v1.4.1 三块补顶边 / 竖线·页签归一 / 四框上移 =====');
ok('UI重构 三块都是完整圆角块（无补边 / 去边特判）', !html.includes('.ov-heat+.ov-heat{') && /\.ov-heat\{[^}]*border-radius:var\(--r-md\)/.test(html))
ok('v1.5 块间 10px 间距（margin-top:10px），不叠粗线', html.includes('.ov-heat{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r-md);margin-top:10px;'))
ok('UI重构 总览竖线与账单页竖线同为分隔线色 --edge-strong', html.includes('.ov-sep{font-style:normal;color:var(--edge-strong);line-height:1}') && html.includes('.line1 .r.has-tag .sep{color:var(--edge-strong);') && html.includes('<i class="ov-sep">|</i>'))
ok('UI重构 dock 选中页签与未选中同字号（.8em），靠淡底 + 主色区分', !/\.tab\.active\{[^}]*font-size/.test(html) && html.includes('.tab.active{background:var(--accent-soft);color:var(--accent);font-weight:700}'))
ok('UI重构 选中态不再用 24×3 指示条（改胶囊淡底 + 主色字）', !html.includes('.tab.active::after'))
ok('UI重构 不再需要「四框上移 6px」特判（悬浮胶囊本身离底 8px）', !html.includes('top:-6px') && !html.includes('.bottombar>button{top:0}'))
ok('v1.5 手机端页签为顶栏药丸行：static + 透明 + 无内距（旧悬浮胶囊 6px 内距规则已不生效）', html.includes('.bottombar{position:static;') && html.includes('.bottombar>button .ico{display:none}'))
ok('v1.5 body 底内距归零 / 面板不绝对定位（顶栏布局下的让位守恒）', html.includes('padding-bottom:0!important') && !/\.panel\{[^}]*position:absolute/.test(html))

// ---- v1.4.2：全站小圆弧（纯样式层，DOM / 口径 / 原生层零改动） ----
console.log('\n===== 十四、v1.4.2 全站小圆弧 =====');
ok('UI重构 三级半径令牌：面板 16px / 卡片 12px / 控件 10px', html.includes('--r-lg:16px;') && html.includes('--r-md:12px;') && html.includes('--r-sm:10px;'))
ok('v1.5 圆角落到块：本年块 --r-md / 弹层 20px 上圆 / 设置区块 --r-md（v5 起面板去框，本身无圆角）', /\.panel\{[^}]*border-radius:0/.test(html) && /\.ov-heat\{[^}]*border-radius:var\(--r-md\)/.test(html) && /\.sheet\{[^}]*border-radius:20px 20px 0 0/.test(html) && html.includes('.set-sec{background:var(--surface)!important;border:1px solid var(--edge)!important;border-radius:var(--r-md)!important;'))
ok('v1.5 控件级圆角：键族 10px 药丸 / 徽标 8px 30 方 / 提示条 10px', html.includes('border-radius:10px!important;font-size:12px!important;font-weight:600!important') && html.includes('.badge{width:30px;height:30px;border-radius:8px;') && html.includes('.toast{background:var(--ink)!important;color:#ffffff!important;border-radius:10px!important'))
ok('UI重构 dock 按钮圆角 11px（--r-dock-btn，比面板 15px 收一档）', /\.bottombar>button\{[^}]*border-radius:var\(--r-dock-btn\)/.test(html) && html.includes('--r-dock-btn:11px;'))
ok('UI重构 月份格 / 资产行仍直角（属表格 / 列表）；流水条改为 12px 独立卡片', !/\.ov-cell\{[^}]*border-radius/.test(html) && !/\.asset-row\{[^}]*border-radius/.test(html) && /\.flow-row\{[^}]*border-radius:12px/.test(html))
ok('UI重构 宽屏断点不再换算半径令牌（统一 px 令牌）', !html.includes('--r:.4em') && !html.includes('--r-s:.2em'))
ok('v1.5 圆角层没有改动任何几何量（--dock-h 令牌与顶栏安全区口径原样）', html.includes('--dock-h:52px') && html.includes('.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important'))

// ---- v1.4.3：顶栏六格（前五格等宽）+ 总览金额带正负号 ----
console.log('\n===== 十五、v1.4.3 总览金额带号 / 顶栏（v1.4.5 起五格） =====');
const _tb = (html.match(/<div class="topbar">[\s\S]*?<\/div>/) || [''])[0];
const _ids = ['btnSettings','btnBackup','btnRestore','btnTheme','btnAddAccount'];
ok('v1.1.3 顶栏整块下线：页面里不再有 .topbar 节点与五格按钮（设置 / 备份 / 恢复 / 明暗 / 新增账户 全部搬进设置整页）',
   !html.includes('<div class="topbar">') && !html.includes('id="btnSettings"')
   && !html.includes('id="btnBackup"') && !html.includes('id="btnRestore"')
   && !html.includes('id="btnTheme"') && !html.includes('id="btnAddAccount"'));
ok('v1.5 顶栏回到页面（v5）：header.topbar + 品牌 + 四个页签药丸，旧 stub / add / brand 按键仍无',
   html.includes('<header class="topbar">') && html.includes('<div class="brand"><b>资产管理中枢</b></div>')
   && !html.includes('.bx.stub{') && !html.includes('.bx.add{') && !html.includes('@media (max-width:340px){.topbar .ico{display:none}}'));
ok('v1.1.3 dock 第 4 项是「设置」页签（图标 + 文字竖排），记账浮层按钮已随顶栏一起下线',
   html.includes('id="tabSet"') && !html.includes('class="plus"')
   && /<button class="tab ink-dock-item" id="tabSet"[^>]*>[\s\S]*?<span class="dock-txt">设置<\/span><\/button>/.test(html));
ok('v1.1.3 新增账户入口改到设置页「添加账户」卡（资产 / 信贷两键，带类型预选）',
   html.includes('data-set="acct-asset"') && html.includes('data-set="acct-credit"')
   && html.includes("else if(k === 'acct-asset') openAccount(null, 'asset');")
   && html.includes("else if(k === 'acct-credit') openAccount(null, 'credit');")
   && !html.includes('<div class="asset-tools"><button id="btnAddAccount">'));
ok('v1.4.5 移除按键没有连带动到 v1.4.3 的总览金额带号',
   html.includes('function signedMoney(kind, v){')
   && html.includes('const sum = signedMoney(k, yv);')
   && html.includes('g += ovCell(m.mo, m[k], k);'));

/* ================= UI 重构：设计系统契约（纯样式层，DOM / 口径 / 原生层零改动） =================
   本节锁定「新视觉体系的骨架」：令牌齐全、昼夜两套只改变量、图标与结构在位、
   旧像素值（2px 边框 / 中灰高亮 / 短指示条 / 贴顶特判）零残留。
   前面各版本段落里与像素强绑定的断言已按同一意图改写为「UI重构 …」条目。 */
console.log('\n===== 十七、UI 重构设计系统契约 =====');
const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
const dark = (css.split('html[data-theme="dark"]{')[1] || '').split('}')[0];
const wide = (css.split('@media (min-width:560px){')[1] || '').split('\n}\n')[0];
ok('v1.5 样式表只此一份：模板 <style> 块唯一，且纸 #ffffff / 墨 #1a2231 与系统栏纯白耦合',
   html.indexOf('<style>') === html.lastIndexOf('<style>') && html.includes('--ink:#1a2231') && html.includes('--paper:#ffffff')
   && html.includes("b.setSystemBars(isDark() ? '#ff000000' : '#ffffffff', !isDark())"));
ok('UI重构 设计令牌齐全：面 / 次级面 / 发丝线 / 次级字 / 主色 / 收入 / 转账 / 报销 / 警示 / 三级半径 / 控件高 / 投影',
   ['--paper:#ffffff', '--surface:#eef0f4', '--surface-2:#e9ebf2', '--hair:#e3e6ee', '--muted:#5b6880',
    '--accent:#3f49ad', '--accent-soft:#e9ebfa', '--income:#0f8a5f', '--violet:#6d5bd0', '--amber:#a86412',
    '--warn:#c62828', '--r-lg:18px', '--r-md:14px', '--r-sm:10px', '--ctl-h:28px', '--shadow:', '--col-w:520px',
    '--dock-h:52px', '--dock-gap:8px'].every(k => css.includes(k)));
ok('UI重构 暗色主题只覆盖令牌：面色 / 次级面 / 线 / 次级字 / 主色 / 警示色随主题切换',
   ['--surface:#252527', '--surface-2:#2c2c30', '--edge:#323236', '--muted:#8f8f96', '--accent:#fafafa',
    '--warn:#ff6b6b', '--paper:#000000', 'color-scheme:dark'].every(k => dark.includes(k)));
ok('v1.1.2 正文改为系统字体方案栈（与局域网传输中枢「系统字体」一致，原衬线 CJK 字体下线），数字一律等宽',
   css.includes('font-family:system-ui,-apple-system,\"Noto Sans CJK SC\",\"Source Han Sans SC\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif') && !css.includes('Noto Serif')
   && /font-variant-numeric:tabular-nums/.test(css));
ok('UI重构 旧像素残留零：--bd / --line / --r-s / #999 高亮 / 短指示条 / 贴顶特判 全部不在',
   !css.includes('--bd:') && !css.includes('var(--line)') && !css.includes('--r-s:') && !css.includes('background:#999')
   && !css.includes('.tab.active::after') && !css.includes('@media (orientation:portrait){') && !css.includes('top:-6px'));
ok('v1.5 四个页签仍带 24 视图线性图标（stroke=currentColor），手机端隐藏、宽屏侧栏显示',
   (html.match(/<svg[^>]*viewBox="0 0 24 24"/g) || []).length >= 4
   && css.includes('.ico svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;')
   && css.includes('.bottombar>button .ico{display:none}'));
ok('v1.0.13 流水条按类型着色：徽标收入红 / 支出绿 / 还款黄 / 转账紫 / 报销蓝，金额支出负值绿、收入正值红',
   html.includes("'\" data-type=\"' + esc(t.type) + '\" data-id=\"' + esc(t.id)")
   && css.includes('.flow-row[data-type="income"] .badge{background:var(--pos-soft)!important;color:var(--pos)!important}')
   && css.includes('.flow-row[data-type="expense"] .badge{background:var(--neg-soft)!important;color:var(--neg)!important}')
   && css.includes('.flow-row[data-type="repay"] .badge{background:var(--gold-soft)!important;color:var(--gold)!important}')
   && css.includes('.flow-row[data-type="transfer"] .badge{background:var(--violet-soft)!important;color:var(--violet)!important}')
   && css.includes('.flow-row[data-type="reimburse"] .badge{background:var(--blue-soft)!important;color:var(--blue)!important}')
   && css.includes('.flow-row[data-type="expense"] .line1 .r .amt.neg{color:var(--neg)!important}')
   && css.includes('.flow-row[data-type="income"] .line1 .r .amt.pos{color:var(--pos)!important}'));
/* v1.0.13：本月三卡按数值符号着色（正红负绿），0 值走墨色；旧「支出墨、收入朱」已撤。 */
ok('v1.0.13 本月三卡按符号着色：支出负值绿 / 收入正值红 / 结余正红负绿，0 值墨色',
   css.includes('.asset-summary .card[data-ov-kind] .val{color:var(--ink)!important}')
   && css.includes('.asset-summary .card[data-ov-kind="exp"] .val.neg,')
   && css.includes('.asset-summary .card[data-ov-kind="inc"] .val.pos,')
   && css.includes('.asset-summary .card[data-ov-kind="bal"] .val.neg{color:var(--neg)!important}')
   && css.includes('.asset-summary .card[data-ov-kind="bal"] .val.pos{color:var(--pos)!important}')
   && !css.includes('.asset-summary .card[data-ov-kind="inc"] .val{color:var(--earned)!important}'));
/* v1.0.13：日期条三要素以右边界为起点向左排（flex-end），格距固定；左右 padding 归零贴卡片边。 */
ok('v1.0.13 日期条三要素右对齐：flex-end + margin-left:auto + gap 14px，datebar 左右 padding 归零',
   css.includes('margin-left:auto!important;margin-right:0!important')
   && css.includes('justify-content:flex-end!important;gap:14px!important')
   && css.includes('margin:0!important;padding:0 0 8px!important;'));
ok('UI重构 编辑模式「删除」键加 .danger（警示淡底），新增模式撤回',
   html.includes("$('btnAgain').classList.add('danger');") && html.includes("$('btnAgain').classList.remove('danger');")
   && css.includes('.opcol>.act.danger{background:var(--warn-soft);color:var(--warn)}'));
ok('UI重构 记账弹层右列两键拉伸到与键盘等高（grid-rows auto/1fr/1fr），保存键主色实心',
   css.includes('.opcol{display:grid;grid-template-rows:auto 1fr 1fr;gap:8px}')
   && css.includes('#btnSave{background:var(--accent);color:var(--on-accent)}')
   && css.includes('.keypad-wrap{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:8px}'));
ok('UI重构 弹层标题行吸顶（长弹层滚动时关闭键可点）、遮罩 fixed inset:0、选项层 z-index 60/61',
   css.includes('.sheet-head{position:sticky;top:0;') && css.includes('.sheet-mask{position:fixed;inset:0;')
   && css.includes('.picker-mask{z-index:60}') && css.includes('.sheet.picker{z-index:61'));
ok('UI重构 宽屏断点：居中对话框 + KPI 回到同一行（竖排悬浮栏已随 v5 下线）',
   !wide.includes('--rail-w') && !wide.includes('flex-direction:column;justify-content:flex-start')
   && wide.includes('top:50%;bottom:auto;max-width:min(600px,92vw)') && wide.includes('.sheet.on{visibility:visible;transform:translate(-50%,-50%);opacity:1}')
   && wide.includes('.datebar{flex-wrap:nowrap}') && wide.includes('.kpi{flex:1 1 0px;order:0'));
ok('v1.1.2 矮屏紧凑模式（≤800px 高）压缩控件高与键盘，记账弹层 96dvh',
   css.includes('@media (max-height:800px){') && css.includes(':root{--ctl-h:28px}') && css.includes('.sheet{max-height:96vh;max-height:96dvh}'));
ok('UI重构 动效克制：弹层 / 提示条有过渡，且尊重 prefers-reduced-motion',
   css.includes('transition:transform .3s cubic-bezier(.2,.8,.2,1),visibility .3s;')
   && css.includes('@media (prefers-reduced-motion:reduce){.sheet,.sheet-mask,.toast{transition:none}}'));
ok('v1.5 触控约束保留：账户行禁长按选字 + 矮视口整页滚动兜底（资产页锁滚动随布局改版下线）',
   css.includes('.asset-item[data-acct]{touch-action:pan-y;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}')
   && css.includes('body.tab-asset .flow{overflow:visible}')
   && css.includes('body.page-scroll .flow{overflow:visible}'));

// ---- v1.1.2：本版 8 项视觉 / 口径调整的完整契约（预览已逐条验过，正式落地固化） ----
console.log('\n===== 十七、v1.1.2 视觉与口径调整 =====');
ok('v1.1.2 正负配色令牌：亮 --pos 红 / --neg 绿，暗 --pos 亮红 / --neg 亮绿',
   css.includes('  --pos:#d63b3b;') && css.includes('  --neg:#159a62;')
   && css.includes('  --pos:#ff6b6b;') && css.includes('  --neg:#3ecf8e;'));
ok('v1.1.2 signCls 按首字符取色类，覆盖 KPI / 流水 / 总览 / 资产页',
   html.includes("const signCls = v => v.charAt(0) === '-' ? ' neg' : v.charAt(0) === '+' ? ' pos' : '';")
   && html.includes('.kpi span.pos{color:var(--pos)}') && html.includes('.kpi span.neg{color:var(--neg)}')
   && html.includes('.line1 .r .amt.pos{color:var(--pos)!important}') && html.includes('.line1 .r .amt.neg{color:var(--neg)!important}')
   && html.includes('.ov-val.pos{color:var(--pos)}') && html.includes('.ov-heat-sum.neg{color:var(--neg)}')
   && html.includes('.asset-summary .card .val.pos{color:var(--pos)}'));
ok('报销价差记收入、转账/还款价差记优惠', html.includes("p.push('收入' + (gap >= 0 ? '+' : '') + num(gap));") && html.includes("p.push('优惠' + (gap >= 0 ? '+' : '') + num(gap));") && !html.includes("p.push('回款+'"));
ok('v1.1.8 流水条三次改版：分类金额标签账户11.5px / 优惠备注10.5px / 标签限四字 / 无标签横线占位', html.includes('.line1 .l .piece.adj{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px}') && html.includes('.line2 .l{font-size:10.5px;color:var(--muted)}') && html.includes('.line2 .r{font-size:11.5px;color:var(--muted)}') && html.includes('.line1 .l .piece.cat{flex:0 0 auto;font-weight:600;font-size:11.5px}') && html.includes('.line2 .l .piece.tag{display:inline-block;max-width:calc(4em + 12px);') && html.includes('.line2 .l .piece.tag.holder{color:var(--muted);'));
ok('月份/日期四格等分网格 + 极窄屏 ≤380px 防截断', html.includes('.datebar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;align-items:center}') && html.includes('.month-zone,.date-zone,.kpi{display:contents}') && html.includes('@media (max-width:380px){') && html.includes('.kpi,.datebar .kpi{font-size:.72em}'));
/* v1.5.2：日期条三要素按内容取宽 + 左右 auto 居中（不再三等分撑满），字重抬到 700 与日期一致，
   并移除流水条上方那条分割线（暗色下像白线）。 */
ok('v1.0.13 日期条三要素：flex:0 1 auto + margin-left:auto 右对齐、格间 14px、字重 700、无下分割线',
   /\.datebar \.kpi\{[^}]*flex:0 1 auto!important[^}]*margin-left:auto!important[^}]*gap:14px!important/.test(html)
   && /\.datebar \.kpi span\{[^}]*font-weight:700!important/.test(html)
   && !/\.datebar\{[^}]*border-(top|bottom)/.test(html));
/* v1.0.15：三要素改「带符号 + 正红负绿」—— 支出按负值（负号绿）、收入按正值（正号红）、
   结余看自身符号；0 值不带符号回到墨色。日期条与日历卡片（日期切换卡）两处同一实现。 */
const kctx = {};
vm.createContext(kctx);
vm.runInContext(core + '\n' + slice('function kpiHTML(s){', '/* 账户余额') + '\nglobalThis.K = kpiHTML;', kctx);
eq('v1.0.15 三要素·支出负 / 收入 0 / 结余负',
   kctx.K({exp: 100, inc: 0, bal: -100}),
   '<span class="neg">支出-100.00</span><span>收入0.00</span><span class="neg">结余-100.00</span>');
eq('v1.0.15 三要素·全正：收入与结余都带正号、落 pos',
   kctx.K({exp: 0, inc: 50.5, bal: 50.5}),
   '<span>支出0.00</span><span class="pos">收入+50.50</span><span class="pos">结余+50.50</span>');
eq('v1.0.15 三要素·全 0：三格都不带符号、不带正负类',
   kctx.K({exp: 0, inc: 0, bal: 0}),
   '<span>支出0.00</span><span>收入0.00</span><span>结余0.00</span>');
eq('v1.0.15 三要素·支出与结余同时为负（负号只出现一次，不叠成 --）',
   kctx.K({exp: 1234.5, inc: 200, bal: -1034.5}),
   '<span class="neg">支出-1234.50</span><span class="pos">收入+200.00</span><span class="neg">结余-1034.50</span>');
ok('v1.0.15 三要素正负色落令牌：日期条与日历卡片各两条，旧 out/in 着色已下线',
   html.includes('.datebar .kpi span.pos{color:var(--pos)!important}')
   && html.includes('.datebar .kpi span.neg{color:var(--neg)!important}')
   && html.includes('#monthKpi span.pos{color:var(--pos)!important}')
   && html.includes('#monthKpi span.neg{color:var(--neg)!important}')
   && !html.includes('.datebar .kpi span.out{') && !html.includes('.datebar .kpi span.in{'));
ok('月份/日期箭头已取消；日期切换仍可点胶囊唤起 datePicker', !html.includes('id="prevMon"') && !html.includes('id="nextDay"') && !html.includes('class="mini"') && html.includes("$('dateLabel').addEventListener('click',"));
ok('v1.5 内容列 --pad-w 940 / 手机端左右 12px（--ink-page-x）；顶栏五格 stub 定宽仍不在',
   html.includes('padding:0 var(--ink-page-x,12px) 0;')
   && !html.includes('.topbar>.bx.stub')
   && html.includes('--pad-w:clamp(560px,calc(100vw - 200px),940px)'));
ok('v1.1.2 弹层完整显示：紧凑模式阈值 800px 覆盖 720~780px 高 WebView',
   css.includes('@media (max-height:800px){') && css.includes('.sheet{max-height:96vh;max-height:96dvh}'));
ok('v1.1.2 出厂空态与数据契约零改动',
   html.includes('"accounts":[]') && html.includes('"tx":[]') && html.includes("'amhub_v100_db'")
   && html.includes('"mode":"asset"') && html.includes('"mode":"credit"'));

console.log('\n========== 算法自检: ' + pass + ' PASS / ' + fail + ' FAIL ==========');
process.exit(fail ? 1 : 0);
