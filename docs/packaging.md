# 打包说明 · 资产管理中枢

本文件说明：**从一个干净的克隆出发，如何构建出浏览器版页面、APK 与 AppImage**，以及签名密钥、口令、版本号怎么管。
仓库只保存构建输入与脚本；页面产出落在 `src/`，APK 与 AppImage 落在仓库根的 `发行版/`，`*.apk` / `*.AppImage` / `发行版/` 均被 `.gitignore` 排除。

**仓库内没有任何 APK。** APK 由 `src/android/app/` 下的清单、资源与 Java 源码现场编译，`classes.dex` 与 `resources.arsc` 全部是本工程生成的，不复用外部二进制外壳。

**发行以 GitHub Release 为准**：构建完当版 APK 后立即上传到对应 tag 的 Release（资产名 `amhub-<版本>.apk`），
本地不存档——`发行版/` 只是构建输出目录，用完即清。要旧版本请回对应提交重建，或在 Release 页下载。

---

## 一、产物与前置条件

| 产物 | 文件名 | 位置 | 生成者 |
|---|---|---|---|
| 浏览器版页面 | `src/index.html` | 本地构建（可复现） | `src/build-page.py` |
| 安卓包 | `发行版/资产管理中枢-发行版1.0.17.apk` | 构建后上传 GitHub Release，本地不存档 | `src/android/build-apk.py` |
| Linux 包 | `发行版/资产管理中枢-发行版1.0.3.AppImage` | 本地构建产物 | `src/linux/build-linux.sh` |

| 依赖 | 用途 | 版本要求 | 探测方式 |
|---|---|---|---|
| Python 3 | 页面 / APK / Linux 构建 | ≥ 3.9 | `python3 -V` |
| JDK 17 | `javac` / `d8` / `keytool` / `apksigner` 运行时 | 17 | `$ANDROID_TOOLS/jdk*/bin/javac -version` |
| Android build-tools | `aapt2` / `d8` / `zipalign` / `apksigner` | 14（API 34） | `$ANDROID_TOOLS/android-14/` 存在 |
| Android platform | `android.jar`（compileSdk 34） | API 34 | `$ANDROID_TOOLS/android-34/android.jar` 存在 |
| PyInstaller | 只打 Linux 包 | ≥ 6.0 | `python3 -c "import PyInstaller; print(PyInstaller.__version__)"` |
| `mksquashfs` | AppImage 的 squashfs 段 | squashfs-tools 4.x | `command -v mksquashfs` |
| Node.js | 跑自检与 DOM 回归 | ≥ 18 | `node -v` |

工具链目录约定：`ANDROID_TOOLS` 指向含 `android-14/`、`android-34/` 与 `jdk-*/` 的目录；脚本按
`$ANDROID_TOOLS` → `~/android-tools` → `/opt/android-tools` → `/usr/local/android-tools` 依次探测，都没有就报错退出。

> `android.jar` 不在 build-tools 里，需单独取一份 platform 包，解压出 `android-34/android.jar` 放进工具链目录。它只在编译期使用，不进仓库。

## 二、构建输入清单（缺一不可）

| 输入 | 位置 | 说明 |
|---|---|---|
| 页面模板 | `src/index-template.html` | **页面源码本体**，含 `__LEDGER_DATA__` 占位符 |
| 页面构建 | `src/build-page.py` | 注入空态数据 + 静态契约断言，产出浏览器版 |
| Android 清单 | `src/android/app/AndroidManifest.xml` | 包名、权限、启动 Activity；版本号由脚本注入 |
| Android 资源 | `src/android/app/res/` | 应用名、主题、adaptive-icon 与各密度前景图 |
| WebView 壳 | `src/android/app/src/com/amhub/app/MainActivity.java` | 加载内嵌页、开 localStorage、文件选择回调、系统栏配色 |
| 原生桥 | `src/android/app/src/com/amhub/app/AmhubBridge.java` | `AmhubAndroid` 接口：坚果云 WebDAV 中继、备份导出、状态栏着色 |
| APK 构建 | `src/android/build-apk.py` | aapt2 → javac → d8 → 组装 → zipalign → 签名，逐步断言 |
| 图标前景 | `src/icon/pd-fg-{108,162,216,324,432}.png` | adaptive-icon 前景层，与 `app/res/mipmap-*/pd_fg.png` 同源 |
| AppImage runtime | `src/linux/runtime-x86-64` | type2 AppImage 静态 runtime |
| 启动器 | `src/linux/ledger-app.py` | 本地 HTTP 服务 + 坚果云 WebDAV 中继 |

## 三、签名密钥

**已使用本项目独立生成的 release 密钥签名**，不沿用 Android Debug 签名，也不沿用任何其它仓库的签名。

> **2026-12-25 安全轮换**：旧签名密钥曾随公开仓库泄露，已更换为全新密钥（新证书见下表）。旧证书（前缀 `7e7eba0d`）作废；**旧版用户须先导出数据备份、卸载旧版，再安装本版**（签名不同，无法覆盖安装）。

| 项 | 值 |
|---|---|
| 密钥库 | `密钥/amhub.jks`（PKCS12，RSA 3072，有效期 10000 天）；可用 `AMHUB_KS_DIR` / `AMHUB_KS` 指定仓库外的密钥位置 |
| 别名 | `amhub`（可用 `AMHUB_KS_ALIAS` 覆盖） |
| 证书 DN | `CN=Amhub Release, OU=AssetHub, O=Amhub, C=CN` |
| 证书 SHA-256 | `3b5f66bd519a7d1840965b5e04dfe883e5f18cfdb8db72f977e442e33b7fdbe7`（前缀 `3b5f66bd`） |
| 口令 | 本地 `密钥/keystore.pass` 或环境变量 `AMHUB_KS_PASS`，脚本里不写任何字面量 |

- **密钥不入库**：`密钥/`、`*.jks`、`*.keystore`、`keystore.pass` 均在 `.gitignore` 内。密钥与口令只保存在私有仓库 `Twilight-lwj/keys` 的 `asset-hub/` 目录和构建机本地 `密钥/`；克隆公开仓库后需从私有 keys 仓库取回密钥（或用 `AMHUB_KS_DIR` 指向密钥目录）再构建。
- **脚本不会自动生成密钥**：`build-apk.py` 找不到密钥会直接报错退出（不再有「缺钥自动新建自测密钥」的分支），避免误用非发布证书出包。
- 口令只用两种来源：环境变量 `AMHUB_KS_PASS` ＞ `密钥/keystore.pass`。
- 构建完成后脚本比对签名证书的 SHA-256 指纹，默认前缀 `3b5f66bd`，不符直接报错。不要放宽这个断言；临时用别的密钥自测时设 `AMHUB_CERT_SHA=<指纹前若干位>`。
- **证书一旦发布就不要更换**：换钥等于换血统，已装机用户只能卸载重装（本地数据请先导出备份）。升级前用 `apksigner verify --print-certs` 核对指纹前缀 `3b5f66bd`。

生成命令（仅**首次建钥或安全轮换**时执行；轮换后需同步更新私有 keys 仓库与本文件的指纹）：

```bash
cd 资产管理中枢
mkdir -p 密钥 && chmod 700 密钥
printf '%s' '把口令写这里' > 密钥/keystore.pass && chmod 600 密钥/keystore.pass
# 密钥目录也可放到仓库之外，用 AMHUB_KS_DIR 指向它

"$ANDROID_TOOLS/jdk-17.0.21+9/bin/keytool" -genkeypair \
  -keystore 密钥/amhub.jks -storetype PKCS12 \
  -alias amhub -keyalg RSA -keysize 3072 -validity 10000 \
  -dname "CN=Amhub Release, OU=AssetHub, O=Amhub, C=CN" \
  -storepass "$(cat 密钥/keystore.pass)" -keypass "$(cat 密钥/keystore.pass)"
```

## 四、构建步骤（顺序不可颠倒）

```bash
cd 资产管理中枢

# ① 页面：模板 + 空态数据 → 浏览器版（同时跑静态契约断言与凭据扫描）
python3 src/build-page.py
#    产出 src/index.html

# ② APK：全新构建（aapt2 + javac + d8）
ANDROID_TOOLS=/path/to/android-tools python3 src/android/build-apk.py
#    产出 发行版/资产管理中枢-发行版1.0.17.apk

# ③ Linux AppImage
PY=/path/to/python3 bash src/linux/build-linux.sh
#    产出 发行版/资产管理中枢-发行版1.0.3.AppImage
```

① 必须在 ②③ 之前：APK 与 AppImage 都以浏览器版为页面源；跳过①会直接报"缺少成品页"。

## 五、一条命令发版

```bash
export GITHUB_TOKEN=ghp_xxx                    # 只从环境变量读，别写进命令行
ANDROID_TOOLS=/path/to/android-tools AMHUB_KS_DIR=/path/to/密钥 python3 tools/release.py
```

`tools/release.py` 依次做：①页面 → ②APK → 建/复用 tag 为 `v<版本>` 的 Release（说明取 `CHANGELOG.md` 该版本小节）→ 上传资产 `amhub-<版本>.apk`（同名旧资产先删再传）→ 把本地 APK 移入回收站。

- `--dry-run` 只打印计划；`--keep` 传完保留本地包；`--allow-dirty` 跳过「工作区必须干净」检查；`--no-build` 复用 `发行版/` 里已构建的包。
- 发版前要求工作区干净、且本地 HEAD 与上游一致——否则先 `git push`（`github.com:443` 不通时走 SSH：`git push git@github.com:<owner>/<repo>.git main`）。
- 版本号只认 `src/android/build-apk.py` 的 `VERSION_NAME` / `VERSION_CODE`；资产名由 `PACKAGE` 末段推出，**不要手工改名**。

② 的七步：页面复制进 `assets/index.html` → `aapt2 compile` 编译资源 → `aapt2 link` 链接清单与资源并注入版本号 →
`javac -source 8 -target 8` 编译 WebView 壳 → `d8 --min-api 24` 生成 `classes.dex` → 组装 + `zipalign -p 4` → `apksigner sign`（v1 + v2）。
每一步产出的都是本产品自己的文件，APK 里没有任何来自其它应用的东西。

构建完自动校验：`aapt2 dump badging` 的包名 / 应用名 / versionName / versionCode / minSdk / targetSdk / 启动 Activity；
`apksigner verify` 的签名 DN；`zipalign -c` 对齐；ZIP 内 `assets/index.html` 与浏览器版逐字节相同。

## 六、构建后校验

```bash
cd 资产管理中枢
sha256sum 发行版/*.apk 发行版/*.AppImage src/index.html
"$ANDROID_TOOLS/android-14/apksigner" verify --print-certs 发行版/*.apk | head -8
"$ANDROID_TOOLS/android-14/zipalign" -c 4 发行版/*.apk && echo "对齐 OK"
APPIMAGE_EXTRACT_AND_RUN=1 ./发行版/*.AppImage --version
node tests/test-algorithm.js | tail -3
NODE_PATH=<含 jsdom 的 node_modules> node tests/test-dom.js | tail -3
NODE_PATH=<含 puppeteer-core 的 node_modules> node tests/test-amhub.cjs | tail -3
NODE_PATH=<含 puppeteer-core 的 node_modules> node tests/test-apk-page.cjs | tail -3
```

- `tests/test-amhub.cjs` 自带合成数据集（3 账户 / 8 笔流水，覆盖支出 / 收入 / 转账 / 还款 / 报销 + 折扣），零准备即可复跑；
  要跑真实数据时用 `AMHUB_FIXTURE=<脱敏备份.json>` 覆盖即可，脱敏备份不入库。
- 三载体一致性判据：浏览器版、APK 内 `assets/index.html`、AppImage 内嵌页 **sha256 相同**。
- **APK 逐字节可复现**：同一源码 + 同一密钥 + 同一工具链，两次构建得到同一个 sha256，可直接当发布指纹。
  注意 `classes.dex` 由 javac/d8 生成，换 JDK 或 build-tools 版本会改变结果。
- AppImage 整体哈希不稳定（PyInstaller 打包层非确定性）：只比内嵌页哈希与 `--version`。

## 七、版本号同步点

改版本时以下位置必须一起改，否则契约断言会立刻失败：

| 位置 | 字段 / 断言 |
|---|---|
| `src/android/build-apk.py` | `VERSION_NAME`、`VERSION_CODE` |
| `src/build-page.py` | `EMPTY['version']`、`data-version="…"` 与 `<title>…</title>` 断言 |
| `src/index-template.html` | `<title>`、`data-version`、`o.__ver` 三处 |
| `src/linux/build-linux.sh` | `VER` |
| `src/linux/ledger-app.py` | `VERSION` |
| `tests/test-algorithm.js` | 版本断言（动态取 `build-apk.py` 的 `VERSION_NAME`，无需手改） |
| `tests/test-amhub.cjs`、`tests/test-apk-page.cjs` | 版本期望、APK 文件名常量 |
| 文档 | `README.md` 当前版本表、`CHANGELOG.md` 新增版本条目 |

发版前跑一次版本一致性校验（`tools/check-version.py`），把上表这些位置一次性全查，任一位置与版本源不一致即退出码 1：

```bash
python3 tools/check-version.py
```

## 八、常见故障

| 现象 | 原因 | 处理 |
|---|---|---|
| `未找到 Android 工具链` | `ANDROID_TOOLS` 未设且三个默认位置都没有 `android-14/` | 指向含 `android-14/`、`android-34/`、`jdk-*/` 的目录 |
| `缺输入：…/android.jar` | 没放 platform 包 | 解压官方 platform 包，把 `android-34/android.jar` 放到位 |
| `缺少签名口令` | 环境变量与 `密钥/keystore.pass` 都没有 | 二选一提供；不要临时写进脚本 |
| `签名 DN 不符` | 用了别处生成的 keystore | 换回本产品密钥 |
| `javac: invalid target release: 8` | 用了 JDK 8 以下 | 用 JDK 17 |
| `d8` 报 `--lib` 找不到类 | `android.jar` 版本低于代码里用的 API | 换 API 34 的 platform jar |
| `缺少模板：…模板.html` | 模板文件缺失或被改名 | 文件名必须是 `src/index-template.html` |
| `成品页含邮箱形态串` | 页面里混进了邮箱样式文本 | 清理页面；这是凭据兜底扫描，不是误报就真有问题 |
| 装好后白屏 | 页面路径不对或 `setAllowFileAccess` 被关 | 确认 `loadUrl("file:///android_asset/index.html")` 且未关闭 file 访问 |
| 数据不保存 | `setDomStorageEnabled` 没开 | 页面全部数据在 localStorage，这行必需 |
| `ModuleNotFoundError: PyInstaller` | 解释器里没装 | `python3 -m pip install pyinstaller`，或 `PY=` 指定 |
| `缺少 AppImage runtime` | `runtime-x86-64` 缺失 | 从归档取回，二进制无法由源码生成 |
| `build/.work/XXXXXX` 残留 | 构建中断 | 在仓库根 `git clean -ndx build` 预览后清理 |
