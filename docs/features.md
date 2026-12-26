# 资产管理中枢 功能说明

单文件网页记账与资产管理看板，浏览器打开即用；Android / Linux 为同一页面的原生壳封装。出厂为全 0 空态，无内置流水与资产。

## 一、产品概览

| 项 | 说明 |
|---|---|
| 定位 | 个人记账与资产管理看板，核心功能完全离线 |
| 载体 | 网页版（单文件 HTML）、Android APK、Linux AppImage |
| 数据存储 | 本机 `localStorage`；坚果云 WebDAV 备份为可选功能 |
| 网络 | 页面无遥测、无第三方请求；联网仅发生在用户主动使用坚果云备份时 |

## 二、功能清单

### 记账
- 五类流水：支出 / 收入 / 转账 / 还款 / 报销（报销独立记账、不计入收支统计）
- 每笔流水：账户、分类、标签、金额、备注、优惠串；「收入|手续费」调整项支持单笔两个金额
- 记账面板：数字键盘 + 物理键盘双输入（桌面端 Tab 切换金额字段）
- 流水条两行结构：上行「分类 / 金额」，下行「备注 / 账户 / 标签 / 优惠」

### 总览
- 资产 / 负债 / 净资产三张总卡，账户按类目分组（现金、储蓄、信用卡、信贷等）
- 月度统计：本月与年度收支、结余；分类占比与趋势
- 缺账户流水蓝色高亮 + 日期红点提示

### 账户与设置
- 账户增删改、余额可修改、账户排序
- 分类与标签体系按流水类型独立配置
- 明暗主题一键切换，Android 壳同步系统栏配色
- 屏幕方向三档（跟随系统 / 竖屏模式 / 横屏模式），仅 App 内生效，选择持久化到 `amhub_v100_orientation`
- 坚果云 WebDAV 备份：手动备份 / 恢复 / 自动备份（可关），双通道（Android 原生桥 / 桌面同源中继）
- 数据导入导出：JSON 全量导出（含 `__app` / `__ver` 标记），导入时跨页合并

## 三、交付形态

| 载体 | 构建输入 | 构建脚本 | 产物 |
|---|---|---|---|
| 网页版 | `src/index-template.html` | `src/build-page.py` | `src/index.html`（不入库） |
| Android | `src/index.html` + `src/android/` | `src/android/build-apk.py` | `发行版/资产管理中枢-发行版1.1.6.apk` |
| Linux | `src/index.html` + `src/linux/` | `src/linux/build-linux.sh` | `发行版/资产管理中枢-发行版1.0.3.AppImage` |

## 四、数据契约

- `localStorage` 键前缀 `amhub_v100_`：`_db` / `_theme` / `_config` / `_nutstore` / `_autobackup` / `_added` / `_orientation`
- 坚果云目录 `资产管理中枢`，主文件 `backup.json`
- 备份文件名 `资产管理中枢_备份_YYYYMMDD_HHMMSS.json`
- 导出 JSON 标记：`__app='资产管理中枢'`、`__ver='v1.1.6'`、`__exportedAt`（ISO 时间）

详细口径（金额两端口径、账户余额推导、报销归属、优惠串统计位置等）见 [strategy.md](strategy.md)。

## 五、UI 体系

- 统一设计令牌：色彩（`--paper / --ink / --surface / --accent …`）昼夜两套；圆角四层梯度（面板 16 / 大卡片 12 / 小卡片 10 / 按键 8 px）
- 字体（系统字体方案，零内嵌 / 零下载）：与局域网传输中枢「设置 → 字体 → 系统字体」同一份栈 —— `system-ui → -apple-system → Noto Sans CJK SC → Source Han Sans SC → PingFang SC → Microsoft YaHei → sans-serif`，等宽 `ui-monospace → SFMono-Regular → Menlo → Consolas → Noto Sans Mono → monospace`；同一份栈已写入 inkline-design（`--ink-font-system` / `--ink-font-system-mono`、`[data-ink-font="system"]`）；标题顶距 = 状态栏 `--sat` + 10px（由 `.topbar` 承担）
- 卡片左右宽度（端口自其他项目 / inkline-design）：内容左右 12px（宽屏 18px）统一由 `--ink-page-x` 收口，卡片左右吃满内容列（360 宽屏卡宽 336）；卡内距 11/12/12/12（`--ink-card-pad-x`）、圆角 14（`--ink-card-radius`）、卡距 8（宽屏 10，`--ink-card-gap`）
- 内容区距屏幕 12px（`--ink-page-x`，宽屏 18px），卡片左右吃满内容列（360 宽屏卡宽 336）；卡片内距 11/12/12/12、圆角 14、卡片间距 8（宽屏 10）
- 竖屏手机（<560px）底部悬浮 Inkline dock：栏高 48 / 内衬 3 / 滑块 34 / 格上限 72 / 图标 22px，选中只由滑块位移表达；平板竖屏与桌面（≥560px）保持顶栏药丸页签行 + 居中对话框
- 平板横屏（横屏 · 宽 768–1366 · 高 600–1024）左侧纵向 Inkline Rail：栏宽 84、项 68×64、圆角 14、图标 24 + 12px 标签，从状态栏下 12px 靠上往下排，选中淡底块（亮 `rgba(63,73,173,.11)` / `#3F49AD`，暗 `rgba(140,150,242,.12)` / `#8C96F2`）；内容区左让 96px（rail 84 + 12）、右 14px
- 平板横屏账单页：日期区（日历卡 + 日期条）在上，流水条在下；流水条卡片两列一排（各半宽 gap 6）
- 平板横屏资产页：顶部三张汇总卡不动，下方「资产账户 / 信贷账户」两卡并列均分
- 平板横屏设置页：删去旧的浮动说明文字，左右两列各自独立堆叠（左：坚果云服务 / 屏幕方向 / 分类 / 数据 / 日期行列显示；右：明暗切换 / 添加账户 / 标签 / 坚果云账号）——「日期行列显示」移到底下，左「分类」与右「标签」平行对齐（top 差 ≤2px），「数据」与「坚果云账号」同位；其余视口仍单列原序
- 总览页三块本年网格：≥900px（平板横屏 / 桌面）12 个月排成一行 12 列（单格约 76–98px），900px 以下仍 6 列×2 行，≤620px 手机仍 4 列×3 行
- Android 手势条 edge-to-edge：首帧注入 `--sat` / `--sab`，内容延伸到导航条后方（`.app` 底部留 68px + `--sab`），弹层与 dock 离底按 `--sab` 避让

## 六、验证

`tests/` 下三层回归（node 直接可跑）：

| 层 | 文件 | 覆盖 | 现状 |
|---|---|---|---|
| 口径断言 | `test-algorithm.js` | 统计口径、页面契约、版本戳（动态取 `build-apk.py`）、APK 内嵌一致性 | **376 PASS / 0 FAIL** |
| 单页行为 | `test-amhub.cjs` | puppeteer 真浏览器 + 内置合成数据集，零准备可跑 | **275 PASS / 0 FAIL** |
| APK 内嵌页 | `test-apk-page.cjs` | 解包 APK 验证 `assets/index.html` 一致性、原生桥 / 备份 / 弹层 / 竖屏 dock 几何 | **62 PASS / 0 FAIL**（需先把当版 APK 放进 `发行版/`，否则取包阶段直接报错退出） |
