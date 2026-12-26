# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循语义化版本。

## 1.1.8 - 2026-12-26

**横屏：资产页压紧到一屏不滚动；账单页日期锁定 2 行 × 18 列（整月一页放完，设置键锁定）**

- **横屏资产页一屏显示**：在平板横屏媒体查询（`orientation:landscape` · 宽 768–1366 · 高 600–1024）内新增 `body.tab-asset` 压紧档 —— 汇总卡内距 `8px 10px`（标签 10px / 金额 16px）、`.flow` 顶内距 6px、分组头 `4px 12px 3px`、账户行 `5px 12px`、信贷明细 `padding:0 12px 4px;font-size:.78em`、`body` 底内距 10px。1024×600 + 28px 状态栏下，顶部三卡（高 53.8）+ 6 资产 + 7 信贷两列（各 452 宽）整页完整显示：文档高 600 = 视口高、末条底 492.4，页面无纵向滚动；960×600 / 768×600 同样一屏；平板竖屏 / 手机样式不变。
- **横屏账单日期锁定 2 行 × 18 列**：`.day-page` 改 `repeat(var(--cal-cols,9),minmax(0,1fr))`，横屏断点内 `--cal-cols:18`；JS 新增 `calCols()`（横屏 18 / 其余 9），`renderDays()` 的顺延日填格与每页格数（`calRowsOf() * cols`）、`syncDaysScroll()` 页码换算同步跟随，跨断点（`matchMedia` change）自动重排日期。`calRowsOf()` 在平板横屏恒返 2（不看 `DB.settings.calRows`），`setCalRows()` 横屏直接拦截不写设置；设置页「日期行列显示」卡横屏时两键 `disabled`（二行保留选中色、四行压灰）并标徽标「横屏固定 2 行 18 列」，转回竖屏 / 手机恢复用户档位（4 行 = 默认整月，2 行 = 9 列分页）。横屏一页 18 列 × 2 行 = 36 格，31 天 + 下月 1–5 整月一页放满，无需横滑翻页；1024 宽单格 47.4px、1280 宽 61.7px、768 宽 33.2px，数字与圆点完整无重叠。
- **回归**：`test-algorithm` 380/0、`test-amhub` 284/0、`test-apk-page` 62/0；`test-amhub.cjs` 新增 ZC1–ZC7（横屏 1024×600 含状态栏资产页无滚动 / 压紧档生效 / 日期锁定 2 行 18 列一页 36 格 / `setCalRows(4)` 被拦截不写盘 / 竖屏恢复用户档位 / 横屏设置页两键禁用 + 徽标 / 转回竖屏恢复可用），`test-algorithm.js` 新增三条静态契约，`build-page.py` 新增横屏适配契约段。版本戳 1.1.8 / versionCode 27；APK 103,319 B（SHA-256 `28059c7e41425b09…`），页面哈希 `d98470392bacffd5`。

## 1.1.7 - 2026-12-26

**首卡顶距统一为账单页口径；修复资产页无账户时的卡片错位**

- **首卡顶距统一**：`.asset-summary` 顶部内距 `10px → 0`，总览 `body.tab-overview .flow` 改为 `padding:0 0 8px`；四页最上方卡片 top 均等于顶栏底（1024×768 实测 50.6px，标题底到卡顶 10px；768 竖屏 / 1440 桌面 60px；360 手机 39px），与账单页完全一致。
- **无账户资产页错位**：根因是平板横屏 `.asset-list` 为两列栅格，而空态 `.asset-empty` 作为普通栅格项占掉第一列，把「资产账户」挤到右列、「信贷账户」掉到下一行左列；现加 `body.tab-asset .flow .asset-list .asset-empty{grid-column:1 / -1}` 让空态横跨整行，下方两卡恢复同 y 并列各 452px（gap 10）。
- **回归**：`test-algorithm` 364/0、`test-amhub` 277/0、`test-apk-page` 62/0；`test-amhub.cjs` 新增 Z1（四页首卡 top 与顶栏底一致）/ Z2（无账户空态宽 914 跨两列 + 两分组同 y 均分）；`build-page.py` 新增 v1.1.7 契约。版本戳 1.1.7 / versionCode 26。

## 1.1.6 - 2026-12-26

**平板横屏设置页：「日期行列显示」移到底下，分类 / 标签平行**

- **列顺序**：平板横屏 `renderSettings()` 左列输出顺序改为 `[1,3,6,8,5]` —— 坚果云服务 / 屏幕方向 / 分类 / 数据 / 日期行列显示；右列保持 `[2,4,7,9]` —— 明暗切换 / 添加账户 / 标签 / 坚果云账号。
- **平行对齐**：左列第 3 张「分类」与右列第 3 张「标签」同为 top ≈224–225px（差 1px），下方「数据」与「坚果云账号」同为 y461px；「日期行列显示」落到左列最底（y607）。其余视口仍单列原序，功能不变。
- **回归**：`test-algorithm` 363/0、`test-amhub` 275/0、`test-apk-page` 62/0；Y3 断言改为 v1.1.6 口径（分类↔标签 top 差 ≤2px、日期行列显示在左列末位）；`build-page.py` 新增 v1.1.6 契约。版本戳 1.1.6 / versionCode 25。同步提交并推送 GitHub（累计 v1.1.0–v1.1.6 改动合并为一次发版提交）。

## 1.1.5 - 2026-12-26

**平板横屏：账单页改日期在上 + 流水条两列一排；设置页删说明文字 + 独立两列堆叠**

- **账单页**：`body.tab-bill .panel` 去掉左右两列栅格，恢复单列顺序（日历卡 → 日期条 → 流水区）；`.flow-list` 在平板横屏改两列栅格（`repeat(2,minmax(0,1fr))`，gap 6），流水条卡片一排两张，各 454px（1024 宽）。
- **设置页**：删去原先夹在网格里的浮动说明文字（「支出与收入各有独立分类…」）；平板横屏由脚本按断点输出左右两列 `.set-col` 各自独立堆叠 —— 左列「坚果云服务 / 屏幕方向 / 日期行列显示 / 分类 / 数据」，右列「明暗切换 / 添加账户 / 标签 / 坚果云账号」，右列「标签」上移至「添加账户」下方不再被左列「分类」顶开；其余视口保持单列原序（DOM 顺序与视觉一致）。跨断点（matchMedia change）时设置页自动重排。
- **风险点**：设置页 DOM 在平板横屏为两列结构，其余视口为单列扁平结构；相关测试选择器（`.bx.cur` / 前五卡）在单列视口仍按原序，无行为变化。
- **回归**：`test-algorithm` 376/0、`test-amhub` 275/0、`test-apk-page` 62/0；Y1 / Y3 断言改写为 v1.1.5 口径（账单上下 + 两列卡片 / 设置独立两列与删说明文字）；`build-page.py` 新增 v1.1.5 平板契约段。版本戳 1.1.5 / versionCode 24。

## 1.1.4 - 2026-12-26

**总览页三块本年网格：宽屏 12 个月排成一行**

- **12 个月一行**：新增 `@media (min-width:900px)` 覆写 —— `.ov-heat-grid` 改 12 列（`repeat(12,minmax(0,1fr))`），`.ov-cell:nth-child(6n)` 恢复右边线、`:nth-child(12n)` 去末列右边，12 个月单行铺满；平板横屏 1024 下单格 76px、1280 单格 97px、桌面 1440 单格 78px，金额无截断（大额 8–9 字符仍完整）。
- **分档保留**：基础 6 列 × 2 行（768 平板竖屏等 620–899px）、≤620px 4 列 × 3 行（手机）不变；块头「年份 | 本年X 合计」结构不变。
- **回归**：`test-algorithm` 376/0、`test-amhub` 275/0、`test-apk-page` 62/0；`build-page.py` 新增 v1.1.4 单行月份契约；`test-amhub.cjs` 新增 Y4（1024×768 总览 12 格单行、单格 76px、无截断）。版本戳 1.1.4 / versionCode 23。

## 1.1.3 - 2026-12-26

**平板横屏：顶栏四键改左侧纵向 Rail；账单 / 资产 / 设置改两列均分**

- **左侧 Rail**（仅 `orientation:landscape` · 宽 768–1366 · 高 600–1024，排除手机横屏与桌面大屏）：`#inkDock` 固定到左侧（`left:8px; top:12px + --sat`），纵向排列、靠上往下（不居中）；栏宽 84、项 68×64、间距 8、圆角 14、图标 24 + 12px 标签，选中淡底块（亮 `--ink-rail-selected-bg:rgba(63,73,173,.11)` / `--ink-rail-selected-ink:#3F49AD`，暗 `rgba(140,150,242,.12)` / `#8C96F2`，按压底 `--ink-rail-press-bg`）；页面左侧让位 96px（84 + 12）、右侧 14px，内容列取消 940 上限。竖屏手机底部 dock、平板竖屏与桌面顶栏药丸行保持不变。
- **账单页两列均分**：`.panel` 改两列栅格（`auto 1fr` 两行），左列日历卡 + 日期条（日期条紧跟日历底部），右列流水条；两列各 1fr。
- **资产页两卡并列均分**：顶部三张汇总卡不动；`.asset-list` 内「资产账户 / 信贷账户」两卡各半宽（gap 10）。
- **设置页两列均分**：`.setpage-body` 卡片栅格两列各 1fr（gap 10），卡片下边距归零由栅格接管。
- **状态类**：`renderFlow()` 统一维护 `body.tab-overview / tab-bill / tab-asset / tab-set`（设置页不再残留 `tab-asset`）。
- **回归**：`test-algorithm` 375/0、`test-amhub` 274/0、`test-apk-page` 61/0；V4/V5/V13 与 W4/W6/W8 断言改为平板竖屏 / 横屏双口径；`build-page.py` 新增 v1.1.3 平板契约段。版本戳同步：`build-apk.py` 1.1.3 / versionCode 22；页面 title / `data-version` / `__ver` 一并更新；Linux 壳仍为 1.0.3。

## 1.1.2 - 2026-12-26

**字体改为系统字体方案（与局域网传输中枢「系统字体」同一份栈）；卡片左右宽度端口自其他项目并写入 inkline**

- **系统字体方案**：撤掉 1.1.1 的 4 条内嵌 `@font-face`（Nunito / Outfit 共约 190KB base64），改用与局域网传输中枢「设置 → 字体 → 系统字体」逐字一致的字体栈：`--ink-font-system: system-ui,-apple-system,"Noto Sans CJK SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif`、`--ink-font-system-mono: ui-monospace,SFMono-Regular,Menlo,Consolas,"Noto Sans Mono",monospace`；`interface / display / metric` 全部映射到 `var(--ink-font-system)`，`mono` 走 `var(--ink-font-system-mono)`，`tabular-nums` 不变。页面 392KB → 199KB、APK 0.19MB → 0.10MB，零外部请求、零字体下载。
- **卡片左右宽度**（对齐其他项目 / inkline-design 卡片规格）：全页水平收口由 body 左右各 10px + 各容器再 10px（合计 20px 二次内缩）改为 **body 单层 `--ink-page-x: 12px`**（宽屏仍 18px），`.flow / .cal / .datebar / .setpage / .topbar` 水平内距与边距归零；卡片左右吃满内容列（360 宽屏卡宽由 320 变 336，单卡 100 → 106.7）。卡内距改为 Inkline 卡片规格 **11 / 12 / 12 / 12**（竖屏压缩只压上下，不再压到左右 8px），圆角 14（`--ink-card-radius`），卡距 8（`--ink-card-gap`，宽屏升 10）。品牌标题、日历、日期条、本年网格、资产分组、设置卡、流水条全部与 12px 栅格对齐（品牌左缘由 22px 收到 12px）。
- **inkline-design 仓库同步**（另仓提交）：`tokens/tokens.css` 新增 `--ink-font-system` / `--ink-font-system-mono` 与 `[data-ink-font="system"]` 整页切换、`--ink-page-x` / `--ink-card-radius` / `--ink-card-pad-top|x|bottom` / `--ink-card-gap` / `--ink-card-max-w` 令牌及 `.ink-page` / `.ink-card` / `.ink-card-stack` 工具类；`tokens/tokens.json` 增加 `typography.schemes` 与 `page` / `card` 段；`docs/04-typography-fonts.md` 增「系统字体方案」专节，`docs/01-foundations.md` / `02-components.md` / `03-patterns.md` / `README.md` / `index.html`（新增整页系统字体预览开关）同步。
- **回归**：`test-algorithm` 375/0、`test-amhub` 271/0、`test-apk-page` 61/0；`build-page.py` 字体契约改为零 `@font-face` + 系统栈逐字断言，并补「v1.1.2 卡片宽度契约」。版本戳同步：`build-apk.py` 1.1.2 / versionCode 21；页面 title / `data-version` / `__ver` 一并更新；Linux 壳仍为 1.0.3。

## 1.1.1 - 2026-12-26

**换用 Inkline 字体方案（Nunito + Outfit）；标题顶距对齐回测中枢；竖屏总览压紧到整页完整显示**

- **字体方案**：对齐组合收益回测中枢 / 传输中枢 / 账户中枢的 Inkline 字体方案 —— 界面与拉丁字母用 **Nunito**（400/700），数值、金额与标题用 **Outfit**（400/700 + `tabular-nums`），中文回退系统圆体 / 黑体（`sans-serif-rounded` / Noto Sans CJK / PingFang）。四份 TTF 以 base64 内嵌，断网可用、零外部请求；替换旧的 Maple Mono + WenYuan Round（1.9MB woff2），页面体积由 2.12MB 降到 392KB，APK 由 1.49MB 降到 0.19MB。
- **标题顶距**：状态栏安全区由 `.app` 上移到 `.topbar` 顶内距（`calc(10px + var(--sat))`），`.app` 顶距归零，与回测中枢同一口径（顶栏标题距状态栏只剩 10px + 字形留白，不再叠加两层 10px）；撤掉竖屏顶栏「最小高 46px」兜底，面板起算线随内容收拢。
- **竖屏总览压紧**（仅 `orientation:portrait` 且 `<560px`，横屏 / 平板 / 桌面不变）：总览 `.flow` 顶距 12→8px、两组三卡间距 8→6px、卡片内距 12→11px、卡片数值上距 5→4px、本年三块块间 10→9px、块头内距 8→7px、月份格行距 2→1px。真机 360×791（状态栏 40 + 手势条 16）实测三块本年网格底到 dock 顶留 35px，整页完整显示；横屏 / 大屏仍沿用原节奏。
- **回归**：`test-algorithm` 375/0、`test-amhub` 271/0、`test-apk-page` 61/0；`build-page.py` 字体契约改为 4 份内嵌（Outfit / Nunito 各 400+700）与 Nunito/Outfit 令牌断言。版本戳同步：`build-apk.py` 1.1.1 / versionCode 20；页面 title / `data-version` / `__ver` 一并更新；Linux 壳仍为 1.0.3。

## 1.1.0 - 2026-12-26

**竖屏手机改用底部悬浮 Inkline dock；适配系统手势条；设置页新增屏幕方向**

- **竖屏 dock**：仅竖屏手机（`@media (orientation:portrait) and (max-width:559.98px)`）把顶栏四个页签（总览 / 账单 / 资产 / 设置）改为底部悬浮胶囊 dock，顶栏只留品牌（最小高 46px 保持面板起算线）。沿用回测中枢 Inkline 令牌：栏高 48px、内衬 3px、滑块 34px、每格上限 72px、图标 22px、胶囊 999px，离底 8px 居中。选中只由白色（暗色黑）滑块位移表达（`data-sel` 驱动 `--dock-idx`），按键透明底、图标恒定色（亮 `#DFE3EB` 栏 / `#FFFFFF` 滑块 / `#000000` 图标，暗 `#2E2E2E` / `#000000` / `#FFFFFF`），按压图标缩到 0.94。横屏 / 平板 / 桌面（≥560px 或横屏）仍走原来的顶栏药丸页签行。
- **手势条安全区**：页面首帧同步读取原生 `getSafeArea()` 注入 `--sat` / `--sab`（没有原生壳时回退 `env(safe-area-inset-*)`）。`.sheet` 底部内距改为 `calc(16px + var(--sab))`；竖屏 dock 离底 `8px + var(--sab)`；`.app` 底部留 `68px + --sab`、toast 同步上抬，内容可滚到手势条下方。原生壳 `injectSafeArea()` 只在实测值 > 0 时写入并派发 `resize`。
- **屏幕方向卡片**：设置页「明暗切换」下新增「屏幕方向」卡（跟随系统 / 竖屏模式 / 横屏模式，带「仅 App 内生效」角标），选择写入 `amhub_v100_orientation`，经原生桥 `AmhubAndroid.setOrientation(mode)` 调 `MainActivity.applyOrientation()`（`SCREEN_ORIENTATION_SENSOR_LANDSCAPE` / `SENSOR_PORTRAIT` / `UNSPECIFIED`）；配置变化后 150ms 重写 viewport 并派发 `resize`。浏览器版仅持久化选择，不改窗口方向。
- **回归**：`test-algorithm` 375/0、`test-amhub` 271/0、`test-apk-page` 61/0；`build-page.py` 新增 v1.1.0 契约段（竖屏媒体查询 / Inkline 令牌 / 滑块索引 / `--sab` / 方向键与原生桥）。版本戳同步：`build-apk.py` 1.1.0 / versionCode 19；页面 title / `data-version` / `__ver` 一并更新；Linux 壳仍为 1.0.3。

## 1.0.17 - 2026-12-25

**安全发版：轮换发布签名密钥（旧密钥泄露处置）**

- **背景**：旧 release 签名密钥（`密钥/amhub.jks` 与 `keystore.pass`）曾在公开仓库中可被匿名下载，按已泄露处理；旧证书 SHA-256 前缀 `7e7eba0d` 作废，旧 Release 资产全部下架。
- **新签名**：生成全新 RSA 3072 密钥（别名 `amhub`，DN `CN=Amhub Release, OU=AssetHub, O=Amhub, C=CN`，PKCS12，有效期 10000 天），新证书 SHA-256 前缀 `3b5f66bd`；`build-apk.py` 指纹断言默认值与 `.env.example` 同步更新。
- **仓库清理**：`密钥/` 从仓库与全部历史移除，并加入 `.gitignore`（`密钥/`、`*.jks`、`*.keystore`、`keystore.pass`、`*.pass`）；`build-apk.py` 不再自动生成密钥，缺钥直接报错；密钥只保存在私有仓库 `Twilight-lwj/keys` 的 `asset-hub/`（已同步为新密钥）与构建机本地 `密钥/`。
- **历史提交邮箱**：全部历史提交作者/提交者邮箱改为 `Twilight-lwj@users.noreply.github.com`。
- **测试数据脱敏**：回归夹具中疑似真实的消费样例改为明显虚构的占位数据。
- **升级提示**：签名已更换，旧版无法覆盖安装；请先在旧版导出备份，卸载旧版后安装 1.0.17，再导入备份。
- 版本 1.0.17 / versionCode 18；Linux AppImage 壳仍为 1.0.3，未随本次变更。

## 1.0.16 - 2026-12-13

**修平板 / 桌面端顶栏挤占状态栏（安全区被宽屏断点覆盖）**

- **问题**：宽屏断点 `@media (min-width:560px)` 里 `.app{max-width:var(--pad-w);padding:0}` 用 `padding:0` 覆盖了基础规则 `.app{padding:calc(10px + var(--sat,0px)) 0 0}` 的顶部安全区，导致顶栏顶到透明状态栏正下方、与状态栏挤在一起；手机端不受影响（走基础规则的 `10px + --sat`）。
- **修法**：宽屏 `.app` 内距改为 `.app{max-width:var(--pad-w);padding:var(--sat,env(safe-area-inset-top,0px)) 0 0}`——保留顶部状态栏安全区 `--sat`（与底部 `--sab` 一致的 `env()` 兜底），宽屏多出来的 14px 顶距仍由 `body{padding:14px 18px 0}` 提供，两者不叠加。
- **契约同步**：`build-page.py` 的宽屏 `.app` 断言、`test-algorithm` 两条宽屏留白断言随新值更新（`padding:0` → 带 `--sat`）。
- 版本戳同步：`build-apk.py` 1.0.16 / versionCode 17；页面 title / `data-version` / `__ver` 一并更新。

## 1.0.15 - 2026-12-11

**日期条与日历卡片的三要素统一成「带符号 + 正红负绿」**

- **符号规则**：支出是资金流出，按负值呈现 → `支出-546.60`；收入是流入 → `收入+1200.00`；结余按自身符号 → 正数 `结余+653.40`、透支 `结余-1034.50`。0 值不带符号（`支出0.00`），回到正常墨色，与总览三卡、流水条金额一致。
- **配色规则**：支出负值绿（`--neg`）、收入正值红（`--pos`）、结余正红负绿。撤掉原来「支出落墨 `--spent`、收入落朱 `--earned`」那套按指标名染色的写法 —— 它在浅色下收入偏暗红、支出偏墨黑，和「正红负绿」不在一个色系里。
- **两处同源**：日期旁三要素（`#dayKpi`）与日历卡片「日期切换卡」里的三要素（`#monthKpi`）都由 `kpiHTML()` 生成，改一处两处同步。日历卡片那条此前被 `#monthKpi span{color:var(--muted)!important}` 压成统一灰字，本次补 `#monthKpi span.pos/neg` 同特异性 `!important` 覆盖，颜色才真正落地。
- **金额取绝对值**：三格统一 `money(Math.abs(v))`，负号只由符号位给出，不会出现 `支出--100.00` 这类双负号。
- 回归：`test-algorithm` 新增 5 条（四种组合的函数级输出 + 两处着色规则存在且旧 `out/in` 已下线）；`test-amhub` 新增 `AA7c`（真浏览器读 `#dayKpi` / `#monthKpi` 的文本、类名与计算色，逐格比对符号与令牌色）。362/0、271/0、61/0 通过。
- 版本戳同步：`build-apk.py` 1.0.15 / versionCode 16；页面 title / `data-version` / `__ver` 一并更新。

## 1.0.14 - 2026-12-11

**修夜间模式设置页分类 / 标签胶囊「白底浅字」不可读**

- **问题**：设置页「分类」与「标签」的胶囊在 v14 的视觉层里被写死白底（`.set-item{background:#ffffff!important}`），暗色主题只给了输入框对应覆盖，漏了胶囊本身。暗色下胶囊仍是白底，字色却跟随暗色令牌变成 `#ededed` 浅墨 —— 对比度趋近于零，整片分类看起来像一排空白胶囊。
- **修法**：补 `html[data-theme="dark"] .set-item{background:var(--surface-2);border-color:#3a3a3a;color:var(--ink)}`，暗色下胶囊落回深面（`#1a1a1a`）+ 浅字 + 深灰描边；日间仍为白底深字，零改动。胶囊内的删除「×」在暗色下提亮到 `#b8b8b8`。
- 同时给 `.set-item` 显式补 `color:var(--ink)`，不再依赖继承，避免日后父级改色再次出现同类问题。
- 回归：`build-page.py` 新增暗色覆盖静态契约；`test-amhub` 新增 `S8b`（暗色下实测胶囊 `#1a1a1a` 底 / `#ededed` 字 / `#3a3a3a` 边，白底 0 残留）。270/0 通过。
- 版本戳同步：`build-apk.py` 1.0.14 / versionCode 15；页面 title / `data-version` / `__ver` 一并更新。

## 1.0.13 - 2026-12-11

**着色统一到「正红负绿」：本月三卡、流水条徽标与金额各按语义取色；日期条三要素改右对齐；资产页间距一律 10px**

- **本月三卡按数值符号着色**：撤掉「支出墨、收入朱」那套按指标名染色的覆盖，本月支出负值走绿、本月收入正值走红、本月结余正红负绿；0 值不带符号，回到正常墨色。与本年三块网格、资产页同一色义。
- **日期条三要素改右对齐**：由「居中」改为以右边边界为起点向左排（`flex-end` + `margin-left:auto`），「结余」右端贴住流水卡片右缘，「支出 / 收入 / 结余」格间固定 14px（≤380 收 9px、≤340 收 6px）。`datebar` 左右 padding 归零，日期左端与「结余」右端分别对齐卡片左右边缘（390px 实测 20 / 370，与卡片逐像素一致）。
- **流水条徽标按类型着色**：收入红、支出绿、还款黄、转账紫、报销蓝，图标字与淡底同色系。同时下线 v15 那套「所有徽标统一蓝底白字」——它在暗色主题下靠更高特异性把类型色全压成蓝块。缺账户的行不再把徽标刷成白底红字，告警改由整行 `--warn-soft` 底与账户位红字承担，徽标保持类型色。
- **流水条金额着色收窄**：支出负值绿、收入正值红；报销 / 还款 / 转账一律墨色（此前按正负号无差别染色，转账的 `2000.00` 也被染）。
- **资产页间距统一为 10px**：三卡之间 8→10、三卡与首个分组之间 24→10、分组之间维持 10；`body.tab-asset .flow` 内距 12→10。左右仍是 20px，与卡片边缘一致。
- 新增令牌：`--pos-soft` / `--neg-soft`（红绿淡底）、`--gold` / `--gold-soft`（还款黄）、`--blue` / `--blue-soft`（报销蓝），浅色与暗色各一套。
- 回归：`test-algorithm` 357/0、`test-amhub` 269/0、`test-apk-page` 61/0（`Z22d` 资产页 flow 371→367、`AA7b` 改为验右贴边，均随新基线同步）。
- 版本戳同步：`build-apk.py` 1.0.13 / versionCode 14；页面 title / `data-version` / `__ver` 一并更新。

## 1.0.12 - 2026-12-11

**账页表头收干净：去掉流水条上方那条线，三要素居中并与日期同字重；流水与本年卡再收窄一档；APK 冒烟测试按现状重写**

- **日期条去掉下分割线**：`.datebar` 的 `border-bottom` 整条移除。浅色下它是把表头与流水硬切开的浅灰线，暗色下 `--edge-strong` 看着就是一条白线；现在表头与流水之间只留 8px 留白。
- **三要素改居中**：`.datebar .kpi` 由 `flex:1 1 auto`（三等分撑满剩余宽度）改为 `flex:0 1 auto` + `margin:0 auto`，三个值按内容取宽后整体居中。三等分时「支出」紧贴日期、「结余」贴住右缘，看着散；现在格间 14px（≤380 收 9px、≤340 收 6px）。390px 实测三格 60 / 67.2 / 52.8px，日期右端到「支出」19.7px、「结余」到右界 11.7px。
- **三要素字重对齐日期**：KPI 一直是 12px 与日期同大，但字重 600，同字号下仍显得细。抬到 700，与 `#dateLabel` 一致；宽屏 15px 档同样跟随。
- **流水卡片再收窄**：上下内距 9→7px，单条行高 57.6→53.6px；宽屏 13→9px。缺账户告警行同步。
- **本年三块再收窄**：表头内距 11→8px、格子内距 8→5px、格内间距 4→2px，单卡 174→152px，三块合计省约 66px。
- **`tests/test-apk-page.cjs` 按现状重写**：这套断言整段抄自回测中枢且从未校正 —— 版本写死 `1.1.8`、默认要求深色系统栏 `#ff0d1117`、主题键要 `'dark'`（本仓是 `'night'`）、`K6/K6b/K7a/K7b/K8/K9` 仍在量 76px 侧栏 / 108px 让位 / 86px 底让位 / 字号 16px。此前从未暴露，是因为取包阶段就 `throw`（`发行版/` 为空）。逐条按 v5 实测重写，版本改为从包名解析，**31 FAIL → 61 PASS / 0 FAIL**。
- **清除 v5 前的死代码**：模板里 4 处左侧竖排栏规则（`--rail-w:76px`、`body` 左让位 `+32px`、竖排 60px 按钮、`toast` 右移半栏）早已被 v5 顶栏药丸与文末宽屏基线逐条覆盖，只剩源码噪音；宽屏 `body` 留白同步收成 `14px 18px 0` 一条口径。删除 `tests/test-dom.js`（jsdom 跑不动 2MB 单页，其 3 处版本断言已由 `test-algorithm.js` 从 `build-apk.py` 动态取源覆盖）。
- 回归：`test-algorithm` 355/0、`test-amhub` 269/0、`test-apk-page` 61/0。版本戳同步：`build-apk.py` 1.0.12 / versionCode 13；页面 title / `data-version` / `__ver` 一并更新。

## 1.0.11 - 2026-12-11

**页面可左右滑动切换；本年网格改三行四列并按正负着色；日期条四段回到同一行；流水条恢复卡片**

- **左右滑动切页**：总览 ↔ 账单 ↔ 资产 ↔ 设置 四页可用手指横滑切换，切页后 `#flow` 挂 180ms 的入场位移，方向跟手势。判定门槛 70px 且横向位移须大于纵向的 1.6 倍，竖滚流水与点按都不会误判；日历里的 `#days`（自己用横滑换月）、记账弹层与键盘不接管。
- **本年三块改三行四列**：620px 以下由 `repeat(3)`（3 列 × 4 行）改为 `repeat(4)`（4 列 × 3 行），并修正 4 列下 `nth-child` 的右边框收边（原 6n 规则在 4 列里会误伤第 2 行第 2 格）。
- **本年金额改按符号着色**：撤掉「支出墨、收入朱、结余墨」那套按指标名染色的 `!important` 覆盖，三块一律按数值正负取色 —— 正值红（`--pos`）、负值绿（`--neg`），与本月三卡、资产页同一色义。
- **日期条四段同行**：删掉 430px 以下「日期独占首行、三要素第二行」的规则，改成一条 flex 信息带：日期按内容取宽，支出 / 收入 / 结余在剩余宽度里 `space-between` 均匀铺开。原来四等分网格下日期只占 52px 却分到 96px，中间空出一段，像两端对齐。
- **日期条字阶**：`#dateLabel` 由 14px 收到 12px；KPI 在 ≤430 收到 9px、≤360 收到 8px，并恢复 `overflow:hidden + ellipsis` 防相邻格互相压字。320px 实测四段无溢出、无重叠。
- **流水条恢复卡片**：删掉「从卡片瀑布改成账页」的覆盖（透明底 + 下划线 + 直角），回到面色底 + 1px 发丝边 + 12px 圆角，行间 6px 间距；缺账户的告警行同样是卡片，只是换成 `--warn-soft` 底。
- `tests/test-amhub.cjs` 六条 v1.0.7 期的旧契约（账页行 / KPI 11px / 末条无边框 / 面板几何）改写为 v1.5.0 口径，268 项全绿；`tests/test-algorithm.js` 的 49 条历史欠账（1.1.x 期 UI 重构断言）与本次改动无关，数量前后一致（307 PASS / 49 FAIL）。
- 版本戳同步：`build-apk.py` 1.0.11 / versionCode 12；页面 title / `data-version` / `__ver` 一并更新

## 1.0.10 - 2026-12-11

**金额一律不加千分位：`25186.70` 而不是 `25,186.70`**

- `money()` 改为 `r2(v).toFixed(2)`，去掉分组逗号；账页流水、KPI、总览三卡、资产页余额与信贷已用/可用一并生效
- `src/build-page.py` 的金额契约断言同步改为「两位小数、不加千分位」
- `tests/test-amhub.cjs` 的 D7 / D14 / D15 / H16 四处金额断言改写为无逗号口径，268 项仍全绿
- 版本戳同步：页面 title / `data-version` / `__ver` / `build-page.py` 契约断言 / `build-apk.py`（1.0.10，versionCode 11）

## 1.0.9 - 2026-12-11

**回归测试契约随墨账改版更新：268 项全绿（原先 88 项长期失败）**

- `tests/test-amhub.cjs` 把「底部悬浮胶囊」的整套几何断言改写为「顶栏页签」契约：页签条 static 跟随、键高 28、四键各自 1px 边、gap 6、条内距 0
- 主题断言改到新默认（白天起手）：`--paper #ffffff` / 夜 `#000000`、系统栏 `#ffffffff` / `#ff000000`、持久化键值 `day` / `night`、按钮文案「日间模式 / 夜间模式」
- 字号与圆角断言跟随墨账令牌：`--r-lg 18 / --r-md 14 / --r-sm 10`、KPI 11px、标签 11 / 金额 12.5、流水行直角账页
- 金额断言放开千分位（`1,234.56`），版本断言对齐 1.0.x 真相源
- **顺带修掉三处真问题**：`body` 遗留 86px 底部让位（幽灵滚动 35px）归零、8 处写死系统蓝 `#2f6fed` 与 4 处写死深灰按压色改为令牌、徽标蓝底断言改为 `--accent`
- `build-page.py` 的 v15 徽标断言同步改为令牌口径

## 1.0.8 - 2026-12-11

**中文字形子集扩到 GB2312 一级 3755 字，自建分类不再回退系统字体**

- 中文字体子集 1055 → **3763 字**（页面用字 ∪ GB2312 一级全量 3755 ∪ 记账补充词），`cmap` 实测 3820 项、一级常用字零缺失
- 字重轴同步收窄到 `400 800`（界面实际只用 400/500/600/700/800），体积只涨到 **1391 KB**，比保留 300–850 省了 624 KB
- 代价：页面 0.9 MB → 2.0 MB，APK 约 +1.4 MB；换来任意自建分类（如「宠物殡葬」「塔罗占卜」）都用圆体，Android 上不再落回黑体
- 拉丁 Maple Mono 子集不变（18.9 KB，121 字形）

## 1.0.7 - 2026-12-11

**字：Maple Mono + 文源圆体 · 语义：支出落墨、收入落朱 · 金额带千分位**

- 字体：数字与拉丁换 **Maple Mono**（圆角等宽），中文换 **文源圆体**（Maple Mono CN 的中文来源）。两份都以 `woff2` 子集 base64 内嵌（拉丁 18.9 KB / 中文 553 KB，1055 字，覆盖界面全部用字 + GB2312 常见记账词），断网可用、零外部字体请求，不再依赖设备是否装了圆体——原方案只内嵌数字字体，Android / Windows 上中文会退回黑体。
- 语义：**支出落墨、收入落朱**。账页金额、日期条 KPI、总览本月三卡、本年三块网格统一按此着色；红涨绿跌只留给资产涨跌（信贷账户负值仍绿），不再投射到记账语义。结余落墨，透支才转绿。为此 `kpiHTML()` 改按语义给 class，本月三卡补 `data-ov-kind` 标记。
- 金额：`money()` 加千分位（`-25,186.70`），账页、KPI、总览、资产页一并生效；余额输入框仍取无逗号原值，正在编辑的数值可直接改动。
- 底色：`--paper` 由 `#e4e4ea` 提到纯白 `#ffffff`，夜间 `#020203 → #000000`；`setSystemBars`、head 首帧 meta、`build-page.py` 六处断言同步。
- 窄屏：日期条在 430px 以下改两行（日期独占首行、支出 / 收入 / 结余等分第二行），修掉 320px 下「12月11日支出-546…」挤成一团；本年网格在 620px 以下改 3 列 × 4 行（一季一行），千分位后的 `+14,203.50` 不再被省略号截断。

**版本戳同步**：页面 title / `data-version` / `__ver` / `build-page.py` 断言 / `build-apk.py`（1.0.7，versionCode 8）。

## 1.0.6 - 2026-12-08

**色卡：对齐三中枢统一色卡（组合收益回测中枢 1.0.8 口径）**

- 日间页面底色 `--paper` `#f1f1f3 → #e4e4ea`，白卡与页底分离度提升一档。
- 夜间重排层级：`--paper` `#0a0a0b → #020203`（近纯黑页底）、`--surface` `#131315 → #252527`（卡片深灰），二者明度差拉开；`--surface-2` `#1a1a1d → #2c2c30`、`--surface-3` `#222226 → #36363a`、`--edge` `#232326 → #323236`、`--edge-strong` `#2e2e33 → #3a3a40`，避免「线比卡片还深」的塌陷。
- 系统栏与 `meta theme-color` 同步到新页底色：日 `#e4e4ea` / 夜 `#020203`，`setSystemBars` 两处取色一并改，状态栏不与页面脱节；head 首帧 meta 同步。
- 夜间底栏按键底色由硬编码 `#2e2e33` 改走 `var(--edge-strong)`，此后随色卡联动。
- `build-page.py` 的色卡契约断言同步 6 处（白天/夜晚 `--ink`/`--paper`、暗色令牌覆盖、meta 归一、系统栏取色），断言语义不变、只换值。
- 不动「深蓝灰顶栏」这一品牌特征（本产品顶栏为页面内 dock + 页内标题，无独立 bar 令牌）。

**版本戳同步**：页面 title / `data-version` / `__ver` / `build-page.py` 断言 / `build-apk.py`（1.0.6，versionCode 7）。可覆盖安装 1.0.5，localStorage 数据保留。

## 1.0.5 - 2026-12-06

- 修复：「跟随系统」明暗切换在原生壳里不生效。根因是 Manifest 的 `configChanges` 声明了 `uiMode`，系统换肤时 Activity 不重建，WebView 的 `prefers-color-scheme` 在部分机型上不刷新、或刷新了也不派发 `change` 事件，而页面只挂了 `change` 监听，于是永不触发。现改为三条路兜底：`change` 事件、壳回调 `__amhubNativeDark`（原生推送 `uiMode` 结果）、800ms 轮询比对；另在 `visibilitychange` 回到前台时补一次。
- 原生侧：`MainActivity` 新增 `pushSystemDark()`（读 `uiMode & UI_MODE_NIGHT_MASK` 后 `evaluateJavascript` 调页面钩子），并在 `onPageFinished` / `onConfigurationChanged` / `onResume` 各推一次。
- 版本戳同步：页面 title / data-version / `__ver` / `build-page.py` 契约断言 / `build-apk.py`（1.0.5，versionCode 6）。

## 1.0.4 - 2026-12-06

- 界面（真机反馈批次）：区块全面卡片化——日历、月份金额格、账户分组、设置区块、分类/标签条目、日期条四键、流水条全部改为白底 + 发丝描边，与背景明确分层；日间底色整体加深一档（`#f7f7f8` → `#f1f1f3`，系统栏与 meta theme-color 同步）。
- 修复：缺账户行的账号位原本用 `--accent`，zinc 中性令牌化后日间 `--accent` 为近黑，会把行框与文字描成黑块——改为警示红语义（淡红底 + 红描边 + 红字）。
- 修复：夜间基态样式块的逗号选择器列表只有首项带 `body.dark` 限定，其余成了裸选择器，黑底白字泄漏到日间模式——逐项补 `html[data-theme="dark"]` / `body.dark` 门控。
- 视觉：流水条左侧徽标由按类型着色统一为固化蓝底白字（日 `#2f6fed` / 夜 `#3d7bfd`），与按键启用/选中态同款；`.badge` 仅流水条使用，无连带影响。
- 版本戳同步：页面 title / data-version / `__ver` / `build-page.py` 契约断言 / `build-apk.py`（1.0.4，versionCode 5）。

## 1.0.3 - 2026-12-06

- 界面：极简令牌体系重构——按键状态统一（日间灰边白底黑字 / 夜间灰边黑底白字 / 选中与点击固化蓝底白字）、dock 移入顶栏、设置页与总览去最外圈大卡片、页面随文档自然滚动、按键高度收窄至 28px、字号与图标整体降一档、按键文本溢出自动缩字号（下限 8px）、盈亏红涨绿跌修复。
- 视觉契约同步：`build-page.py` 系统栏取色、明暗令牌、面板/顶栏/滚动契约按新版式重写。

## 1.0.2 - 2026-12-06

- 功能：设置页「明暗切换」由两键扩为四模式——日间模式 / 夜间模式 / 跟随系统 / 日出日落，四键等宽均分一行。跟随系统响应系统深浅变化，日出日落按 18:00–06:00 自动切换；首帧即解析模式定色，兼容旧值 dark/light。
- 版本戳同步：页面 title / data-version、`__ver`、`build-page.py`、`build-apk.py`、Linux `ledger-app.py`。

## 1.0.1 - 2026-12-05

- 修复：接入 WebView 壳注入的安全区变量——页面顶部留白改为 `10px + --sat`（真机内容下移，不再贴近状态栏），dock 离底与滚动区底部让位改为 `--dock-gap + --sab`（真机 dock 上移，底部内容不再被手势条遮挡）；浏览器环境回退 `env(safe-area-inset-*)` 不变。
- 版本戳四处同步 1.0.1（页面 title / data-version / `__ver`、`build-page.py`、`build-apk.py`、Linux `ledger-app.py`）。

## 1.0.0 - 2026-12-05

首个公开发布。

- 功能：账户与流水记账（支出 / 收入 / 转账 / 还款 / 报销）、资产与信贷分类、月度统计、明暗主题、坚果云 WebDAV 备份与导入导出。
- 核心功能完全离线，数据只存本机（`localStorage`）。
- 交付形态：Android APK（WebView 壳，`com.amhub.app`）、Linux AppImage、单文件网页版。
- 出厂为全 0 空态，无内置流水与资产。
