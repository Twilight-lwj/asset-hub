#!/usr/bin/env python3
"""一条命令发一版：构建 APK → 传 GitHub Release → 清掉本地包。

    GITHUB_TOKEN=ghp_xxx python3 tools/release.py
    python3 tools/release.py --dry-run     # 只打印计划，不构建、不上传、不删
    python3 tools/release.py --keep        # 传完保留本地 APK（默认清掉）
    python3 tools/release.py --allow-dirty # 工作区不干净也发（默认拒绝）

口径（与仓库既有约定一致，不另立真相源）：
  · 版本号 = src/android/build-apk.py 的 VERSION_NAME / VERSION_CODE
  · tag     = v<版本>
  · 资产名  = <包名末段>-<版本>.apk（com.pnlboard.pnlhub → pnlhub-1.1.8.apk）
  · 发布说明 = CHANGELOG.md 里该版本的小节 + 安装说明 + SHA-256
  · 传完把 发行版/ 里的 APK 移入系统回收站，本地不存档（--keep 可保留）

只依赖 Python 标准库。token 只从环境变量读，不接受命令行参数——避免落进 shell 历史。
"""

import argparse
import hashlib
import io
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
BUILD_PY = ROOT / "src" / "android" / "build-apk.py"
CHANGELOG = ROOT / "CHANGELOG.md"
API = "https://api.github.com"

# 资产名前缀：包名末段并不总等于产品前缀（com.amhub.app 末段是 app），仓库名也不总对得上，
# 所以显式列一张表；未列出的仓库退回包名末段。
ASSET_PREFIX = {"pnl-hub": "pnlhub", "asset-hub": "amhub"}
UPLOAD = "https://uploads.github.com"


class Fail(Exception):
    pass


def run(cmd, **kw):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, **kw)


def read_build_facts():
    src = BUILD_PY.read_text(encoding="utf-8")

    def grab(name):
        m = re.search(rf'{name}\s*=\s*"([^"]+)"', src)
        if not m:
            raise Fail(f"无法从 src/android/build-apk.py 解析 {name}")
        return m.group(1)

    def num(name):
        m = re.search(rf"{name}\s*=\s*(\d+)", src)
        if not m:
            raise Fail(f"无法从 src/android/build-apk.py 解析 {name}")
        return int(m.group(1))

    return {
        "label": grab("LABEL"),
        "package": grab("PACKAGE"),
        "version": grab("VERSION_NAME"),
        "code": num("VERSION_CODE"),
    }


def repo_slug():
    r = run(["git", "remote", "get-url", "origin"])
    if r.returncode != 0:
        raise Fail("读不到 origin 远端：" + r.stderr.strip())
    url = r.stdout.strip()
    m = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?$", url)
    if not m:
        raise Fail(f"无法从 origin 解析 owner/repo：{url}")
    return f"{m.group(1)}/{m.group(2)}"


def upstream_state():
    """返回 (上游引用名, 本地 HEAD, 上游 sha)，无上游时返回 (None, head, None)。

    先尽力 fetch 一次：本地 origin/* 引用长时间不更新会把「已经推过的提交」误判成未推送。
    断网 / 远端不通时忽略失败，退回用本地引用判断。
    """
    try:
        subprocess.run(["git", "fetch", "--quiet"], cwd=ROOT, capture_output=True, timeout=25)
    except Exception:
        pass
    head = run(["git", "rev-parse", "HEAD"]).stdout.strip()
    up = run(["git", "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
    if up.returncode != 0:
        return None, head, None
    ref = up.stdout.strip()
    sha = run(["git", "rev-parse", ref])
    return ref, head, sha.stdout.strip() if sha.returncode == 0 else None


def release_notes(version):
    if not CHANGELOG.exists():
        return ""
    text = CHANGELOG.read_text(encoding="utf-8")
    m = re.search(rf"## {re.escape(version)} - [^\n]*\n([\s\S]*?)(?=\n## |\Z)", text)
    return m.group(1).strip() if m else ""


def api(path, token, data=None, method=None, headers=None, upload=False):
    hdrs = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "amhub-release",
    }
    hdrs.update(headers or {})
    base = UPLOAD if upload else API
    req = urllib.request.Request(
        base + path,
        data=data,
        headers=hdrs,
        method=method or ("POST" if data is not None else "GET"),
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            body = r.read()
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:400]
        raise Fail(f"GitHub API {e.code} {path}：{detail}") from None


def trash(path):
    """移入系统回收站；都不可用时返回 False（调用方退化为保留）。"""
    for cmd in (["gio", "trash", str(path)], ["trash-put", str(path)]):
        if shutil.which(cmd[0]) and run(cmd).returncode == 0:
            return True
    return False


def main():
    ap = argparse.ArgumentParser(description="构建 → 发 GitHub Release → 清本地包")
    ap.add_argument("--dry-run", action="store_true", help="只打印计划")
    ap.add_argument("--keep", action="store_true", help="传完保留本地 APK")
    ap.add_argument("--allow-dirty", action="store_true", help="工作区不干净也发")
    ap.add_argument("--no-build", action="store_true", help="复用 发行版/ 里已构建的包")
    args = ap.parse_args()
    sys.stdout.reconfigure(line_buffering=True)   # 构建脚本直写 stdout，别让本脚本的输出被缓冲到后面

    facts = read_build_facts()
    ver, code, label = facts["version"], facts["code"], facts["label"]
    tag = "v" + ver
    apk = ROOT / "发行版" / f"{label}-发行版{ver}.apk"
    slug = repo_slug()
    prefix = ASSET_PREFIX.get(slug.split("/")[-1]) or facts["package"].split(".")[-1]
    asset_name = f"{prefix}-{ver}.apk"
    ref, head, up_sha = upstream_state()

    print(f"仓库    {slug}")
    print(f"版本    {ver}（versionCode {code}）→ tag {tag}")
    print(f"产物    {apk.relative_to(ROOT)}  → 资产 {asset_name}")

    reasons = []
    if run(["git", "status", "--porcelain"]).stdout.strip() and not args.allow_dirty:
        reasons.append("工作区有未提交改动（先提交，或加 --allow-dirty）")
    if up_sha and up_sha != head:
        reasons.append(f"本地 HEAD 与 {ref} 不一致（先 git push，再发版）")
    if not up_sha:
        reasons.append("分支没有上游引用（先 git push -u）")
    if reasons:
        for r in reasons:
            print("✗ " + r)
        return 1

    if args.dry_run:
        print("\n[dry-run] 将执行：构建 → 建/复用 Release → 上传资产" + ("（保留本地）" if args.keep else " → 清本地"))
        return 0

    if not args.no_build:
        page_py = ROOT / "src" / "build-page.py"
        if page_py.exists():
            print("\n[页面] 模板 + 空态数据 → 浏览器版")
            r = subprocess.run([sys.executable, str(page_py)], cwd=ROOT)
            if r.returncode != 0:
                raise Fail("页面构建失败（契约断言未过），未发版")
        print("\n[构建]")
        r = subprocess.run([sys.executable, str(BUILD_PY)], cwd=ROOT)
        if r.returncode != 0:
            raise Fail("构建失败，未发版")
    if not apk.exists():
        raise Fail(f"找不到构建产物：{apk}")

    raw = apk.read_bytes()
    sha = hashlib.sha256(raw).hexdigest()
    notes = release_notes(ver) or f"{label} {tag}"
    body = (
        notes
        + "\n\n---\n\n**安装**：`adb install -r` 或直接点开 APK。**v1.0.17 起因旧签名密钥泄露已轮换签名**：旧版无法覆盖安装，请先在旧版导出备份，卸载旧版后再安装本版，最后导入备份（此后各版沿用新证书，可正常覆盖安装）。\n\n"
        + f"**校验**：SHA-256 `{sha}`\n"
    )

    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        raise Fail("缺少 GITHUB_TOKEN：export GITHUB_TOKEN=ghp_xxx 后再跑（不接受命令行参数）")

    print(f"\n[发布] {tag}")
    try:
        rel = api(f"/repos/{slug}/releases/tags/{tag}", token)
        print(f"  复用已有 Release #{rel['id']}")
        api(f"/repos/{slug}/releases/{rel['id']}", token,
            data=json.dumps({"body": body, "name": rel.get("name") or f"{tag} · {label}"}).encode(),
            method="PATCH")
    except Fail as e:
        if "404" not in str(e):
            raise
        rel = api(f"/repos/{slug}/releases", token, data=json.dumps({
            "tag_name": tag,
            "name": f"{tag} · {label}",
            "body": body,
            "draft": False,
            "prerelease": False,
            "target_commitish": head,
        }).encode())
        print(f"  新建 Release #{rel['id']}")

    for a in api(f"/repos/{slug}/releases/{rel['id']}/assets", token):
        if a["name"] == asset_name:
            api(f"/repos/{slug}/releases/assets/{a['id']}", token, method="DELETE")
            print(f"  替换同名旧资产 {a['name']}")

    out = api(f"/repos/{slug}/releases/{rel['id']}/assets?name={asset_name}", token,
              data=raw, method="POST",
              headers={"Content-Type": "application/vnd.android.package-archive"}, upload=True)
    print(f"  已上传 {out['name']}（{out['size'] / 1048576:.2f} MB）")

    if args.keep:
        print(f"\n[本地] 保留 {apk.name}")
    elif trash(apk):
        print(f"\n[清理] {apk.name} 已移入回收站，本地不存档")
    else:
        print(f"\n[清理] 没有可用的回收站命令，保留 {apk.name}（手动删）")

    print(f"\n完成：{rel['html_url']}")
    print(f"  versionName {ver} / versionCode {code} ｜ SHA-256 {sha[:16]}…")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Fail as e:
        print("✗ " + str(e))
        sys.exit(1)
