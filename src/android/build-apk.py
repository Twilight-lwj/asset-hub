#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""资产管理中枢 · Android APK 全新构建。

流程：aapt2 compile/link 编译资源与清单 → javac 编译 WebView 壳 → d8 生成 dex
     → 组装 APK → zipalign 对齐 → apksigner 签名。

仓库内不含任何 APK：产物完全由本目录下的源码、资源与页面生成，
classes.dex / resources.arsc 均由本工程现场编译，不复用外部二进制外壳。

依赖（均在 $ANDROID_TOOLS 下）：
  android-14/{aapt2,d8,apksigner,zipalign}  build-tools
  android-34/android.jar                    compileSdk 34 平台
  jdk-*/                                    JDK 17

用法：
  ANDROID_TOOLS=/path/to/android-tools python3 src/android/build-apk.py
"""
import hashlib
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent            # 仓库根
APP = HERE / "app"

LABEL = "资产管理中枢"
PACKAGE = "com.amhub.app"
VERSION_NAME = "1.0.16"
VERSION_CODE = 17
MIN_SDK = 24
TARGET_SDK = 34

PAGE = pathlib.Path(os.environ.get("PAGE", str(ROOT / "src" / "index.html")))
DIST = pathlib.Path(os.environ.get("DIST", str(ROOT / "发行版")))
OUT = DIST / ("%s-发行版%s.apk" % (LABEL, VERSION_NAME))

KS_ALIAS = os.environ.get("AMHUB_KS_ALIAS", "amhub")
# 发布签名证书的 SHA-256 指纹前 8 位：长期复用同一把密钥，换钥会让已装用户无法覆盖安装
EXPECT_CERT_SHA = os.environ.get("AMHUB_CERT_SHA", "7e7eba0d").replace(":", "").lower()
# 仅用于「密钥缺失时新建一把自测用密钥」，与发布证书无关；发布构建必须沿用既有密钥
GEN_DNAME = os.environ.get("AMHUB_KS_DNAME", "CN=Amhub, OU=Amhub, O=Amhub, C=CN")


# ---------- 工具链探测 ----------
def _find_tools():
    env = os.environ.get("ANDROID_TOOLS", "").strip()
    cands = [pathlib.Path(env)] if env else []
    cands += [pathlib.Path.home() / "android-tools",
              pathlib.Path("/opt/android-tools"),
              pathlib.Path("/usr/local/android-tools")]
    for c in cands:
        if (c / "android-14").is_dir():
            return c
    raise SystemExit("未找到 Android 工具链：请设 ANDROID_TOOLS 指向含 android-14/ 的目录")


TOOLS = _find_tools()
BT = TOOLS / "android-14"
_JDKS = sorted(p for p in TOOLS.glob("jdk*") if (p / "bin").is_dir())
JDK = _JDKS[-1] if _JDKS else TOOLS / "jdk-17.0.21+9"
JAR = TOOLS / "android-34" / "android.jar"
AAPT2 = BT / "aapt2"
D8 = BT / "d8"
ZIPALIGN = BT / "zipalign"
APKSIGNER = BT / "apksigner"
JAVAC = JDK / "bin" / "javac"
KEYTOOL = JDK / "bin" / "keytool"


def _find_ks():
    env = os.environ.get("AMHUB_KS", "").strip()
    if env:
        return pathlib.Path(env)
    d = pathlib.Path(os.environ.get("AMHUB_KS_DIR", "").strip() or (ROOT / "密钥"))
    if d.is_dir():
        cands = sorted(d.glob("*.jks"))
        if cands:
            return cands[0]
    return d / (LABEL + "_Android签名密钥.jks")


KS = _find_ks()
KS_PASS = os.environ.get("AMHUB_KS_PASS", "").strip()
if not KS_PASS:
    pf = pathlib.Path(os.environ.get("AMHUB_KS_DIR", "").strip() or (ROOT / "密钥")) / "keystore.pass"
    if pf.is_file():
        KS_PASS = pf.read_text(encoding="utf-8").strip()


def run(cmd, cwd=None):
    env = dict(os.environ)
    env["PATH"] = str(JDK / "bin") + os.pathsep + env.get("PATH", "")
    env["LC_ALL"] = "C.UTF-8"
    env["JAVA_TOOL_OPTIONS"] = (
        "-Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8 "
        "-Xmx512m -XX:MaxMetaspaceSize=256m")
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True,
                       env=env, cwd=str(cwd) if cwd else None)
    if r.returncode != 0:
        print((r.stdout or "")[-3000:])
        print((r.stderr or "")[-3000:])
        raise SystemExit("命令失败：%s" % cmd[0])
    return (r.stdout or "") + (r.stderr or "")


def sha(b):
    return hashlib.sha256(b).hexdigest()


NEW_KEY = False


def ensure_key():
    """密钥不存在时新建一把长期密钥；已存在则原样复用（证书字节不变）。"""
    global NEW_KEY
    if KS.exists():
        print("[密钥] 已存在，复用（长期签名身份，证书字节不变）:", KS)
        return
    if not KS_PASS:
        raise SystemExit("缺少签名口令：请设 AMHUB_KS_PASS，或写入 密钥/keystore.pass")
    KS.parent.mkdir(parents=True, exist_ok=True)
    run([KEYTOOL, "-genkeypair", "-keystore", KS, "-storetype", "PKCS12",
         "-alias", KS_ALIAS, "-keyalg", "RSA", "-keysize", "3072", "-validity", "10000",
         "-dname", GEN_DNAME,
         "-storepass", KS_PASS, "-keypass", KS_PASS])
    NEW_KEY = True
    print("[密钥] 新建长期密钥:", KS)


def main():
    for p in (PAGE, JAR):
        assert pathlib.Path(p).exists(), "缺输入：%s" % p
    ensure_key()
    if not KS_PASS:
        raise SystemExit("缺少签名口令：请设 AMHUB_KS_PASS，或写入 密钥/keystore.pass")
    DIST.mkdir(parents=True, exist_ok=True)

    tmp = pathlib.Path(tempfile.mkdtemp(prefix="amhub_full_"))
    assets = tmp / "assets"
    assets.mkdir()
    page = PAGE.read_bytes()
    (assets / "index.html").write_bytes(page)
    print("[1/7] 页面入 assets：%s（%d B）" % (PAGE.name, len(page)))

    res_zip = tmp / "res.zip"
    run([AAPT2, "compile", "--dir", APP / "res", "-o", res_zip])
    print("[2/7] aapt2 compile 资源完成")

    unsigned = tmp / "unsigned.apk"
    run([AAPT2, "link", "-o", unsigned,
         "-I", JAR,
         "--manifest", APP / "AndroidManifest.xml",
         "-A", assets,
         "--min-sdk-version", MIN_SDK,
         "--target-sdk-version", TARGET_SDK,
         "--version-code", VERSION_CODE,
         "--version-name", VERSION_NAME,
         "--auto-add-overlay",
         res_zip])
    print("[3/7] aapt2 link 清单与资源完成")

    srcdir = APP / "src"
    java_files = sorted(srcdir.rglob("*.java"))
    assert java_files, "app/src 下没有 Java 源码"
    classes = tmp / "classes"
    classes.mkdir()
    run([JAVAC, "-encoding", "UTF-8", "-source", "8", "-target", "8",
         "-bootclasspath", JAR, "-classpath", JAR,
         "-nowarn", "-d", classes] + java_files)
    print("[4/7] javac 编译 %d 个源文件完成" % len(java_files))

    dexdir = tmp / "dex"
    dexdir.mkdir()
    class_files = sorted(str(p) for p in classes.rglob("*.class"))
    run([D8, "--lib", JAR, "--min-api", str(MIN_SDK),
         "--release", "--output", dexdir] + class_files)
    dex = dexdir / "classes.dex"
    assert dex.exists(), "d8 未产出 classes.dex"
    print("[5/7] d8 生成 classes.dex（%d B）" % dex.stat().st_size)

    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        z.write(dex, "classes.dex")
    print("[6/7] classes.dex 已组装进 APK")

    aligned = tmp / "aligned.apk"
    run([ZIPALIGN, "-f", "-p", "4", unsigned, aligned])
    run([APKSIGNER, "sign",
         "--ks", KS, "--ks-key-alias", KS_ALIAS,
         "--ks-pass", "pass:" + KS_PASS, "--key-pass", "pass:" + KS_PASS,
         "--v1-signing-enabled", "true", "--v2-signing-enabled", "true",
         "--v4-signing-enabled", "false",
         "--out", OUT, aligned])
    print("[7/7] zipalign + 签名完成")

    # ---------- 校验 ----------
    badging = run([AAPT2, "dump", "badging", OUT])
    checks = [
        ("package: name='%s'" % PACKAGE, "包名"),
        ("versionName='%s'" % VERSION_NAME, "versionName"),
        ("versionCode='%d'" % VERSION_CODE, "versionCode"),
        ("sdkVersion:'%d'" % MIN_SDK, "minSdk"),
        ("targetSdkVersion:'%d'" % TARGET_SDK, "targetSdk"),
        (".MainActivity", "启动 Activity"),
    ]
    for key, name in checks:
        assert key in badging, "%s 不正确（找不到 %s）" % (name, key)
    assert LABEL in badging, "应用名未写入"

    certs = run([APKSIGNER, "verify", "--print-certs", OUT])
    fp = next((l.split(": ", 1)[1] for l in certs.splitlines()
               if "Signer #1 certificate SHA-256 digest:" in l), "")
    if NEW_KEY:
        print("[签名] 本次使用新建的自测密钥，与发布证书不同，跳过指纹比对")
    elif EXPECT_CERT_SHA:
        assert fp.lower().startswith(EXPECT_CERT_SHA), \
            "签名证书指纹不符（换钥会让老用户无法覆盖安装）：%s" % fp

    run([ZIPALIGN, "-c", "4", OUT])
    with zipfile.ZipFile(OUT) as z:
        names = z.namelist()
        assert z.read("assets/index.html") == page, "内嵌页面与源码不一致"
        for must in ("classes.dex", "resources.arsc", "AndroidManifest.xml"):
            assert must in names, "缺 %s" % must
        assert any(n.startswith("res/") and "ic_launcher" in n for n in names), "缺图标资源"

    print("\n产物：%s" % OUT)
    print("大小：%.2f MB ｜ SHA256 %s" % (OUT.stat().st_size / 1048576,
                                      hashlib.sha256(OUT.read_bytes()).hexdigest()[:16]))
    print("包名 %s ｜ versionName %s / versionCode %d ｜ minSdk %d / targetSdk %d"
          % (PACKAGE, VERSION_NAME, VERSION_CODE, MIN_SDK, TARGET_SDK))
    print("签名证书 SHA-256 %s…" % fp[:8])
    print("页面哈希 %s（与浏览器版源码逐字节一致）" % sha(page)[:16])
    shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
