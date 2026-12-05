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
- 坚果云 WebDAV 备份：手动备份 / 恢复 / 自动备份（可关），双通道（Android 原生桥 / 桌面同源中继）
- 数据导入导出：JSON 全量导出（含 `__app` / `__ver` 标记），导入时跨页合并

## 三、交付形态

| 载体 | 构建输入 | 构建脚本 | 产物 |
|---|---|---|---|
| 网页版 | `src/index-template.html` | `src/build-page.py` | `src/index.html`（不入库） |
| Android | `src/index.html` + `src/android/` | `src/android/build-apk.py` | `发行版/资产管理中枢-发行版1.0.0.apk` |
| Linux | `src/index.html` + `src/linux/` | `src/linux/build-linux.sh` | `发行版/资产管理中枢-发行版1.0.0.AppImage` |

## 四、数据契约

- `localStorage` 键前缀 `amhub_v100_`：`_db` / `_theme` / `_config` / `_nutstore` / `_autobackup` / `_added`
- 坚果云目录 `资产管理中枢`，主文件 `backup.json`
- 备份文件名 `资产管理中枢_备份_YYYYMMDD_HHMMSS.json`
- 导出 JSON 标记：`__app='资产管理中枢'`、`__ver='v1.0.0'`、`__exportedAt`（ISO 时间）

详细口径（金额两端口径、账户余额推导、报销归属、优惠串统计位置等）见 [strategy.md](strategy.md)。

## 五、UI 体系

- 统一设计令牌：色彩（`--paper / --ink / --surface / --accent …`）昼夜两套；圆角四层梯度（面板 16 / 大卡片 12 / 小卡片 10 / 按键 8 px）
- 内容区距屏幕 10px（窄屏 ≤380px 收 8px，平板 ≥600px 放大），卡片间距 8px
- 手机端 dock 底部悬浮；平板 / 桌面（≥560px）切左侧竖排导航栏 + 居中对话框
- Android 手势条 edge-to-edge：内容延伸到导航条后方，底部按 inset 避让

## 六、验证

`tests/` 下四层回归（node 直接可跑）：

| 层 | 文件 | 覆盖 |
|---|---|---|
| 口径断言 | `test-algorithm.js` | 统计口径、页面契约、版本戳、APK 内嵌一致性 |
| DOM 行为 | `test-dom.js` | jsdom 真实事件：表单 / 流水条 / 备份通道 |
| 单页行为 | `test-amhub.cjs` | 内置合成数据集，零准备可跑 |
| APK 内嵌页 | `test-apk-page.cjs` | 解包 APK 验证 assets/index.html 一致性 |
