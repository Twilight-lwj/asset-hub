# 资产管理中枢

单文件网页记账与资产管理看板：账户与流水记账、资产与信贷分类、月度统计、明暗主题、坚果云备份与导入导出。核心功能完全离线，浏览器打开即用，数据只存在本机。

## 当前版本

| 项 | 值 |
|---|---|
| 版本 | **v1.1.8** |
| 发布形态 | 空数据版，出厂无内置流水与资产，首次打开为全 0 空态 |
| 仓库形态 | 源码仓库：构建输入、构建脚本与文档 |
| 许可证 | 木兰宽松许可证，第 2 版，见仓库根 `LICENSE` |

逐版变更见 [CHANGELOG.md](CHANGELOG.md)。

## 交付形态

| 平台 | 载体 | 说明 |
|---|---|---|
| 网页版 | 构建得到 `src/index.html` | 本地构建产物。单文件离线运行，浏览器打开即用 |
| Android | 构建得到 `发行版/资产管理中枢-发行版1.1.8.apk` | **从 GitHub Release 下载**（构建后即上传，本地不存档）。包名 `com.amhub.app`，由本仓库源码全新构建，含坚果云 WebDAV 原生桥 |
| Linux | 构建得到 `发行版/资产管理中枢-发行版1.0.3.AppImage` | 本地构建产物。type2 AppImage，`--version` 输出 `amhub 1.0.3`（Linux 壳当前版本停在 1.0.3，未随页面升到 1.0.5） |

页面源码本体是 `src/index-template.html`，含 `__LEDGER_DATA__` 占位符；网页版由 `src/build-page.py` 注入空态数据生成。

## 快速开始

- **网页版**：按 [docs/packaging.md](docs/packaging.md) 第一步生成网页版，用浏览器打开；数据保存在本机 `localStorage`
- **Android**：构建 APK 后安装，首次为空态
- **Linux**：构建出 AppImage 后 `chmod +x` 再运行

## 数据契约

- `localStorage` 键：`amhub_v100_db` / `amhub_v100_theme` / `amhub_v100_config` / `amhub_v100_nutstore` / `amhub_v100_autobackup` / `amhub_v100_added` / `amhub_v100_orientation`
- 坚果云目录：`资产管理中枢`；主文件 `backup.json`
- 备份文件名：`资产管理中枢_备份_YYYYMMDD_HHMMSS.json`
- 导出标记：`__app='资产管理中枢'`，`__ver='v1.1.8'`
- 包名 `com.amhub.app`，Android 侧为独立应用

## 仓库结构

```
.
├── README.md                    # 本文件，含当前版本
├── CHANGELOG.md                 # 变更记录
├── LICENSE                      # 木兰宽松许可证 v2
├── SECURITY.md                  # 漏洞与凭据泄漏的私下上报渠道
├── CONTRIBUTING.md              # 分支、提交与 PR 约定
├── .env.example                 # 构建环境变量样例
├── .gitignore                   # 排除产物、缓存
├── docs/
│   ├── file-naming.md           # 文件命名规范
│   ├── privacy-security.md      # 源码隐私与安全规范
│   ├── upload-checklist.md      # 上传清单与推送前自检
│   ├── features.md              # 功能说明
│   ├── packaging.md             # 从源码构建 网页版 / APK / AppImage
│   └── strategy.md              # 统计口径与断言映射
├── src/
│   ├── index-template.html      # 页面源码本体（含数据占位符）
│   ├── build-page.py            # 模板 + 空态数据 → src/index.html
│   ├── android/                 # Android WebView 壳与 APK 构建脚本
│   ├── linux/                   # Linux 启动器与 AppImage 构建
│   └── icon/                    # 应用图标源与生成脚本
├── tests/                       # 口径断言与行为回归（node 直接可跑）
└── tools/
    ├── check-version.py         # 版本号一致性校验（发版前跑一次）
    └── release.py               # 构建 → 发 GitHub Release → 清本地包（一条命令）
```

## 构建与测试

```bash
# 1) 网页版
python3 src/build-page.py
# 2) Android APK（需 ANDROID_TOOLS 指向构建工具链）
ANDROID_TOOLS=/path/to/android-tools python3 src/android/build-apk.py
# 3) Linux AppImage
bash src/linux/build-linux.sh
# 回归测试（node >= 18）
node tests/test-algorithm.js
# 版本号一致性校验（发版前跑，任一处不一致即退出码 1）
python3 tools/check-version.py
# 一条命令发版：页面 → APK → 传 GitHub Release → 清本地包（GITHUB_TOKEN 从环境变量读）
GITHUB_TOKEN=ghp_xxx ANDROID_TOOLS=/path/to/android-tools python3 tools/release.py
```

环境变量样例见 [.env.example](.env.example)；签名密钥管理见 [docs/packaging.md](docs/packaging.md) 第三节。

## 文档索引

- [docs/features.md](docs/features.md) — 功能说明与交互细节
- [docs/packaging.md](docs/packaging.md) — 构建输入清单、签名密钥、构建步骤与校验
- [docs/strategy.md](docs/strategy.md) — 统计口径、持久化与备份契约、示例演算
- [docs/file-naming.md](docs/file-naming.md) — 仓库文件命名规范
- [docs/privacy-security.md](docs/privacy-security.md) — 源码隐私与安全规范
- [docs/upload-checklist.md](docs/upload-checklist.md) — 上传清单与推送前自检

## 隐私与安全

页面无任何遥测与第三方请求；坚果云备份为可选功能，凭据只存本机 `localStorage`。漏洞请按 [SECURITY.md](SECURITY.md) 私下上报。

## 贡献与许可

欢迎 Issue 与 PR，约定见 [CONTRIBUTING.md](CONTRIBUTING.md)。本项目以木兰宽松许可证第 2 版发布，见 [LICENSE](LICENSE)。

## 免责声明

本项目按「现状」提供，不附带任何明示或默示的担保。使用本应用产生的数据请自行妥善备份；作者不对数据丢失承担赔偿责任。
