#!/usr/bin/env bash
# 发布到 GitHub Releases，并生成 App 内更新用的 update.json（V362 起）。
# V363 起顺带把 invites.json（内测名单，只含哈希）挂到同一个 Release。
# 用法：bash scripts/publish-release.sh <apk 路径> [Release 标题]
# 前置：gh 已登录（本机 gh CLI）；仓库 changzheng7001/jwxt-query 必须公开——
#       App 走 https://github.com/.../releases/latest/download/update.json 匿名拉清单，私有仓取不到。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="changzheng7001/jwxt-query"
APK="${1:-}"
TITLE="${2:-}"
if [ -z "$APK" ] || [ ! -f "$APK" ]; then
  echo "用法: bash scripts/publish-release.sh <apk 路径> [Release 标题]" >&2
  exit 1
fi

bash "$ROOT/scripts/check-version.sh" >/dev/null

VER="$(grep -oP 'versionName "\K[^"]+' "$ROOT/cicp-jwxt-android/app/build.gradle")"
VSEQ="$(grep -oP 'appVNum">\KV[0-9]+' "$ROOT/jwxt-webapp/index.html" | head -1)"
VNUM="${VSEQ#V}"
TAG="v$VER-v$VNUM"
APK_NAME="cicp-jwxt-v$VER-$VSEQ.apk"
[ -z "$TITLE" ] && TITLE="$VSEQ v$VER"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp "$APK" "$WORK/$APK_NAME"

# 生成 Release 正文（CHANGELOG 里的本版 markdown）与 update.json（纯文本说明 + 大小/sha256）
python3 - "$ROOT/CHANGELOG.md" "$VER" "$VSEQ" "$REPO" "$WORK" <<'PY'
import hashlib, io, json, os, re, sys, time

changelog, ver, vseq, repo, work = sys.argv[1:6]
text = io.open(changelog, encoding='utf-8').read()
m = re.search(r'^## v' + re.escape(ver) + r'[^\n]*\n(.*?)(?=\n## |\Z)', text, re.M | re.S)
body_md = m.group(1).strip() if m else ''
if not body_md:
    raise SystemExit('CHANGELOG.md 里找不到 v%s 的条目，先补 CHANGELOG 再发版' % ver)
io.open(os.path.join(work, 'notes.md'), 'w', encoding='utf-8').write(body_md + '\n')

# App 内是纯文本展示，去掉 markdown 记号
plain = body_md
plain = re.sub(r'^#{2,4}\s*', '', plain, flags=re.M)
plain = re.sub(r'^\s*[-*]\s+', '· ', plain, flags=re.M)
plain = plain.replace('**', '').replace('`', '')
plain = re.sub(r'\n{3,}', '\n\n', plain).strip()
if len(plain) > 1400:
    plain = plain[:1390].rstrip() + '…'

apk_name = 'cicp-jwxt-v%s-%s.apk' % (ver, vseq)
apk_path = os.path.join(work, apk_name)
size = os.path.getsize(apk_path)
h = hashlib.sha256()
with open(apk_path, 'rb') as f:
    for chunk in iter(lambda: f.read(1 << 20), b''):
        h.update(chunk)
vnum = vseq[1:]
manifest = {
    'versionName': ver,
    'versionSeq': int(vnum),
    'vText': vseq,
    'tag': 'v%s-v%s' % (ver, vnum),
    'apkName': apk_name,
    'size': size,
    'sha256': h.hexdigest(),
    'publishedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    'releaseUrl': 'https://github.com/%s/releases/tag/v%s-v%s' % (repo, ver, vnum),
    'notes': plain,
}
io.open(os.path.join(work, 'update.json'), 'w', encoding='utf-8').write(
    json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print('update.json: %s (%d 字节, sha256 %s…)' % (apk_name, size, manifest['sha256'][:16]))
PY

# 建 Release，或已存在就改标题/正文；两个附件用 --clobber 覆盖
if gh release view "$TAG" -R "$REPO" >/dev/null 2>&1; then
  gh release edit "$TAG" -R "$REPO" --title "$TITLE" --notes-file "$WORK/notes.md"
else
  gh release create "$TAG" -R "$REPO" --title "$TITLE" --notes-file "$WORK/notes.md"
fi
# V363：内测名单与安装包同 Release，App 走 releases/latest/download/invites.json 取
INVITES_ARGS=()
if [ -f "$ROOT/invites.json" ]; then
  INVITES_ARGS=("$ROOT/invites.json")
fi
gh release upload "$TAG" -R "$REPO" "$WORK/$APK_NAME" "$WORK/update.json" "${INVITES_ARGS[@]}" --clobber

echo "已发布：https://github.com/$REPO/releases/tag/$TAG"
echo "更新清单：https://github.com/$REPO/releases/latest/download/update.json"
echo "内测名单：https://github.com/$REPO/releases/latest/download/invites.json"