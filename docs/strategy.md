# 资产管理中枢 v1.0.0 · 策略算法说明

> 口径权威文档。界面上不写口径说明，全部定义以此为准。
>
> 本文只描述**当前生效**的口径与数据契约：金额公式、统计取数、资产口径、持久化与坚果云契约、示例演算。
> 逐版本的界面与交互变更、构建记录见 [版本更新说明.md](版本更新说明.md)。
>
> 阅读约定：断言标签里的 `vX.Y.Z` 是「该规则由哪一版引入」的溯源标记，不是当前版本号；
> 当前版本号只在 `README.md` 的版本表与 `CHANGELOG.md` 中维护。

## 一、数据来源与字段

出厂为全 0 空态（无内置流水与资产），不内嵌任何用户数据。
成品里只保留一份空骨架，字段结构与既有导出格式同构，便于直接导入：

| 字段 | 类型 | 出厂值 | 说明 |
|---|---|---|---|
| `version` | string | `"1.0.0"` | 数据格式版本 |
| `accounts` | array | `[]` | 账户；`{id,name,kind,limit,opening,note}` |
| `tx` | array | `[]` | 流水；字段见下表 |
| `categories` | object | 5 类各 `[]` | 按类型索引的分类名数组，仅支出使用 |
| `tags` | object | 5 类各 `[]` | 按类型索引的标签名数组 |
| `accountTypes` | array | `asset` / `credit` 两项 | `{id,name,mode}`，账户 `kind` 引用其 `id` |
| `settings` | object | `{}` | 业务设置；`backup` / `nutstore` 一律剔除 |
| `meta` | object | `{}` | 保留字段 |

流水 `tx` 主要字段：`id / date / time / type / category / tag / from / fromId / to / toId /
amount / discount / off / cashback / fee / reimbursed / note / recv`。

**凭据硬约束**：`normalizeDB()` 对任何导入 / 云端恢复的数据都执行
`delete o.settings.backup; delete o.settings.nutstore; delete o.nutstore;`。
坚果云账号与第三方应用密码只存本机 `amhub_v100_nutstore`，不进 `DB`、不进导出文件、
不进 APK 内嵌页面。构建脚本另做凭据零命中自检（具体凭据清单不入库，只放在构建机本地 `密钥/leak_guard.txt`，
缺省则只做通用邮箱形态兜底检查）。

## 二、完整计算口径（沿用 v1.1.22，零改动）

记号：`n(x)=Number(x)||0`，`r2(x)=四舍五入两位`，`isMove(t)=type∈{transfer,repay}`。

| 函数 | 公式 | 回答的问题 |
|---|---|---|
| `netOut(t)` | `r2(amount − discount − cashback)` | 这笔支出实际花掉多少 |
| `outOf(t)` | `r2(amount − off)` | 支出账户被扣多少 |
| `recvOf(t)` | 无 `to` → `0`；有 `recv` → `r2(recv)`；否则 `r2(amount)` | 对方到账多少 |
| `reimNet(t)` | `r2(reimbursed − fee)` | 报销净回款 |
| `diffOf(t)` | 非 transfer/repay → `0`；无 `from` 有 `to` → `recvOf(t)`；否则 `r2(recvOf − outOf)` | 转账差额 |
| `deltaOf(t)` | 支出 `−netOut`；收入 `amount+discount+cashback`；转账/还款 `diffOf+discount+cashback`；报销 `reimNet−netOut` | 对净资产的净影响 |
| `summaryOf(rows)` | 逐笔 `deltaOf` 按正负分别累加 `inc` / `exp`，`bal=inc−exp` | 日 / 月汇总 |
| `balanceOf(a)` | 期初 `opening` 逐笔加减；支出 `−amount+discount+cashback`，转账出账 `−outOf+discount+cashback`、入账 `+recvOf`，报销出账 `−amount+discount+cashback`、入账 `+reimNet` | 账户余额 |

`balanceOf` 按 `t[side+'Id'] === a.id` 优先匹配， id 缺失时退化为名称匹配。

## 三、显示口径（流水条）

第一行左＝`分类 | 3px | 调整项串`，第二行左＝`时间 | 3px | 备注`；两行共用 2 列 grid，
右列第一行只放金额（`.amt`），第二行放「标签 + 账户」。类型名是选项，**不拼进文字**，
只由左侧徽标（支/收/转/还/报）表示。

- 分类：有 `t.category` 优先；否则收入/报销/还款/转账补类型名，**支出永远不补**。
  特例：`category="还款"` 的 transfer 继续显示「还款」，不强制改成「转账」。
- 调整项：`adjustParts()` 把立减 `off` 并进优惠（`discount+off`），各段用 `|` 连成
  **一个 `.piece.adj`**，内部不再留 3px；`.line1 .l{flex-wrap:nowrap}` + 省略号保证绝不折行。
- 备注位**只取 `t.note`**，不回退分类 / 标签 / 类型名。
- 金额：`amountPair()` 给出「名义, 实际」，有差异（≥0.005）显示 `100→99.99`，
  无差异显示带符号金额；**不强制**给无差额交易加 `x→y`。
- 标签：纯文本、无黑框，位于第二行账户文本前，`max-width:5.5em` 省略。
  v1.1.0 起 `vertical-align:baseline` + `line-height:inherit`，与账户文本基线 / 行高 / 字号完全一致（需求 1）。
- 最后一条流水不画下边框，由 `.panel` 底边统一收尾。
- 全局：`--fs:clamp(12px,3.4vw,15px)`（含时间）、`--bd:2px`、`--flow-gap:3px`、白底无外框。

## 四、资产页口径

顶部三卡＝`总资产 | 资产账户金额 | 信贷账户`，金额一律 `money()` 两位小数。
账户按 `accountTypes[mode]` 分资产 / 信贷两组，各带小计，末行「总资产」＝两组之和。
信贷账户每行下方补一行：左「已用`max(0,−余额)`/`limit`」、右「可用`limit−已用`」；
`limit=0` 视为未设额度，显示 `/未设额度` 与 `可用—`。
**本版按需求 3 去掉 `.asset-row.subtotal` 的灰线下边框**，组间改由「总资产」行的黑色上边框分隔。

### 本版新增：账户余额可修改（需求 2）

资产页账户行可点击修改，另有「+ 新增账户」。用户在弹层里直接填「当前余额」目标值 `bal`，
保存时**保持所有流水影响不变**，反推期初：

```
opening_new = r2( bal_target − ( balanceOf(a)_old − opening_old ) )
```

其中 `balanceOf(a)_old − opening_old` 就是该账户上全部流水的累计影响。新建账户时该差为 0，
`opening = bal_target`。这样「改余额」不会篡改任何一笔流水，也不会让日 / 月汇总漂移。
账户 `kind` 存 `accountTypes[].id`，弹层用 `modeOfKind()` / `kindOfMode()` 在 `asset/credit`
两种 mode 之间映射，因此从旧备份导入的随机串 `kind`（如 `t155ag6n4`）也能正确编辑。

## 五、持久化与数据流

统一键 `amhub_v100_db` 存**完整 DB**（账户 + 流水 + 分类标签 + accountTypes）。
新增 / 编辑 / 删除流水、新增 / 修改 / 删除账户、设置分类标签、导入、云端恢复全部走
`persistDB()`；启动顺序为「空骨架 → 本机 DB 覆盖 → 迁移 v1.0.0 的 `amhub_v100_added`」。
v1.0.0 的 `amhub_v100_edits` / `amhub_v100_deleted` 随内嵌数据一起退役，
`amhub_v100_config`（分类标签）在首次启动时合并一次。

`applyDB(d)` 先过 `normalizeDB()` 再做整体替换，刷新页面不丢；导入 / 恢复会覆盖本机数据，
顶部「备份」可先导出。

## 六、坚果云双通道 path 契约（需求 8）

| 通道 | 出口 | `path` 语义 |
|---|---|---|
| APK | `PnlAndroid.nsRequest(reqId,method,user,pass,path,probe,body,keep)`（**恰好 8 个 String**） | 完整文件路径 `资产管理中枢/backup.json` |
| 桌面 / 浏览器 | 同源 `/ns` 中转，请求头 `X-NS-User/Pass/Path/Probe/List/Keep` | 目录名 `资产管理中枢` |

`nsBridgePath()` / `nsDirPath()` 两条幂等归一化分别兜住两端；旧目录 `资产管理中枢备份` 在原生桥
GET 返回 404/409 时由前端重试一次（原生桥本身无回退，且坚果云对不存在的父目录返回 **409**
而非 404）。`dataForSync()` 上传前剔除凭据；`applyDB()` 恢复时不动本机 `NS` 配置。

## 七、示例演算（可人工复算，`tests/test-algorithm.js` 逐项实跑）

| 样本 | 计算 | 结果 |
|---|---|---|
| ● 支出 100，优惠 4，返现 0.5 | `netOut = 100−4−0.5` | `95.5` |
| ● 转账 100，立减 2，到账 99，有出有入 | `outOf=98`，`recvOf=99`，`diffOf=99−98` | `1` |
| ● 报销 20，手续费 1，支出 10 | `reimNet=19`，`deltaOf=19−10` | `9` |
| ● 收入 100，优惠 4，返现 0.5 | `deltaOf=100+4+0.5` | `104.5` |
| ● 账户期初 500，支出 100/优惠 4/返现 1 | `500−100+4+1` | `405` |
| ● 调整项「优惠4+立减1/返现0.5/手续费0.2/回款6」 | `adjustText()` | `优惠+5|返现+0.5|手续费-0.2|回款+6` |
| ● 账户目标余额 −14000，额度 30000 | 已用 `14000.00`，可用 `16000.00` | 资产页信贷行 |
| · `money(-25186.7)` | 固定两位 | `-25186.70` |


## 八、边界与例外

1. `recv` 为历史字段，读取侧保留 `recv ?? amount` 兜底，写侧不再写。
2. `off` 为负的老记录在编辑时定向放行，免得卡在新表单校验上（沿用既有约定）。
3. 导入文件必须含 `tx` 或 `accounts` 数组，否则 `normalizeDB()` 抛「不是资产管理中枢备份文件」。
4. 云端历史份文件名 `backup_YYYYMMDD_HHMMSS.json` 是原生桥 `prune()` 的正则硬约束，不可改。
5. 安卓端不调用 LIST（原生桥 `listFiles()` 会把 `<d:collection/>` 当文件），历史版本请在坚果云客户端查看。
6. 浏览器 `file://` 直接打开时没有 `/ns` 中转也没有原生桥，坚果云按钮会给出明确提示，此时请用「导出 / 导入备份」。
7. 自动后台上传不做（页面关闭后不上传），备份靠手动或应用内定时触发。

## 十、v1.1.0 验证结果（历史实测）

| 层 | 结果 |
|---|---|
| `node --check`（页面 script 块） | PASS |
| `node tests/test-algorithm.js` | **59 PASS / 0 FAIL**（口径函数取自成品源码，非重抄） |
| 无头 Chrome 真实 DOM 回归 | **99 PASS / 0 FAIL**（`tests/test_ledger_v110.cjs`） |
| APK 内嵌页真跑冒烟 | **13 PASS / 0 FAIL**（`tests/tests/test-apk-page.cjs`） |
| APK 官方工具链验证 | 全 PASS：`aapt2 dump badging` / `apksigner verify --print-certs` / `zipalign -c 4` / `unzip -t` / dex·arsc 逐字节一致 / 内嵌页同哈希 |

## 十一、口径沿革与回滚

同类项目 v1.1.9 → v1.1.22 定下现行金额口径 → 资产管理中枢 v1.0.0 / v1.1.0 / **v1.1.2 复用且零改动**。
本项目为全新 v1.0.0，无历史版本目录。以后改口径须另开版本目录，
不得追改任一已定版目录。

## 十二、v1.1.2 变更与复验（口径零改动）

本版为**缺陷修复版**，按执行规范 v1.2 §4 递增修订号（v1.1.0 → v1.1.2）。金额口径、显示口径、
资产页口径、持久化键名、坚果云 path 契约、TYPE_RULE、流水条两行语义**全部沿用 v1.1.0**。

| 缺陷 | 实测证据 | 修复 | 影响面 |
|---|---|---|---|
| 记账/设置/账户弹层打开时屏幕最底部出现黑色系统导航栏（RGB 17,17,17，含手势条） | 真机截图自 y=2320 至屏底全黑；同机另一时刻（无弹层）同区域为白色；`dexdump` 证实原生桥 `setSystemBars(String,boolean)` 内部同时调用 `Window.setStatusBarColor` 与 `setNavigationBarColor` | 抽出 `forceWhiteBars()`，在启动、启动后 120/400/1000ms、`pageshow`/`focus`/`resize`/`visibilitychange`/`visualViewport.resize`、以及三个弹层的开关（含 80/260/600ms 延迟重试）重复刷 `#ffffff`；`html{background:#fff;color-scheme:light}` 与深色模式 `theme-color` 兜底 | 仅系统栏配色，DB / 口径零改动 |
| 弹层与 dock 底部内容贴屏过近 | 最后一行键盘下方仅约 8 CSS px 白边 | `.sheet` 底部内边距 10px → `calc(20px + env(safe-area-inset-bottom,0px))`；`.bottombar` → `calc(12px + env(...))`；body 预留 84px → 96px | 仅版式 |
| dock 黑边粗细不一致 | 真机截图量得内部分隔线 12 物理 px、外缘 6 物理 px（DPR 3 下即 4px vs 2px）；根因是 `.bottombar>button{border:2px}`（优先级 0,1,1）压过 `.plus{border-left:0;border-right:0}`（0,1,0），中间按钮左右边框未去掉，与相邻按钮叠加 | 选择器升为 `.bottombar>button.plus`（0,2,1），所有可见边框恒 2px；实测修复后分隔线与外缘同为 6 物理 px | 仅 CSS 选择器 |

**复验结果**：`node --check` PASS；`node tests/test-algorithm.js` **63 PASS / 0 FAIL**；
无头 Chrome 真实 DOM **114 PASS / 0 FAIL**（v1.1.0 的 99 项全部保留 + 15 项新增）；
APK 内嵌页真跑冒烟 **15 PASS / 0 FAIL**；APK 官方工具链全 PASS；
`sha256sum -c SHA256SUMS.txt` 全部 OK。算法自检新增 4 项覆盖上述 CSS / JS 契约。

---

逐版本的界面与交互变更、构建记录见 [版本更新说明.md](版本更新说明.md)；本文只保留当前生效的口径与数据契约。
