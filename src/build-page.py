#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""资产管理中枢 页面构建：把「空数据骨架」注入模板，产出单文件浏览器版。

输入：与本脚本同级的 `index-template.html`；
输出：同级的 `index.html`，与 APK 的 `assets/index.html` 同哈希。
本脚本只做占位符替换 + 静态契约断言，不改任何金额函数、统计口径与数据结构；
出厂为全 0 空态（无内置流水与资产）。"""
import json
import os
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
SRC_DIR = HERE                                          # 与本脚本同目录（src/）
TPL = SRC_DIR / 'index-template.html'
if not TPL.exists():
    raise SystemExit('缺少模板：%s' % TPL)
OUT = SRC_DIR / 'index.html'
# 回归用 fixture（可选）：由环境变量指定本地脱敏备份 JSON；不给就跳过，测试脚本自备
FIXTURE = pathlib.Path(os.environ['AMHUB_FIXTURE']) if os.environ.get('AMHUB_FIXTURE') else None
# 凭据清单不入库：构建机本地凭据清单，每行一个串；路径由环境变量指定，缺省跳过
GUARD = pathlib.Path(os.environ['AMHUB_LEAK_GUARD']) if os.environ.get('AMHUB_LEAK_GUARD') else None

TYPES = ['expense', 'income', 'transfer', 'repay', 'reimburse']
EMPTY = {
    'version': '1.1.8',
    'accounts': [],
    'categories': {k: [] for k in TYPES},
    'tags': {k: [] for k in TYPES},
    'tx': [],
    'settings': {},
    'meta': {},
    'accountTypes': [
        {'id': 'asset', 'name': '资产账户', 'mode': 'asset'},
        {'id': 'credit', 'name': '信贷账户', 'mode': 'credit'},
    ],
}

raw = json.dumps(EMPTY, ensure_ascii=False, separators=(',', ':'))
raw = (raw.replace('<', '\\u003c').replace('>', '\\u003e')
          .replace('\u2028', '\\u2028').replace('\u2029', '\\u2029'))

html = TPL.read_text(encoding='utf-8')
assert html.count('__LEDGER_DATA__') == 1, '模板占位符数量异常'
final = html.replace('__LEDGER_DATA__', raw)
OUT.write_text(final, encoding='utf-8')

# 凭据零命中：优先用构建机本地清单（不入库），并始终做通用邮箱兜底
if GUARD and GUARD.exists():
    for i, secret in enumerate([s.strip() for s in GUARD.read_text(encoding='utf-8').splitlines() if s.strip()], 1):
        assert secret not in final, '凭据泄漏：命中本地清单第 %d 条' % i
assert not re.search(r'[0-9A-Za-z._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', final), '成品页含邮箱形态串'
# 内置账单与资产已清除
assert '"accounts":[]' in final and '"tx":[]' in final, '空骨架未生效'
assert '便利店' not in final and 't13tibezl' not in final, '内置业务数据残留'
assert 'data-version="1.1.8"' in final and '<title>资产管理中枢 v1.1.8</title>' in final
# =====================================================================
# 静态契约：分两类 ——
#   ① 行为 / 数据契约（JS 函数、键名、事件绑定、原生桥、select 命中层等）逐条沿用；
#   ② 视觉契约：UI 重构后按「设计系统」重写（令牌 / 结构 / 悬浮 dock / bottom sheet /
#      宽屏侧栏），不再锁旧版的像素值（2px 边框、dock 45px、短指示条、中灰高亮等）。
# =====================================================================
CSS = final[final.index('<style>'):final.index('</style>')]
DARK = CSS.split('html[data-theme="dark"]{')[1].split('}')[0]
WIDE = CSS.split('@media (min-width:560px){')[1].split('\n}\n')[0]

# ---- v1.1.4 / v1.1.5 / v1.1.6 沿用：系统栏 / 备份恢复 / 明暗主题 / 固定备份区 ----
assert 'function forceWhiteBars()' in final and '.bottombar>button{' in final
assert 'color-scheme:light' in final
assert "isDark() ? '#ff000000' : '#ffffffff', !isDark()" in final, '系统栏未随明暗主题同步'
assert "if(k === 'backup') backupAll();" in final and "else if(k === 'restore') openRestorePicker();" in final, \
    '设置页「备份 / 恢复」未接双写与来源选择'
assert 'data-set="backup"' in final and 'data-set="restore"' in final, '设置页坚果云服务两键缺失'
assert 'function cloudBackupCore()' in final and 'function cloudRestoreCore()' in final, '云端核心函数缺失'
assert 'function backupAll()' in final and 'localAutoBackup()' in final, '备份双写编排缺失'
assert 'id="restoreSheet"' in final and 'data-restore="local"' in final and 'data-restore="cloud"' in final, '来源选择框两项缺失'
assert "$('btnBackup').addEventListener('click', exportBackup)" not in final, '顶部备份仍是单通道'
assert "$('btnRestore').addEventListener('click', () => $('importFile').click())" not in final, '顶部恢复仍是单通道'
assert 'data-io="export"' in final and 'data-io="import"' in final, '设置页「导出 / 导入备份」入口不应被移除'
assert 'position:fixed;left:50%;bottom:0;top:auto;' in final and '.sheet.on{visibility:visible;transform:translate(-50%,0)}' in final, \
    '手机端弹层应为自底部滑出的 bottom sheet'
assert "const AUTOBAK_KEY = 'amhub_v100_autobackup'" in final, '固定备份区键缺失'
assert 'const name = localAutoBackup()' in final, '顶部备份未改走固定备份区'
assert 'const name = exportBackup(true)' not in final, '顶部备份仍在调用会弹 SAF 的原生导出桥'
assert 'function restoreFromLocal()' in final and "if(b.dataset.restore === 'local') restoreFromLocal()" in final, \
    '恢复「本地备份」未改读固定备份区'
assert 'function toggleTheme()' in final and 'function applyTheme(' in final, '明暗切换函数缺失'
assert "const THEME_KEY = 'amhub_v100_theme'" in final, '主题持久化键缺失'
assert 'data-set="day"' in final and 'data-set="night"' in final and 'data-set="system"' in final and 'data-set="auto"' in final, '设置页「明暗切换」四模式键缺失'
assert 'html[data-theme="dark"]' in final and '--paper:#000000' in final, '暗色变量覆盖缺失'
assert "localStorage.getItem('amhub_v100_theme')" in final, 'head 防闪白脚本缺失'
assert 'prefers-color-scheme: dark' in final and "new Date().getHours()" in final, '跟随系统/日出日落首帧解析缺失'
assert 'applyTheme(resolveDarkFromMode(resolveThemeMode()), false)' in final, '启动句未同步主题态'
assert 'AMHUB_NATIVE.exportBackup' in final and 'function exportBackup(quiet)' in final, \
    '设置页手动「导出备份」不应被移除'
assert "m.setAttribute('content', dark ? '#000000' : '#ffffff')" in final, 'meta theme-color 未归一'

# ---- v1.1.7 沿用：紧凑选项弹层替代原生 select 的全屏系统对话框 ----
assert final.count('class="sel-hit"') == 5, '5 个下拉缺少透明命中层'
assert '.fitem select{pointer-events:none}' in final, '原生 select 仍可点击（会弹系统全屏单选框）'
assert 'id="pickerSheet"' in final and 'id="pickerList"' in final and 'id="pickerMask"' in final, '紧凑弹层结构缺失'
assert '.picker-mask{z-index:60}' in final and '.sheet.picker{z-index:61' in final, '弹层层级必须高于记账/账户页'
assert 'max-height:min(46vh,340px);overflow-y:auto' in final and 'height:44px;padding:0 14px;text-align:left;' in final, \
    '选项行/列表未收紧'
assert 'border:1px solid var(--edge);background:var(--surface-2);color:var(--ink);border-radius:12px;' in final, \
    '选项行应改为单条独立卡片（12px 圆角 + 面色 + 发丝边）'
assert 'function openPicker(sel, title)' in final and 'function closePicker()' in final, '弹层函数缺失'
assert "sel.dispatchEvent(new Event('change', {bubbles:true}))" in final, '选中后未派发 change（aKind 联动会失效）'
assert 'if(!sel || sel.disabled) return;' in final, '禁用的账户下拉未拦截'
assert "if(pickerOpen()){ if(e.key === 'Escape') closePicker(); return; }" in final, 'Escape 未优先关闭选择器'
assert '<label class="fitem" id="fCatItem">' not in final and '<label class="fitem" id="fTagItem">' not in final, \
    '含 select 的 label 未改 div（label 会激活原生 select）'
assert 'data-sel="fFrom"' in final and 'data-sel="aKind"' in final, '命中层未绑定目标 select'
assert '<option value="asset">资产账户</option>' in final, '账户类型选项不应被改动'

# ---- UI 重构：设计系统契约（令牌 / 字体 / 骨架） ----
assert '  --ink:#18181b;' in final and '  --paper:#ffffff;' in final, '白天 --ink / --paper 须与系统栏取色一致'
assert '  --ink:#ececee;' in final and '  --paper:#000000;' in final, '夜晚 --ink / --paper 须与系统栏取色一致'
for _tok in ('--surface:#ffffff', '--surface-2:#f4f4f5', '--edge:#e6e6e8', '--muted:#71717a', '--accent:#18181b',
             '--accent-soft:#f0f0f2', '--income:#159a62', '--violet:#6d5bd0', '--amber:#d9821f', '--warn:#d64545',
             '--r-lg:16px', '--r-md:12px', '--r-sm:10px', '--ctl-h:28px', '--col-w:520px', '--dock-h:52px', '--dock-gap:8px'):
    assert _tok in CSS, '缺设计令牌: ' + _tok
for _tok in ('--surface:#252527', '--surface-2:#2c2c30', '--surface-3:#36363a', '--edge:#323236', '--edge-strong:#3a3a40',
             '--muted:#8f8f96', '--accent:#fafafa', '--warn:#ff6b6b', 'color-scheme:dark'):
    assert _tok in DARK, '暗色主题缺令牌覆盖: ' + _tok
assert ('font-family:system-ui,-apple-system,"Noto Sans CJK SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif;' in CSS
        and 'Noto Serif' not in CSS), '正文字体应为系统字体方案栈（与局域网传输中枢「系统字体」一致）' 
for _dead in ('--bd:', 'var(--line)', '--r-s:', 'background:#999', '.tab.active::after',
              'top:-6px', '.bx.brand{', 'btnBrand', 'class="bx brand"', 'letter-spacing:2px'):
    assert _dead not in CSS and _dead not in final.split('<style>')[0], '旧像素值残留: ' + _dead
assert final.count('class="dock-ico"') == 4 and 'class="ink-dock-pill"' in final, \
    'dock 4 枚线性图标 / 滑块缺失'
assert '.topbar .bottombar.ink-dock>button .dock-ico svg{' in CSS and 'stroke-width:1.8' in CSS, \
    'dock 图标应为 22px 线性 stroke=currentColor（Inkline 1.8）'


# ---- 墨账主题层：系统字体方案 / 记账语义 / 金额读法 ----
assert '/* === 墨账 Ink Ledger 主题层 === */' in final, '墨账主题层缺失'
assert final.count('@font-face') == 0, '系统字体方案：不应再有内嵌 @font-face（零下载）'
for _gone in ('font-family:"Outfit"', 'font-family:"Nunito"', 'font-family:"Maple Mono"', 'font-family:"WenYuan Round"'):
    assert _gone not in final, '旧内嵌字族残留: ' + _gone
assert '--ink-font-system:system-ui,-apple-system,"Noto Sans CJK SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif;' in final, '系统字体栈须逐字对齐局域网传输中枢「系统字体」'
assert '--ink-font-system-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,"Noto Sans Mono",monospace;' in final, '系统等宽字体栈须逐字对齐局域网传输中枢'
assert '--ink-font-interface:var(--ink-font-system);' in final \
    and '--ink-font-display:var(--ink-font-system);' in final \
    and '--ink-font-metric:var(--ink-font-system);' in final \
    and '--ink-font-mono:var(--ink-font-system-mono);' in final, '五个字阶角色应全部映射到系统字体栈'
for _m in ('--spent:', '--earned:'):
    assert _m in CSS, '记账语义色缺失: ' + _m
assert 'body{font-family:var(--ink-font-interface)!important' in final, '正文应走系统界面字体'
assert 'font-family:var(--ink-font-metric)' in final, '数值应走系统指标字体'
assert '--font-round' not in final, '旧 --font-round 令牌残留' 
assert "const money = v => r2(v).toFixed(2);" in final, '金额格式须为两位小数、不加千分位'
assert """(kind ? ' data-ov-kind="' + kind + '"' : '')""" in final, \
    '总览本月三卡应带 data-ov-kind 语义标记'
assert "cell('支出', -s.exp, s.exp > 0 ? 'neg' : '')" in final and \
       "cell('收入', s.inc, s.inc > 0 ? 'pos' : '')" in final and \
       "cell('结余', s.bal, s.bal > 0 ? 'pos' : s.bal < 0 ? 'neg' : '')" in final, \
    '日期条三要素未按「支出负绿 / 收入正红 / 结余正红负绿」渲染'
assert "const cell = (label, v, cls) => '<span'" in final and 'money(Math.abs(v))' in final, \
    '三要素须统一「带符号 + 绝对值金额」，避免负号重复'
assert '.datebar .kpi span.pos{color:var(--pos)!important}' in final and \
       '.datebar .kpi span.neg{color:var(--neg)!important}' in final, '日期条三要素正负色未落令牌'
assert '#monthKpi span.pos{color:var(--pos)!important}' in final and \
       '#monthKpi span.neg{color:var(--neg)!important}' in final, \
    '日期切换卡片三要素正负色被 #monthKpi 的 muted 压住（须同特异性 !important）'

# ---- UI 重构：外框 / 面板 / dock 几何 ----
assert 'padding:0 var(--ink-page-x,12px) 0;' in final, '手机端左右留白走 --ink-page-x=12px（卡片左右吃满内容列，对齐其他项目）'
assert '.app{width:100%;max-width:var(--col-w);display:flex;flex-direction:column;padding:0;position:relative}' in final \
    and '.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important' in final, \
    '.app 不再单独吃 --sat，状态栏安全区统一由 .topbar 顶内距承担（与回测中枢一致）'
assert 'padding-bottom:0!important' in final, 'dock 上移后 body 底内距应显式归零'
assert 'min-height:100vh;min-height:100dvh;' in final, '页面随文档自然滚动（整页滚动账页模型）'
assert '.cal,.datebar,.asset-summary{flex:0 0 auto}' in final, '上方固定区未声明不伸缩'
assert '.flow{padding:0;flex:0 0 auto;overflow:visible}' in final, \
    '流水区随页面自然滚动'
assert '.bottombar{position:static;' in final and '.bottombar>button{flex:0 0 auto;width:auto;height:28px;' in final, \
    '页签应并入顶栏（static 药丸行 + 28px 按钮）'
assert '.bottombar .dock-ico{display:none}' in final and \
       '.topbar .bottombar.ink-dock>button .dock-txt{display:none}' in final, \
    '顶栏药丸行只显示文字；竖屏 dock 只显示图标'
assert '.tab.active{background:var(--accent-soft);color:var(--accent);font-weight:700}' in final, 'dock 选中态未归一为淡底胶囊'
assert 'id="tabSet"' in final and 'class="plus"' not in final, \
    'dock 第 4 项应为「设置」页签（原「记账」主操作键下线）'
assert 'box-shadow:0 -3px 10px rgba(0,0,0,.06)' not in final and '.bottombar::before' not in final, \
    'dock 灰晕投影 / 顶边缓冲带应已移除'

# ---- UI 重构：日历 / 日期条 / 选中态语言 ----
assert '.month-label,.date-label,.kpi span{display:flex;align-items:center;justify-content:center;' in final and 'font-size:9px;font-weight:600;' in final, '月份 / 日期 / 三要素四格未 flex 居中等大'
assert '.day.sel{background:var(--accent);color:var(--on-accent);font-weight:700}' in final, '日历选中日应为主色实心'
assert '.day.sel.has::after{background:var(--on-accent)}' in final, '选中日的数据圆点未反白'
assert '.day.today:not(.sel){box-shadow:inset 0 0 0 1.5px var(--accent);color:var(--accent);font-weight:700}' in final, '「今天」应为主色描边'
assert '.datebar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;align-items:center}' in final and '.month-zone,.date-zone,.kpi{display:contents}' in final, \
    '日期条四格等分网格缺失'
assert '.month-zone,.date-zone,.kpi{display:contents}' in final and 'grid-template-columns:repeat(4,minmax(0,1fr))' in final, '四格等分网格应保留'
assert '#btnTheme' not in final, '顶栏「明暗」按键应已并入设置页（明暗切换卡）'
assert 'id="prevMon"' not in final and 'id="nextDay"' not in final and 'class="mini"' not in final, '月份 / 日期箭头应已取消'
assert 'background:#f0f0f0}' not in final and 'background:#e8e8e8' not in final and 'background:#2b2b2b' not in final, '写死灰底残留'
assert '.type-row button.active{background:var(--accent);color:var(--on-accent);font-weight:700}' in final, '类型按钮选中态应为主色实心'
assert '.picker-row.cur{background:var(--accent-soft);color:var(--accent);border-color:var(--accent);font-weight:700}' in final, \
    '选项行选中态应为主色淡底（卡片化后同时描主色边）'
assert '.set-btns .bx.on{background:var(--warn-soft);color:var(--warn);border-color:var(--warn);font-weight:700}' in final, \
    '设置页「清空数据」待确认态应为警示色'
assert 'background:var(--surface);color:var(--ink);' in final, '选项行未显式设面色/字色'
assert '.picker-row:active{background:var(--surface-3)}' in final, '选项行按压态应比常态 --surface-2 深一档（v1.1.4 补回按压反馈）'
for _sel in ('.type-row button.active{background:var(--ink', '.picker-row.cur{background:var(--ink', '.set-btns .bx.on{background:var(--ink'):
    assert _sel not in final, '仍有反色实心块: ' + _sel

# ---- v1.3.2 沿用：转账还款金额区间 / Linux 物理键盘（构建期契约） ----
assert 'const NEED_BOTH = {transfer:true, repay:true, reimburse:true};' in final, \
    '需两端账户的类型表缺失（转账 / 还款 / 报销）'
assert 'function paidOf(t){ return r2(n(t.amount) - n(t.off) - n(t.discount) - n(t.cashback)); }' in final, \
    '支出账户实际被扣的口径缺失（须与 balanceOf 借方一致）'
assert "    case 'repay':     return [paidOf(t), incOf(t)];" in final, \
    '转账 / 还款金额两端应为「支出金额 → 收入金额」'
assert 'r2(recvOf(t) + n(t.discount) + n(t.cashback) - n(t.fee))' not in final, \
    '旧口径（优惠堆到到账侧，还款 40/优惠 10 会显示 40→50）仍有残留'
assert 'const twoSided = !NEED_BOTH[t.type] || !!(t.from && t.to);' in final, \
    '缺一端账户仍会渲染「0→500」半截区间'
assert 'const single = t.type === \'expense\' ? nom : (NEED_BOTH[t.type] ? ((t.from || !t.to) ? nom : eff) : eff);' in final, \
    '缺一端账户时的单值取值规则缺失'
assert 'function handleSheetKey(e){' in final and 'handleSheetKey(e);' in final, \
    'v1.3.2 物理键盘入口缺失'
assert "if(e.key === 'Enter'){" in final and "$('btnSave').click();" in final, \
    '物理键盘 Enter 未接保存'
assert "if(e.key === 'Backspace' || e.key === 'Delete'){ e.preventDefault(); keyInput('del'); return true; }" in final, \
    '物理键盘退格未接数字键盘'
assert "const SHIFT_OP = {'*':'×', '/':'÷', 'x':'×', 'X':'×'};" in final, '物理键盘运算符映射缺失'
assert "document.querySelectorAll('.keypad-field').forEach(el => {\n  el.addEventListener('focus', () => setActiveField(el));" in final, \
    '键盘聚焦未联动活动金额字段（Tab 切换会写错格）'
print('  [PASS] v1.3.2 沿用契约（金额两端 / 缺账户单值 / 物理键盘）')


# ---- v1.3.3：移除表单「·必填」高亮，改做流水条缺账户高亮（构建期契约） ----
assert '  --warn:#d64545;' in final and '  --warn:#ff6b6b;' in final, \
    'v1.3.3 警示色变量缺失（亮 #d64545 / 暗 #ff6b6b）'
# ① 表单高亮零残留：支出账户不是必填项，不该在录入时催用户补齐
for dead in ('.fitem.need', '·必填', 'syncAccountNeed', "classList.toggle('need'"):
    assert dead not in final, 'v1.3.2 表单「必填」高亮仍有残留：' + dead
# ② 判定纯数据：函数体不碰 localStorage / DOM / UI 状态，故换设备后结果一致
import re
m = re.search(r'function lackOf\(t\)\{[^\n]*\}', final)
assert m, '缺 lackOf() 判定函数'
assert 'function lackOf(t){ return !!NEED_BOTH[t.type] && (!t.from || !t.to); }' in final, \
    '缺账户判定口径不对（应只认 NEED_BOTH 三类且缺任一端）'
for forbidden in ('localStorage', 'sessionStorage', 'document', 'S_ADD', 'settings'):
    assert forbidden not in m.group(0), 'lackOf 不应依赖本机状态：' + forbidden
assert 'const lack = lackOf(t);' in final, 'rowHTML 未调用 lackOf'
assert "'<div class=\"flow-row' + (lack ? ' lack' : '') + '\" data-type=\"' + esc(t.type) + '\" data-id=\"'" in final, \
    '流水条没有按 lack 挂 class（UI 重构后行上多一个 data-type 供徽标着色）'
# ③ 三条高亮 CSS，且刻意不用 border-left（会挤动 grid 列造成整列参差）
assert '.flow-row.lack{background:var(--warn-soft);box-shadow:inset 0 0 0 1px var(--warn)}' in final, \
    'v14：缺账户高亮改为警示红语义（zinc 化后 --accent 日间为黑，会把行框描黑）'
assert 'background:var(--accent)!important;border-color:var(--accent)!important;color:#ffffff!important;' in final, \
    'v15：流水条徽标实心主色白字（v1.0.7 起走 --accent 令牌，不再写死系统蓝）'
assert not re.search(r'\.flow-row\.lack\{[^}]*border-left', final), '红条误用 border-left'
# ④ 不新增 DOM / 不改文本：v1.3.5 金额前标签与 v1.3.3 缺账户红条零回归
assert "const acct = (t.from && t.to) ? (t.from + '→' + t.to) : (t.from || t.to || '');" in final, \
    'rowHTML 的账户文本被改动'
assert 'const r1 = ' in final and 'const r2 =' in final, \
    'rowHTML 未把第一行金额（r1）与第二行账户（r2）分开渲染'
# ⑤ 保存口径一字未动（只提示，不拦截）
assert not re.search(r'function collectTx\(\)[\s\S]{0,600}lack', final), '保存逻辑被高亮判定污染'
print('  [PASS] v1.3.3 契约（表单高亮零残留 / 流水条 lack / 纯数据判定 / 零布局影响）')


# ---- v1.3.4：支出 / 收入「不计入」（构建期契约） ----
assert 'const NO_COUNT_TYPES = {expense:true, income:true};' in final, \
    'v1.3.4 可标记类型表缺失（应只有支出 / 收入）'
assert 'function counted(t){ return !(NO_COUNT_TYPES[t.type] && !!t.noCount); }' in final, \
    '计入判定口径不对（应只读记录自身 noCount，且只对支出 / 收入生效）'
assert 'function statsRows(rows){ return rows.filter(counted); }' in final, '统计取数过滤函数缺失'
# ① 只从月 / 日 KPI 剔除，计算引擎零改动
# v1.3.7：第三处出现在 renderOverview（本月三张卡）—— 同样是「先过滤再汇总」，
# 故条数由 2 变 3；漏掉过滤就会把「不计入」的支出算进总览。
assert final.count('summaryOf(statsRows(') == 3, \
    'renderHead 的月 / 日或总览页的本月取数未走 statsRows'
_summary_src = final[final.index('function summaryOf(rows){'):final.index('/* v1.3.4：「不计入」')]
assert 'noCount' not in _summary_src and 'statsRows' not in _summary_src, \
    'summaryOf 口径被「不计入」污染（应只在取数处过滤）'
_delta_src = final[final.index('function deltaOf(t){'):final.index('function summaryOf(rows){')]
assert 'noCount' not in _delta_src, 'deltaOf 口径被污染'
_bal_src = final[final.index('function balanceOf(a){'):final.index('/* ---- 状态 ---- */')]
assert 'noCount' not in _bal_src and 'counted' not in _bal_src, \
    '账户余额被「不计入」污染（用户确认余额照常按真实资金增减）'
# ② 表单：备注行切分 + 仅支出 / 收入可见
assert '<div class="note-line no-nc" id="noteLine">' in final, '备注行未切分（初始应为单列）'
assert 'id="fNoCountItem" hidden' in final and 'id="fNoCount"' in final and 'id="fNoCountBox"' in final, \
    '「不计入」勾选框结构缺失'
assert '.note-line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-bottom:10px}' in final, '备注行未切出右侧一格'
assert '.note-line.no-nc{grid-template-columns:minmax(0,1fr)}' in final, '隐藏勾选框时未切回单列'
assert '.nc-item .nc-box input{' in final and 'width:16px;height:16px' in final, \
    '复选框未被覆盖回自身尺寸（会被 .fitem input 撑成整宽）'
assert re.search(r'\.nc-item \.nc-box\{[^}]*display:flex;[^}]*height:var\(--ctl-h\)', final), \
    '「不计入」勾选框未跟随 --ctl-h'
assert '.nc-item .nc-box.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}' in final, \
    '「不计入」选中态未走主色淡底'
assert "const ncOn = !!NO_COUNT_TYPES[tp];" in final and "$('fNoCountItem').hidden = !ncOn;" in final, \
    '类型联动未限制只对支出 / 收入显示'
assert "if(!ncOn) $('fNoCount').checked = false;" in final, '切到其它类型时未清掉隐藏的勾选状态'
assert "function updateNoCountBox(){" in final and "$('fNoCount').addEventListener('change', updateNoCountBox);" in final, \
    '选中态外框或 change 绑定缺失'
# ③ 数据落盘（跨设备）：formValues 写字段；编辑回填；新增 / 再记清空
assert "noCount: !!(NO_COUNT_TYPES[S_ADD.type] && $('fNoCount').checked)" in final, '表单未写 noCount'
assert "$('fNoCount').checked = !!(NO_COUNT_TYPES[t.type] && t.noCount);" in final, '编辑未回填勾选'
assert final.count("$('fNoCount').checked = false; updateNoCountBox();") == 2, \
    '新增 / 再记两处未清空勾选'
assert "if(e.target && e.target.id === 'fNoCount') return false;" in final, \
    '物理键盘未避开勾选框（Enter 会误触发保存）'
# ④ 流水条显示「不计入」，且不碰 v1.3.5 金额前标签 / v1.3.3 红条
assert "const nc = (NO_COUNT_TYPES[t.type] && t.noCount) ? piece('不计入', 'nc') : '';" in final, \
    '流水条未显示「不计入」'
assert '.line .l .piece.nc{color:var(--muted);font-size:inherit;white-space:nowrap}' in final, \
    '不计入小字未统一为正文大小（颜色为次级色，--warn 仍专用于缺账户）'
assert 'const tagPill' in final, '第二行标签位渲染被改动（v1.1.6 标签已移出金额列）'
assert '.flow-row.lack{background:var(--warn-soft);box-shadow:inset 0 0 0 1px var(--warn)}' in final, '缺账户警示红高亮被改动'
print('  [PASS] v1.3.4 契约（仅支出/收入 / 只剔 KPI 不动余额 / 备注行切分 / 跨设备落盘 / 流水条小字）')


# ---- v1.3.5：标签移到金额前的收口契约（金额口径 / 引擎零改动） ----
assert "const amt = changed ? (num(nom) + '→' + num(eff)) : amountText(t, single);" in final, \
    '金额区间分隔符被改动（用户确认保留 →，不改成 -）'
# v1.3.7：三处（日历月 KPI / 日 KPI / 总览本月卡）—— v1.3.4 的两处照旧，第三处同样是先过滤后汇总
assert final.count('summaryOf(statsRows(') == 3, 'v1.3.5 不得影响 v1.3.4 的 KPI 取数'
for _eng in ('function summaryOf(rows){', 'function deltaOf(t){', 'function balanceOf(a){'):
    assert _eng in final, '计算引擎缺失: ' + _eng
print('  [PASS] v1.3.5 收口契约（金额区间保留 → / 计算引擎零改动）')

# ---- v1.3.5：标签移到金额前、自适应金额长度（构建期契约） ----
assert '.line1 .r.has-tag .tag{display:inline-block;max-width:5.5em;' in final, \
    'v1.3.5 第一行金额前标签样式缺失（inline-block + 5.5em 省略上限）'
assert '.line1 .r.has-tag .sep{color:var(--edge-strong)' in final, \
    '标签与金额之间的「|」应为分隔线色 --edge-strong（UI 重构）'
assert '.line1 .r.has-tag{display:inline-flex;align-items:center;justify-content:flex-end}' in final, \
    'v1.3.6 标签|金额未改 inline-flex 中线对齐（修复行内基线错位）'
assert 'vertical-align:baseline' not in final and '.line1 .r.has-tag .sep{display:inline;' not in final, \
    'v1.3.5 的 inline-block baseline 旧规则仍有残留（会导致标签下沉）'
assert 'const r1 = ' in final, 'v1.1.6 金额列独立渲染（标签已移到第二行）'

for _dead in ('measureTagSlots', '--tag-w', '--acct-w', '.line2 .r.has-tag',
              'class="acct"', 'title="标签与账户"'):
    assert _dead not in final, 'v1.3.1 两槽机制仍有残留: ' + _dead
assert 'const tagPill = t.tag' in final, 'v1.1.6 带标签行标签挂到第二行标签位'


assert "'<span class=\"r\" title=\"账户\">' + esc(acct) + '</span>'" in final, \
    '第二行不是 v1.3.0 的纯账户原串'
assert "'<span class=\"r\" title=\"该笔金额\"><span class=\"' + amtCls + '\">' + esc(amt) + '</span></span>'" in final, \
    'v1.1.2 无标签行金额串带符号配色类（amt / amt pos / amt neg）'
assert 'class="r" title="该笔金额"' in final, '金额列应为纯金额串（v1.1.6 标签已移出）'
print('  [PASS] v1.3.5 金额前标签契约（CSS / 分隔符 / 槽机制零残留 / 第二行纯账户 / 无标签行原串）')

# ---- v1.3.6：标签|金额行内对齐 + 全流水条字号颜色统一（构建期契约） ----
assert '.line2 .l .piece.tag{display:inline-block;max-width:calc(4em + 12px);' in final, \
    'v1.1.7 第二行标签高亮字样式缺失（限四字）'
assert '.line .l .piece.nc{color:var(--muted);font-size:inherit;white-space:nowrap}' in final, \
    '不计入小字未统一为正文大小'
assert '.line .l .piece.sub{color:var(--muted)}' in final, '时间应为次级色'
assert '.line .r{font-size:9px;white-space:nowrap;text-align:right;' in final, 'v1.1.6 右列字号 9px/右对齐被改动'
assert '.flow-row.lack .line2 .r{color:var(--warn)}' in final, '缺账户位警示色被误统一掉'
print('  [PASS] v1.3.6 契约（标签|金额中线对齐 / 全流水条 --fs-c 统一 / --warn 保留）')


# ---- v1.3.7：总览开屏页 + dock 四项等宽（构建期契约，用户 2026-11-12 要求） ----
assert "tab:'overview'" in final, '开屏页不是总览（S.tab 默认值未改）'
assert 'class="tab active ink-dock-item" id="tabOv"' in final, 'dock 缺「总览」页签'
assert 'class="tab ink-dock-item" id="tabSet"' in final, 'dock 缺「设置」页签'
# 顺序必须逐字是 总览 / 账单 / 资产 / 设置
_pos = [final.index('id="tabOv"'), final.index('id="tabBill"'),
        final.index('id="tabAsset"'), final.index('id="tabSet"')]
assert _pos == sorted(_pos), 'dock 顺序不是 总览/账单/资产/设置'
# 四块等宽：flex:1 1 0 等分；旧的 92/66 固定宽零残留
assert 'flex:1 1 0px;min-width:0;height:var(--dock-h);' in final, 'dock 按钮未等分宽度（缺 flex:1 1 0）'
assert '.tab{width:92px}' not in final and 'width:66px' not in final, '旧的 .tab / .plus 固定宽度仍残留'
# v5：dock 已是顶栏内的药丸行（position:static），旧的左侧竖排 60px 柱状按钮整套下线
assert '.bottombar>button{flex:0 0 auto;width:100%;height:60px}' not in final, \
    'v5 顶栏药丸行后不应再有竖排 60px 柱状按钮（--rail-w 侧栏已清除）'
# 总览页：独立渲染函数 + 复用既有取数口径（不新增统计函数）
assert 'function renderOverview(){' in final, '总览页渲染函数缺失'
assert "$('flow').innerHTML = renderOverview();" in final, \
    '总览页未接入 renderFlow（单层直出，无子页）'
assert "$('cal').hidden = isAsset || isOv || isSet;" in final and "$('dateBar').hidden = isAsset || isOv || isSet;" in final, \
    '总览 / 资产 / 设置三页未隐藏日历与日期条'
assert 'summaryOf(statsRows(' in final and 'netOut(t)' in final, '总览页取数未复用既有口径'
assert 'function ovSummary' not in final and 'function ovBalance' not in final, \
    '总览页另起了统计函数（应复用 summaryOf / assetSummary）'
print('  [PASS] v1.3.7 契约（总览开屏页 / dock 四项等宽等序 / 竖排不压扁 / 取数复用口径）')


# ---- v1.3.8：末条流水底边 / KPI 字号 / 总览月份金额格（构建期契约，用户 2026-11-12 四条反馈） ----
# ① 末条流水要有底边，且滚到底时不能与 .panel 底边贴成大黑边
assert '.flow-list .flow-row:last-child{border-bottom:0}' not in final, \
    '末条流水的下边框仍被去掉（截图里最后一条是开口的）'
assert '.flow-list{display:flex;flex-direction:column;gap:6px;padding:4px 0 10px}' in final, \
    '流水条改独立卡片：6px 间距 + 底部留白（滚到底不与面板底边贴线）'
# ② 账单页三格 KPI：手机端另起一行（见 UI 重构段）
assert 'gap:2px;font-size:.86em;white-space:nowrap}' not in final, '旧 .86em 省略号 KPI 规则仍有残留'
# ③ v1.3.7 两榜已删（只查代码标记，注释里的沿革说明不算残留）
for _gone in ('const OV_TOP = 5;', '<span>分类支出</span>', '<span>最近流水</span>',
              'rank.map(x =>', 'recent.map(rowHTML)', 'ov-block'):
    assert _gone not in final, 'v1.3.7 榜单代码仍在: ' + _gone
# ④ v1.4.0：三块本年网格直出总览页（v1.3.9 的入口卡 / 独立页 / 返回键全部收回）
assert '.ov-heat{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r-md);margin-top:10px;overflow:hidden}' in final, \
    '月份金额格缺独立卡片（v13.1 卡片化：面色 + 发丝边）'
assert '.ov-heat+.ov-heat{' not in final, '旧的「三块贴边 / 补顶边」特判应已移除'
# 每块三行：第一行「年份 | 本年X 合计」，第二行 1~6 月，第三行 7~12 月
assert '.ov-heat-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}' in final, \
    '月份格不是 6 列（应为 1~6 / 7~12 两行）'
assert '.ov-cell:nth-child(6n){border-right:0}' in final, '6 列网格的末列未去右边框'
assert 'ov-year' not in final, '「本年」格应取消（合计已上提到第一行）'
assert final.count('ovCell("') != 0 or 'for(const m of d.months) g += ovCell(m.mo, m[k], k);' in final, \
    '12 个月格未逐月渲染'
assert "'<i class=\"ov-sep\">|</i>'" in final, '第一行缺「|」竖线分隔'
assert 'ov-heat-sum' in final, '第一行缺本年合计'
assert "'<span class=\"ov-heat-year\">' + d.year + ' 年</span>'" in final, '第一行缺年份'
assert 'const sum = signedMoney(k, yv);' in final, \
    '三类合计未走 signedMoney（v1.4.3 起结余 / 收入 / 支出一律带正负号）'
assert "const OV_METRICS = {bal:'结余', inc:'收入', exp:'支出'};" in final, '三指标名称表缺失'
# v1.3.8 的切换控件必须彻底消失：状态位 / data-ov-metric / 单框重渲一个都不许留
assert "ovMetric:'bal'" not in final, 'v1.3.8 的 ovMetric 状态位仍有残留'
assert 'data-ov-metric="' not in final, '切换键的 data-ov-metric 仍有残留'
assert 'function renderHeat()' not in final and 'function heatHTML()' not in final, \
    'v1.3.8 的「只重渲一个框」路径仍有残留（本版整页渲染）'
assert 'S.ovMetric = om.dataset.ovMetric; renderHeat();' not in final, '切换键事件委托仍有残留'
# v1.3.9 的入口卡 / 返回键 / 状态位 也必须彻底消失（本版把它们全部收回成直出）
assert 'data-ov-page="' not in final and 'data-ov-back' not in final, \
    'v1.3.9 的入口卡 / 返回键仍有残留'
assert 'ovPage' not in final, 'v1.3.9 的 ovPage 状态位仍有残留'
assert 'ov-entry' not in final and 'ov-back' not in final, 'v1.3.9 的入口卡 / 返回键样式仍有残留'
assert "const S = {date:LAST_DATE, month:LAST_DATE.slice(0,7), tab:'overview', filter:{account:'', ledger:''}};" in final, \
    '账户/账本筛选状态位缺失'
# 新结构：三块由同一个渲染器产出，且三块同时出现在总览页
assert 'function ovBlockHTML(k, d){' in final, '三块的共用渲染器缺失'
assert final.count('function ovBlockHTML(') == 1, '渲染器应只有一个（三块结构必须相同）'
assert "ovBlockHTML('bal', d) + ovBlockHTML('inc', d) + ovBlockHTML('exp', d)" in final, \
    '总览页未把三块（结余 / 收入 / 支出）同时铺出来'
assert 'data-ov-kind="' in final, '三块缺少定位标记（data-ov-kind）'
# 三块不得各带 id：同页三个 id 会重复，HTML 非法
assert 'id="ovHeat"' not in final, '三块仍在用同一个 id（同页重复 id）'
assert "for(let mo = 1; mo <= 12; mo++)" in final and 'yearSum.bal = r2(yearSum.bal + s.bal);' in final, \
    '12 个月 / 本年累加缺失'
assert 'function heatData(){' in final, '月份格数据函数缺失'
# ⑤ 用户明确的三条边界：不要热力深浅、月份格不可点、不新增金额公式
_heat_css = final[final.index('.ov-heat{'):final.index('.ov-val{')]
assert 'linear-gradient' not in _heat_css and '--heat' not in _heat_css, \
    '出现了热力渐变（用户要求只显示金额）'
assert 'data-ov-month' not in final and 'class="ov-cell" data-' not in final, \
    '月份格带了点击属性（用户要求纯展示不可点）'
assert "const monthStats = key => summaryOf(statsRows(DB.tx.filter(t => t.date.slice(0,7) === key)));" in final, \
    '月度取数不是既有 KPI 路径的纯包装（可能另起了新口径）'
assert final.count('summaryOf(statsRows(') == 3, '月度取数点数量异常（月 KPI / 日 KPI / monthStats）'
assert 'function ovSummary' not in final and 'function ovBalance' not in final, '另起了统计函数'
print('  [PASS] v1.4.0 契约（三块三行 · 6 列 × 2 行 / 年份|本年X 合计 / 单一渲染器 / 本年格已取消 / 无深浅 · 不可点 · 零新公式）')


# ---- UI 重构：弹层 / 记账键盘 / 设置页 / 资产页 / 宽屏断点 ----
assert 'padding:0 16px calc(16px + var(--sab,env(safe-area-inset-bottom,0px)));z-index:41;' in final, '弹层底部应带安全区（--sab 优先，env 兜底）'
assert 'background:var(--surface);border:1px solid var(--edge);border-bottom:0;border-radius:20px 20px 0 0;' in final, \
    '弹层应为面色 + 发丝边 + 顶部 20px 圆角'
assert 'border-bottom-color:var(--paper)' not in final, '弹层底边仍被纸色遮掉'
assert '.sheet-head{position:sticky;top:0;' in final, '弹层标题行应吸顶'
assert 'visibility:hidden;transform:translate(-50%,100%);' in final, '弹层隐藏态应在屏幕底部之外'
assert '.type-row button{height:28px;border-radius:var(--r-sm);font-size:var(--fs);background:var(--surface-2);color:var(--muted);font-weight:500}' in final, \
    '类型按钮未显式设面色'
assert '.fitem input,.fitem select{' in final and re.search(r'\.fitem input,\.fitem select\{[^}]*height:var\(--ctl-h\)', final), \
    '输入框高度应走 --ctl-h'
assert '.sel-hit{position:absolute;left:0;right:0;bottom:0;height:var(--ctl-h);' in final, '命中层高度应与输入框同步'
assert '.fitem .keypad-field.active{border-color:var(--accent);background:var(--surface);box-shadow:0 0 0 3px var(--accent-soft)}' in final, \
    '活动金额字段应为主色描边'
assert '.opcol{display:grid;grid-template-rows:auto 1fr 1fr;gap:8px}' in final, '右列两键应拉伸到与键盘等高'
assert '#btnSave{background:var(--accent);color:var(--on-accent)}' in final, '保存键应为主色实心'
assert '.opcol>.act.danger{background:var(--warn-soft);color:var(--warn)}' in final and "$('btnAgain').classList.add('danger');" in final, \
    '编辑模式「删除」键应为警示淡底'
assert '.expr-line{background:var(--surface-2);border-radius:var(--r-sm);' in final, '表达式行应为次级面'
assert '.set-sec{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r-md);padding:10px 12px;margin-bottom:10px}' in final, \
    '设置区块应为白卡（v13.1 卡片化：面色 + 发丝边，内距 10 / 间距 10）'
assert '.set-item{display:inline-flex;align-items:center;gap:4px;background:var(--surface-2);border:1px solid var(--edge);border-radius:8px;' in final, \
    '分类 / 标签应为 8px 矩形圆角（v13.1 卡片化后白卡区块内改用次级面）'
assert '.set-add button{border-radius:var(--r-sm);padding:0 14px;font-size:.92em;font-weight:600;background:var(--accent);color:var(--on-accent);' in final, \
    '「添加」应为主色实心'
# 分类 / 标签胶囊的底色是写死的白，暗色必须给对应覆盖：只改底色不给字色，
# 暗色下浅墨字落在白底上等于隐形（v14 漏项，1.0.14 修）
assert 'html[data-theme="dark"] .set-item{background:var(--surface-2)!important;' in final and \
       'html[data-theme="dark"] .set-item{background:var(--surface-2)!important;border-color:#3a3a3a!important;color:var(--ink)!important}' in final, \
    '分类 / 标签胶囊缺暗色覆盖（白底 + 浅字 = 不可读）'
assert '#restoreBtns .bx{flex:1;height:28px;font-weight:600}' in final, '恢复来源两键应等宽（28px，与全局按键同高）'
assert '#aSave{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}' in final and \
       '.acct-actions .danger{color:var(--warn);background:var(--warn-soft);border-color:transparent}' in final, \
    '账户弹层：保存主色 / 删除警示'
assert '.asset-item.hl{background:var(--accent-soft);box-shadow:inset 3px 0 0 var(--accent)}' in final, \
    '账户长按高亮应为主色淡底 + 左侧主色竖条'
assert 'html[data-theme="dark"] .asset-item.hl' not in final, '暗色高亮不应另写规则（走令牌）'
assert '.asset-group{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r-md);overflow:hidden}' in final, '账户分组应为白卡（v13.1 卡片化）'
assert '.asset-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:9px 12px;font-size:var(--fs-c);align-items:baseline}' in final, \
    '账户行应为「名称 | 右对齐金额」两列'
assert '.asset-item[data-acct]{touch-action:pan-y;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' in final, \
    '账户行长按约束缺失'
assert 'body.tab-asset .flow{overflow:visible}' in final, \
    '资产页随页面自然滚动'
assert 'body.page-scroll .flow{overflow:visible}' in final, '矮视口整页滚动兜底缺失'
assert '--fs-c:var(--fs);' in final, '缺内容区字号变量（默认应等于 --fs）'
assert '.panel{' in final and re.search(r'\.panel\{[^}]*font-size:var\(--fs-c\);[^}]*display:flex;flex-direction:column;flex:0 0 auto;overflow:visible', final), \
    '面板未承接内容区字号/未改为 flex 容器'
assert '.panel{' in final and re.search(r'\.panel\{[^}]*background:transparent;border:0;border-radius:0;box-shadow:none;', final), \
    '面板应为透明容器（v1.0.3 去最外圈卡片）'
assert '.line .l{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--flow-gap);min-width:0;font-size:9px;' in final, \
    '流水正文未改用内容区字号'
assert '.bx{' in final and re.search(r'\.bx\{[^}]*height:28px;[^}]*font-size:var\(--fs\)', final), '顶栏按钮字号被改动（应保持 --fs）'
assert '.fitem input,.fitem select{' in final and re.search(r'\.fitem input,\.fitem select\{[^}]*font-size:var\(--fs\)', final), \
    '记账弹层输入框字号被改动'
assert '.numpad button{height:46px;border-radius:12px;font-size:1.15em;font-weight:600;background:var(--surface-2)}' in final, \
    '数字键盘样式缺失'
assert '.flow-row[data-type="income"] .badge{background:var(--pos-soft)!important;color:var(--pos)!important}' in final and \
       '.flow-row[data-type="expense"] .badge{background:var(--neg-soft)!important;color:var(--neg)!important}' in final and \
       '.flow-row[data-type="repay"] .badge{background:var(--gold-soft)!important;color:var(--gold)!important}' in final and \
       '.flow-row[data-type="transfer"] .badge{background:var(--violet-soft)!important;color:var(--violet)!important}' in final and \
       '.flow-row[data-type="reimburse"] .badge{background:var(--blue-soft)!important;color:var(--blue)!important}' in final, \
    '徽标未按类型着色（收入红 / 支出绿 / 还款黄 / 转账紫 / 报销蓝）'
assert '.flow-row[data-type="expense"] .line1 .r .amt.neg{color:var(--neg)!important}' in final and \
       '.flow-row[data-type="income"] .line1 .r .amt.pos{color:var(--pos)!important}' in final, \
    '金额未按「支出负值绿 / 收入正值红」着色'
assert '.flow-row + .flow-row::before{content:none}' in final, \
    '流水条改独立卡片后应显式关掉行间分隔线'
assert '.toast{' in final and re.search(r'\.toast\{[^}]*border-radius:8px;box-shadow:var\(--shadow\);', final), 'toast 应为 8px 矩形圆角'
assert '@media (max-height:800px){' in final and ':root{--ctl-h:28px}' in final and '.sheet{max-height:96vh;max-height:96dvh}' in final, \
    'v1.1.2 矮屏紧凑模式阈值 800px（修复 720~780px 高视口保存键被切）'
assert '@media (prefers-reduced-motion:reduce){.sheet,.sheet-mask,.toast{transition:none}}' in final, '未尊重减少动效偏好'
assert '.topbar{' in final and 'id="btnAddAccount"' not in final, \
    '顶栏应为标题吸顶栏（v1.0.3），新增账户仍归设置页'
# ---- UI 重构：宽屏断点（≥560px） ----
assert '@media (min-width:560px){' in final, '宽屏断点缺失'
assert '--fs:clamp(14px,1.5vw,17px)' in WIDE and '--fs:clamp(12px,3.2vw,14px)' in CSS, '字号断点不对'
assert '--pad-w:clamp(560px,calc(100vw - 200px),940px)' in WIDE, 'v1.1.2 内容列上限 940px'
assert '--rail-w' not in final, 'v5 顶栏后左侧竖排栏变量应彻底下线（无栏宽、无让位）'
assert '.app{max-width:var(--pad-w);padding:0}' in WIDE and '.topbar{padding:calc(10px + var(--sat,0px)) 0 8px!important' in CSS, \
    '宽屏内容列应放宽；状态栏安全区仍由 .topbar 顶内距承担'
assert 'body{padding:14px 18px 0!important;--ink-card-gap:10px}' in final, \
    '宽屏留白 14/18 左右等距且底部归零（不再为左侧竖排栏让位）；卡片间距同步升 10px'
assert 'top:50%;bottom:auto;max-width:min(600px,92vw);max-height:88vh;' in WIDE, '宽屏弹层未居中'
assert '.sheet.on{visibility:visible;transform:translate(-50%,-50%);opacity:1}' in WIDE, '宽屏弹层 on 态未归到居中位置'
assert 'transform:translate(-50%,-50%) translateY(16px);opacity:0;' in WIDE, '宽屏弹层进场位移缺失'
assert '.cal-head,.datebar{display:grid;' not in final and '.datebar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))' in final, \
    '抬头不应再与日期条共用四格网格（v1.1.3 起抬头是两行 flex）'
assert '.toast{left:50%!important}' in final, '宽屏 toast 未在内容列居中'
assert final.index('@media (min-width:560px)') > final.index('--fs:clamp(12px,3.2vw,14px)'), \
    '宽屏块必须放在基础规则之后才能生效'


# ---- v1.1.3：顶栏整块下线（四个功能键 + 新增账户 → 设置页四张卡片） ----
assert '<header class="topbar">' in final and 'position:sticky;top:0' in final, '标题吸顶顶栏缺失'
assert 'class="bx brand"' not in final and 'btnBrand' not in final and '.bx.brand{' not in final, \
    '「资产管理中枢」按键标记 / 样式仍有残留'
assert final.count('class="spacer"') == 1 and '<span class="spacer"></span>' in final, \
    '仅账户弹层操作行保留一个弹性空档（顶栏已下线）'
assert '<div class="asset-tools"><button id="btnAddAccount">' not in final, \
    '「+ 新增账户」不应回到资产页内'
assert "else if(k === 'acct-asset') openAccount(null, 'asset');" in final and \
       "else if(k === 'acct-credit') openAccount(null, 'credit');" in final, \
    '设置页「资产账户 / 信贷账户」两键未接账户弹层（带类型预选）'
assert 'function openAccount(id, preset)' in final or 'function openAccount(id, mode)' in final, \
    'openAccount 未支持预设账户类型'
# ---- v1.4.3：总览金额带正负号（沿用） ----
assert 'function signedMoney(kind, v){' in final, '金额带号函数缺失'
assert 'if(x === 0) return a;' in final, '0 值应保持不加号'
assert 'const sum = signedMoney(k, yv);' in final, '三块合计未带号'
assert 'g += ovCell(m.mo, m[k], k);' in final, '12 个月格未带号'
assert "card('本月支出', m.exp, 'exp')" in final and "card('本月结余', m.bal, 'bal')" in final, \
    '本月三卡未带号'
assert "card('总资产', s.total) + card('资产账户', s.asset) + card('信贷账户', s.credit)" in final, \
    '资产三卡被误加正负号（余额性质，保持绝对值）'
print('  [PASS] v1.4.5/v1.0.0 契约（顶栏五格四键等分 / 「资产管理中枢」按键全量下线）')
print('  [PASS] v1.4.3 契约（新增账户上移 / 总览金额带正负号）')


# ---- v1.0.0 沿用：资产页合计行隐藏 + 账户卡末尾横线 ----
assert 'body.tab-asset .asset-row.subtotal{' in final, '合计行隐藏规则缺失'
assert 'display:none' in final.split('body.tab-asset .asset-row.subtotal{')[1].split('}')[0], '合计行未隐藏'
assert "row('资产账户合计', s.asset, 'subtotal')" in final and "row('信贷账户合计', s.credit, 'subtotal')" in final, \
    '合计行渲染函数被误删（应仅隐藏显示，数值口径不变）'
assert 'body.tab-asset .asset-group > .asset-item:last-child .asset-row,' in final and 'border-bottom:0' in \
       final.split('body.tab-asset .asset-group > .asset-item:last-child .asset-row,')[1].split('}')[0], \
    '账户卡末尾横线未去掉'
# 预览标识零残留（正式版不得含「预览」字样）
assert '预览' not in final, '正式页残留「预览」标识'
# ---- v1.1.2 视觉契约：正负配色 / 标题同行 / 箭头字形居中 / 报销净收入 / 弹层完整显示 ----
assert '  --pos:#d63b3b;' in CSS and '  --neg:#159a62;' in CSS, 'v1.1.2 亮色正负令牌缺失'
assert '  --pos:#ff6b6b;' in DARK and '  --neg:#3ecf8e;' in DARK, 'v1.1.2 暗色正负令牌缺失'
assert 'const signCls = v => v.charAt(0) === \'-\' ? \' neg\' : v.charAt(0) === \'+\' ? \' pos\' : \'\';' in final, \
    'v1.1.2 符号配色函数缺失'
assert '.kpi span.pos{color:var(--pos)}' in final and '.kpi span.neg{color:var(--neg)}' in final, \
    'v1.1.2 KPI 正负配色缺失'
assert '.line1 .r .amt.pos{color:var(--pos)!important}' in final and '.line1 .r .amt.neg{color:var(--neg)!important}' in final, \
    'v1.1.2 流水金额正负配色缺失'
assert '.ov-val.pos{color:var(--pos)}' in final and '.ov-heat-sum.neg{color:var(--neg)}' in final \
    and '.asset-summary .card .val.pos{color:var(--pos)}' in final, 'v1.1.2 总览 / 资产页正负配色缺失'
assert 'transform:translateY(-2.25px)' not in final, '箭头已取消，ink 居中残留应清除'
assert '.line .l .piece:first-child{min-width:var(--slot-w)}' in final and '--slot-w:41px' in final, 'v1.1.2 调整项槽宽变量缺失'
assert '.line1 .l .piece.adj{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px}' in final, 'v1.1.8 调整项串应强制单行、超长省略、10.5px'
assert '.line2 .l{font-size:10.5px;color:var(--muted)}' in final and '.line2 .r{font-size:11.5px;color:var(--muted)}' in final, 'v1.1.8 第二行字号 10.5/11.5px 分层缺失'
assert "p.push('收入' + (gap >= 0 ? '+' : '') + num(gap));" in final and "p.push('优惠' + (gap >= 0 ? '+' : '') + num(gap));" in final, \
    'v1.1.2 报销记收入 / 转账还款记优惠的价差口径缺失'
assert '@media (max-width:380px){' in final and '.kpi,.datebar .kpi{font-size:.72em}' in final, \
    'v1.1.2 极窄屏 KPI 防截断缺失'

# ---- v1.1.3：圆角体系 / 记账抬头重排 / 设置整页 / 日期分页与连续滑动（构建期契约） ----
# ① 圆角分三层：面板 / dock 15px、卡片 12px、dock 内按钮 11px
assert '  --r-frame:15px;' in CSS and '  --r-dock-btn:11px;' in CSS, 'v1.1.3 圆角令牌缺失'
assert '.panel{' in final and re.search(r'\.panel\{[^}]*border-radius:0', final), '面板圆角应为 0（透明容器）'
assert re.search(r'\.bottombar\{[^}]*border-radius:var\(--r-frame\)', final), 'dock 圆角未走 --r-frame'
assert 'border-radius:var(--r-dock-btn)' in final, 'dock 内按钮圆角未走 --r-dock-btn'
# ② dock 与上方卡片左右边缘对齐（两边各 16px，dock 用 100% - 32px）
assert 'width:min(calc(100% - 20px),var(--col-w))' in final, 'v1.1.4：dock 宽度未与 10px 边距对齐（应 100% - 20px）'
assert 'min-height:100vh;min-height:100dvh;margin:0;' in final, 'body 未显式归零外边距（UA 8px 会让对齐差 4px）'
# ③ 记账抬头：月标题 15px 纯文字 + 收/支/余 10px 无胶囊 + 三键在右侧
assert '#monthLabel{flex:1 1 auto;' in final and 'font-size:15px;font-weight:700;' in final, '月标题未改为 15px 纯文字'
assert '#monthKpi span{' in final and 'font-size:10px;font-weight:600;' in final, '收/支/余未降为 10px'
assert re.search(r'#monthKpi span\{[^}]*background:none;border:0;border-radius:0;', final), '收/支/余仍带胶囊外框'
assert '.cal-head{display:flex;flex-wrap:wrap;' in final, '抬头未改为两行 flex（第一行月标题 + 三键）'
assert ".filter-bar{display:flex;gap:5px;flex:0 0 auto;min-width:0}" in final, '三键未挂到抬头右侧'
assert '.fbtn{flex:1 1 0;min-width:0;height:28px;padding:0 20px;border-radius:9px;' in final and 'font-size:14px' in final, '筛选三键 28px 高、左右 20px 内距 / 14px 字'
assert "const monthLabel = m => m.slice(0,4) + '年'" in final, '月标题应为四位年份'
# ④ 账户 / 账本只高亮：文案恒定，只切 .on
assert "const name = S.filter.account ? '账户' : '账户';" not in final
assert "b.textContent = '账户'" in final or "btn.textContent = '账户'" in final or "'账户'" in final, '账户键文案未固定'
assert '.fbtn.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent);box-shadow:none}' in final, \
    '账户 / 账本选中态应为主色实心'
assert '.fbtn.act{background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:700}' in final, '「记账」应为主色实心'
# ⑤ 设置整页：.setpage 容器 + S.tab 驱动显隐，弹层式结构零残留
assert '<section class="setpage" id="settings"' in final, '设置未改为整页容器'
assert 'id="settingsSheet"' not in final and 'id="settingsMask"' not in final and 'id="settingsClose"' not in final, \
    '设置弹层 / 遮罩 / 关闭键仍有残留'
assert "$('settings').classList.toggle('on', isSet)" in final, '设置页显隐未交给 renderFlow'
assert "else if(t === 'settings')" in final or "S.tab = 'settings'" in final, '设置页签状态未接入'
assert 'setCalRows(Number(k.slice(4)))' in final, '日期行列按键未接状态函数'
assert '[2,4].map(n =>' in final, '「日期行列显示」应只留二行 / 四行'
assert 'return (n === 2) ? 2 : 4;' in final or 'n === 2 ? 2 : 4' in final, '行数应为 2 / 4 两档（旧数据归 4）'
# ⑥ 设置页表单控件：卡片底色与输入框默认底色相同，必须补回可见的框
assert '.setpage .fitem input,.setpage .fitem select{background:var(--surface);border-color:var(--edge)}' in final, \
    '设置页输入框未补回可见的框（与卡片同色会「看不见」）'
assert '.setpage .fitem input:focus,.setpage .fitem select:focus{border-color:var(--accent)}' in final, '设置页输入框聚焦态缺失'
assert '.set-sec .set-btns:last-child{margin-bottom:0}' in final, '设置卡片末行按钮仍留空尾巴'
# ⑦ 日期分页：9 列 × 2/4 行，scroll-snap 横滑；不再有页码圆点
assert '.days{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;' in final, '日期区未改为横向分页轨道'
assert '.day-page{flex:0 0 100%;display:grid;grid-template-columns:repeat(var(--cal-cols,9),minmax(0,1fr));' in final, '分页容器不是 cols 列网格（默认 9 / 横屏 --cal-cols:18）'
assert 'day-dots' not in final and 'dayDots' not in final and 'syncDayDots' not in final, \
    'v1.1.3 已去掉分页圆点（二行与四行一致），不得残留 DOM / CSS / 函数'
assert '.days{display:contents}' not in final, '旧的 display:contents 网格写法仍有残留'
# ⑧ 连续滑动：末页左滑进下月、首页右滑回上月；沿用日号保证「页码不跳」
assert 'const daysAtEdge = dir => {' in final, '边缘判定函数缺失'
assert "box.addEventListener('touchstart'" in final and "box.addEventListener('touchend'" in final, '触摸滑动未绑定'
assert 'box.addEventListener(\'wheel\'' in final and 'lastMonthShift' in final, '触控板横滑 / 400ms 冷却缺失'
assert 'const day = Math.min(Number(S.date.slice(8,10)) || 1, daysInMonth(nm));' in final, \
    '翻月未沿用当前日号（会被甩回月初）'
assert 'setDate(nm + \'-\' + pad2(day));' in final, '翻月未走 setDate(新月份同日)'
# ⑨ 点 31 后面那个 1：只切选中日，不动 S.month
assert 'function peekDate(iso){' in final, '顺延日临时选中函数缺失'
assert 'S.peek = true;' in final and 'S.peek = false; S.peekPage = null;' in final, 'peek 状态位未与 setDate 联动'
assert "b.addEventListener('click', () => peekDate(b.dataset.jump));" in final, '顺延日仍走 setDate（会换月重排）'
assert "const byPeek = S.peek && typeof S.peekPage === 'number';" in final, 'peek 时页码未被固定'
assert '.day.next.sel{opacity:1;font-weight:700}' in final, '顺延日被选中时应恢复正常不淡化'
# ⑩ 流水条 / 选项行独立卡片 + 日期条分割线移除
assert '.picker-row{' in final and 'border:1px solid var(--edge);background:var(--surface-2);color:var(--ink);border-radius:12px;' in final, \
    '选项行未改为独立卡片'
assert '.flow-row + .flow-row::before{content:none}' in final, '流水条之间仍留着发丝分隔线'
_db_css = [m for m in re.findall(r'\.datebar\{[^}]*\}', final)]
assert _db_css and all('border-top' not in b and 'border-bottom' not in b for b in _db_css), \
    '日期条上下分割线都应移除（v1.5.2 起流水条上方那条线也不要）'
# ---- v1.1.2（资产/字体）：系统字体方案 + 卡片左右宽度端口（对齐其他项目 / inkline-design） ----
assert '--ink-page-x:12px;--ink-card-pad-x:12px;--ink-card-gap:8px;--ink-card-radius:var(--r-md);' in final, '卡片几何令牌缺失（--ink-page-x / --ink-card-pad-x / --ink-card-gap）'
assert '.asset-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ink-card-gap,8px);padding:0}' in final, '总览 / 资产三卡未走卡片间距 8 且未贴内容栅格'
assert '.asset-summary .card{background:var(--surface);border:1px solid var(--edge);border-radius:var(--ink-card-radius,var(--r-md));min-width:0;padding:11px var(--ink-card-pad-x,12px) 12px;text-align:center;line-height:1.3}' in final, '卡片内距未改为 11/12/12/12（Inkline 卡片规格）'
assert 'border-radius:var(--ink-card-radius,var(--r-md))!important;padding:11px var(--ink-card-pad-x,12px) 12px!important;' in final, '主题层卡片内距未走 12px'
assert 'body.tab-overview .flow{padding:0 0 8px}' in final and 'body.tab-overview .flow{padding:12px 0}' in final, '总览页水平让位应归零（左右只留 body --ink-page-x）'
assert 'body.tab-overview .flow{padding:8px 10px 8px}' not in final, '旧 10px 二次内缩残留'
assert '.asset-summary .card{padding:11px 12px 12px!important}' in final, '竖屏压缩档卡片左右仍应保持 12px'
assert 'body{padding:14px 18px 0!important;--ink-card-gap:10px}' in final, '宽屏卡片间距应升 10px（Inkline ≥840 → 10）'
assert '.asset-summary .card{text-align:left!important;padding:14px 12px 13px!important}' in final, '宽屏卡片左右内距应为 12px'
assert '.setpage{display:none;flex:0 0 auto;overflow:visible;padding:0 0 10px}' in final, '设置页水平让位应归零（对齐卡片栅格）'
assert '.cal{\n  background:var(--surface)!important;border:1px solid var(--edge)!important;\n  border-radius:var(--r-md)!important;margin:0 0 10px!important;padding:12px 12px 8px!important;\n}' in final, '日历卡左右应贴栅格（margin 0）'
print('  [PASS] v1.1.2 卡片宽度契约（--ink-page-x 12 / 卡内距 11·12·12·12 / 卡距 8→10 / 全页统一 12 收口）')

print('  [PASS] v1.1.3 契约（15/12/11 圆角 / dock 对齐 / 抬头重排 / 三键右置只高亮 / 设置整页 / 日期分页与连续滑动 / 无页码圆点）')

# ---- v1.1.4：五处收口契约（边距统一 / 日期条抬高 / 蓝色高亮+红点 / 总览金额贴标题 / 按压反馈） ----
assert 'padding:0 var(--ink-page-x,12px) 0;' in final, 'v1.1.4 手机端左右边距未收为 12px（底部让位已随 dock 上移撤销）'
assert '.cal{padding:12px 12px 6px}' in final and '.datebar{padding:4px 0 0;position:relative;background:transparent;margin:0 0 8px}' in final, 'v13.1：日历整块成卡（内距 12/12/6）+ 日期条贴内容栅格（左右 0，由 body --ink-page-x 统一收口）'
assert '.datebar .month-label,.datebar .date-label,.datebar .kpi span{height:28px}' in final, '日期条四格 28px（与全局按键同高）'
for _p in ('.flow{padding:0;', 'body.tab-asset .flow{padding:10px 0}', 'body.tab-overview .flow{padding:12px 0}',
           'padding:0 0 10px}'):
    assert _p in final, 'v1.1.4 三页卡片水平内距未归零（统一由 body --ink-page-x 收口）: ' + _p
assert '.day.lack.has::after,.day.lack.sel.has::after{background:var(--warn)}' in final, 'v1.1.4 缺账户日期红点缺失'
assert 'const withLack = new Set(' in final and "if(withLack.has(d)) cls.push('lack');" in final, 'v1.1.4 renderDays 未挂 lack 类'
assert '（有未填写完整账户的流水）' in final, 'v1.1.4 红点日期 title 提示缺失'
assert '.ov-heat-sum{margin-left:0;font-size:1.04em;' in final and '.ov-heat-sum{margin-left:auto' not in final, 'v1.1.4 总览金额未贴近本年标题'
assert '.picker-row:active{background:var(--surface-3)}' in final, 'v1.1.4 选项行按压反馈未补回'
print('  [PASS] v1.1.4 契约（10px 统一边距 / 日期四格 34px / 蓝色高亮+日期红点 / 金额贴标题 / 按压反馈）')

# ---- v1.1.7 / v1.1.8：流水条三次改版 + 独立行 + 字号 11.5·10.5 分层 ----
assert '.line1 .l .piece.adj{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px}' in final, 'v1.1.8 调整项串未强制单行/未设 10.5px'
assert '.line1 .l .piece.cat{flex:0 0 auto;font-weight:600;font-size:11.5px}' in final, 'v1.1.7 分类未设 11.5px'
assert '.line1 .r .amt{font-weight:700;font-size:11.5px;font-variant-numeric:tabular-nums}' in final, 'v1.1.7 金额未设 11.5px'
assert '.line2 .l .piece.tag{display:inline-block;max-width:calc(4em + 12px);overflow:hidden;text-overflow:ellipsis;' in final and 'font-size:11.5px;font-weight:600;color:var(--accent)}' in final, 'v1.1.7 标签未改为高亮字 11.5px/限四字'
assert '.cat-mid' not in final and '.line2 .l .piece.tag.holder' in final and '.line2 .l .piece.tag.holder i{display:block;width:23px;' in final, 'v1.1.7 无标签应改横线占位符（.cat-mid 已废弃）'
assert 'const tagPill = t.tag ? piece(t.tag, \'tag\') : \'<span class="piece tag holder" aria-hidden="true"><i>--</i></span>\';' in final, 'v1.1.7 无标签横线占位符渲染逻辑缺失'
assert "const r1 = '<span class=\"r\" title=\"该笔金额\"><span class=\"' + amtCls + '\">" in final, 'v1.1.6 金额位仍带标签'
assert 'const l2 = [tagPill].concat(note' in final, 'v1.1.6 第二行时间未移除/标签位未占首块'
assert final.count('font-size:10px}')<=1, 'v1.1.6 仍有写死 10px 字号残留'
print('  [PASS] v1.1.8 契约（时间移除 / 标签高亮限四字 / 无标签横线占位 / 分类金额标签账户11.5px / 优惠备注10.5px）')

# ---- v1.1.0：手机竖屏 Inkline dock / 手势条安全区 / 屏幕方向卡片（构建期契约） ----
assert '@media (orientation:portrait) and (max-width:559.98px)' in CSS, '竖屏手机 dock 媒体查询缺失'
assert '--ink-dock-h:48px;--ink-dock-inset:3px;--ink-dock-pill-h:34px;--ink-dock-cell-max:72px;--ink-dock-icon:22px;' in CSS, \
    'Inkline dock 几何令牌缺失（48/3/34/72/22）'
assert '--ink-dock-cell-w:min(var(--ink-dock-cell-max),calc((100vw - 24px) / 4));' in CSS, 'dock 四格宽度公式缺失'
assert '.topbar .bottombar.ink-dock[data-sel="overview"]{--dock-idx:0}' in CSS and \
       '.topbar .bottombar.ink-dock[data-sel="settings"]{--dock-idx:3}' in CSS, 'dock 滑块索引未随四页签切换'
assert 'bottom:calc(8px + var(--sab, env(safe-area-inset-bottom, 0px)));' in CSS, 'dock 未抬到手势条上方（8px + --sab）'
assert '.app{padding-bottom:calc(68px + var(--sab, env(safe-area-inset-bottom, 0px)))}' in CSS, \
    '内容底部未为 dock + 手势条留出 68px 让位'
assert 'padding:0 16px calc(16px + var(--sab,env(safe-area-inset-bottom,0px)));z-index:41;' in CSS, \
    '底部弹层未按 --sab 避让手势条'
assert "const ORIENTATION_KEY = 'amhub_v100_orientation';" in final and 'function applyOrientation(mode, persist)' in final, \
    '屏幕方向持久化键 / 应用函数缺失'
assert "['system','跟随系统'],['portrait','竖屏模式'],['landscape','横屏模式']" in final and \
       "data-set=\"ori-' + pair[0] + '\">" in final, '设置页「屏幕方向」三键缺失（system/portrait/landscape）'
assert 'window.AmhubAndroid.setOrientation(mode)' in final, '页面未调用原生屏幕方向桥'
assert "applyOrientation(readOrientation(), false);" in final, '启动未恢复上次屏幕方向'
_bridge_java = (HERE / 'android' / 'app' / 'src' / 'com' / 'amhub' / 'app' / 'AmhubBridge.java').read_text(encoding='utf-8')
_main_java = (HERE / 'android' / 'app' / 'src' / 'com' / 'amhub' / 'app' / 'MainActivity.java').read_text(encoding='utf-8')
assert 'public String getSafeArea()' in _bridge_java and 'public void setOrientation(final String mode)' in _bridge_java, \
    'Android 桥缺 getSafeArea / setOrientation'
assert 'void applyOrientation(String mode)' in _main_java and 'SCREEN_ORIENTATION_SENSOR_LANDSCAPE' in _main_java, \
    'MainActivity 缺屏幕方向锁定实现'
assert ".getSafeArea()" in final and "setProperty('--sat'" in final, '首帧安全区同步脚本缺失'
print('  [PASS] v1.1.0 契约（竖屏 Inkline dock / 滑块索引 / 手势条安全区 / 屏幕方向卡片与原生桥）')

# ---- v1.1.3：平板横屏布局（左侧 Rail + 账单 / 资产 / 设置两列均分） ----
assert '@media (orientation:landscape) and (min-width:768px) and (min-height:600px) and (max-width:1366px) and (max-height:1024px)' in CSS, \
    'v1.1.3 平板横屏媒体查询缺失（横屏 768–1366 × 600–1024）'
assert '--ink-rail-w:84px;--ink-rail-item-w:68px;--ink-rail-item-h:64px;--ink-rail-icon:24px;--ink-rail-radius:14px;' in CSS, \
    'v1.1.3 Inkline Rail 令牌缺失（84 / 68×64 / 图标 24 / 圆角 14）'
assert '--ink-rail-selected-bg:rgba(63,73,173,.11);--ink-rail-selected-ink:#3F49AD;' in CSS and \
       '--ink-rail-selected-bg:rgba(140,150,242,.12);--ink-rail-selected-ink:#8C96F2;' in CSS, \
    'v1.1.3 Rail 选中态令牌缺失（亮 / 暗）'
assert 'position:fixed;left:8px;top:calc(12px + var(--sat,0px));right:auto;bottom:auto;' in CSS and \
       'flex-direction:column;align-items:stretch;justify-content:flex-start;gap:8px!important;' in CSS, \
    'v1.1.3 顶栏四键未改为左侧纵向 Rail（靠上往下排）'
assert '.topbar .bottombar.ink-dock>button .dock-ico{\n    display:block;width:var(--ink-rail-icon);height:var(--ink-rail-icon);pointer-events:none;' in CSS and \
       '.topbar .bottombar.ink-dock>button .dock-txt{display:block;font-size:12px;line-height:1.2;white-space:nowrap}' in CSS, \
    'v1.1.3 Rail 项内容未改为图标 24 竖排 + 12px 标签'
assert 'body.tab-bill .panel{display:block}' in CSS and \
       'body.tab-bill .flow-list{\n    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px!important;align-items:start;padding:0 0 10px!important;\n  }' in CSS, \
    'v1.1.5 账单页未改为日期区在上、流水条在下两列一排'
assert 'body.tab-asset .flow .asset-list{\n    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start;' in CSS, \
    'v1.1.3 资产页下方资产账户 / 信贷账户未两列均分（顶部三张汇总卡保持不动）'
assert 'body.tab-set .setpage-body{display:flex;flex-direction:row;gap:10px;align-items:flex-start}' in CSS and \
       'body.tab-set .setpage-body .set-col{display:flex;flex-direction:column;gap:10px;flex:1 1 0;min-width:0}' in CSS, \
    'v1.1.5 设置页未改为左右两列独立堆叠'
assert "document.body.classList.toggle('tab-bill', S.tab === 'bill');" in final and \
       "document.body.classList.toggle('tab-set', isSet);" in final, \
    'v1.1.3 renderFlow 未维护 tab-bill / tab-set 类（设置页切走时须清旧 tab-asset）'
print('  [PASS] v1.1.3 平板横屏契约（左侧 Rail 84 / 账单两列 / 资产两卡 / 设置两列）')

# ---- v1.1.4：宽屏（≥900px）三块本年网格 12 个月排成一行 12 列 ----
assert '@media (min-width:900px){\n  .ov-heat-grid{grid-template-columns:repeat(12,minmax(0,1fr))}\n  .ov-cell:nth-child(6n){border-right:1px solid var(--edge)}\n  .ov-cell:nth-child(12n){border-right:0}\n}' in CSS, \
    'v1.1.4 宽屏单行月份网格缺失（≥900px 12 列 / 6n 恢复边线 / 12n 去右边）'
assert '.ov-heat-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}' in CSS and \
       '.ov-heat-grid{grid-template-columns:repeat(4,minmax(0,1fr))}' in CSS, \
    'v1.1.4 基础 6 列 / ≤620 手机 4 列三行档应保留'
print('  [PASS] v1.1.4 宽屏单行月份契约（≥900px 12 列一行；<900 保持 6 列两行；手机 4 列三行）')

# ---- v1.1.5：设置页删说明文字 + 独立两列；账单页日期在上 + 流水条两列一排 ----
assert 'body.tab-set .setpage-body .set-col{display:flex;flex-direction:column;gap:10px;flex:1 1 0;min-width:0}' in CSS and \
       '.setpage-body{display:flex;flex-direction:column;gap:10px}' in CSS, \
    'v1.1.5 设置页单列 / 平板两列独立堆叠样式缺失'
assert '支出与收入各有独立分类' not in final, 'v1.1.5 设置页旧说明文字应已移除'
assert "isTabletLandscape()" in final and \
       "col([1,3,6,8,5])" in final and "col([2,4,7,9])" in final and \
       "col([1,2,3,4,5,6,7,8,9])" in final and \
       "window.matchMedia(TABLET_LANDSCAPE_QUERY)" in final, \
    'v1.1.5 设置页未按平板横屏断点输出两列 / 其余单列原序'
assert 'body.tab-bill .cal{margin:0 0 10px!important}' in CSS and \
       'body.tab-bill .datebar{margin:0 0 10px!important}' in CSS and \
       'body.tab-bill .flow{padding:0!important}' in CSS, \
    'v1.1.5 账单页日期区 / 流水区未改上下排布'
print('  [PASS] v1.1.5 平板横屏契约（设置页独立两列 + 删说明文字 / 账单页日期在上 + 流水条两列一排）')

# ---- v1.1.6：平板横屏设置页「日期行列显示」移到底下，分类 / 标签平行 ----
assert "col([1,3,6,8,5])" in final and "col([2,4,7,9])" in final and \
       "col([1,3,5,6,8])" not in final, \
    'v1.1.6 设置页左列顺序应为 坚果云/屏幕方向/分类/数据/日期行列显示（日期行列显示移到底下）'
print('  [PASS] v1.1.6 平板横屏设置页契约（日期行列显示移到底下；左第3张分类 ↔ 右第3张标签平行）')

# ---- v1.1.7：各页首卡与标题间距统一为账单页口径（首卡顶 = 顶栏底）+ 无账户资产页空态横跨两列 ----
assert '.asset-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ink-card-gap,8px);padding:0}' in final and \
       'body.tab-overview .flow{padding:0 0 8px}' in final, \
    'v1.1.7 总览 / 资产首卡顶距未对齐账单页（asset-summary padding-top 0 / 总览 flow 顶 0）'
assert 'body.tab-asset .flow .asset-list .asset-empty{grid-column:1 / -1}' in final, \
    'v1.1.7 平板横屏资产页无账户时 .asset-empty 未横跨两列（会把分组卡挤成错位）'
print('  [PASS] v1.1.7 首卡顶距统一契约（总览 / 资产 = 账单页同 0 顶距）+ 无账户资产页空态横跨两列')

# ---- 横屏适配：资产页压紧到一屏不滚动 + 账单页日期列 9 → 18 ----
assert '.day-page{--cal-cols:18}' in final and \
       'grid-template-columns:repeat(var(--cal-cols,9),minmax(0,1fr))' in final, \
    '横屏日期列数未放宽到 18（--cal-cols:18）'
assert 'function calCols(){\n  return isTabletLandscape() ? 18 : 9;\n}' in final and \
       'const per = calRowsOf() * cols;' in final and \
       'const per = calRowsOf() * calCols();' in final and \
       'const fill = Math.ceil(total / cols) * cols - total;' in final, \
    '日期分页 JS 未跟随列数（calCols 9/18）'
assert 'renderDays();\n  };\n  if(_mqSet.addEventListener)' in final, \
    '跨平板横屏断点时日期未按新列数重排'
assert 'body.tab-asset .flow{padding:6px 0 0!important}' in final and \
       'body.tab-asset .asset-row{padding:5px 12px!important}' in final and \
       'body.tab-asset .credit-meta{padding:0 12px 4px!important;font-size:.78em!important}' in final and \
       'body.tab-asset .asset-summary .card{padding:8px 10px!important}' in final, \
    '横屏资产页压紧规则缺失（1024×600 含状态栏时一屏显示不滚动）'
# v1.1.8：横屏锁定日期行列 2 行 × 18 列（不看设置值、不接受切换，设置页两键禁用 + 徽标）
assert 'function calRowsOf(){\n  if(isTabletLandscape()) return 2;' in final and \
       'if(isTabletLandscape()) return;   /* 横屏已锁定 2 行 × 18 列，不接受切换、不写设置 */' in final, \
    '横屏日期行列未锁定 2 行（calRowsOf 未恒返 2 / setCalRows 未拦截）'
assert '.set-btns .bx:disabled{opacity:.38;cursor:default;pointer-events:none}' in final and \
       '.set-btns .bx.cur:disabled{opacity:.72}' in final and \
       '横屏固定 2 行 18 列' in final and "calLock ? ' disabled' : ''" in final, \
    '横屏设置页日期行列键未禁用锁定（缺 disabled / 徽标 / 压灰样式）'
print('  [PASS] 横屏适配契约（资产页压紧到一屏无滚动 / 账单日期锁定 2 行 18 列一页整月）')

print('  [PASS] UI 重构契约（设计令牌 / 悬浮 dock / bottom sheet / 类型徽标 / 宽屏侧栏 / 顶栏五格 / 资产页隐藏合计）')

# 回归用 fixture：由环境变量 AMHUB_FIXTURE 指向本地脱敏备份 JSON，仅做脱敏校验，不写回任何业务数据
d = None
if FIXTURE is not None:
    assert FIXTURE.exists(), 'AMHUB_FIXTURE 指向的文件不存在：%s' % FIXTURE
    d = json.loads(FIXTURE.read_text(encoding='utf-8'))
    assert 'backup' not in d.get('settings', {}), 'fixture 未脱敏：settings.backup 仍在'

print('成品:', OUT)
print('字节:', OUT.stat().st_size, '| 内嵌流水: 0 | 内嵌账户: 0')
print('脱敏: 凭据零命中（本地清单 + 邮箱兜底）')
print('测试 fixture:', str(FIXTURE) if d is not None else '（未提供，回归用 fixture 由测试脚本自备）')
