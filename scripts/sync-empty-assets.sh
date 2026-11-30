#!/usr/bin/env bash
# 把 jwxt-empty/（空教室独立版网页源）同步到 apk-empty-source/assets。
# 空教室版刻意不带 schedule-assets：它锁定纯色皮肤，不需要任何背景图。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/jwxt-empty"
T="$ROOT/apk-empty-source/assets"

need() { [ -e "$1" ] || { echo "缺少源文件：$1" >&2; exit 1; }; }
need "$SRC/index.html"
need "$SRC/jwxt-mobile.html"
need "$SRC/js"
need "$SRC/ui"

mkdir -p "$T/js" "$T/ui"

cp "$SRC/index.html" "$T/index.html"
cp "$SRC/jwxt-mobile.html" "$T/jwxt-mobile.html"

rm -f "$T"/js/*.js
cp "$SRC"/js/*.js "$T/js/"

rm -f "$T"/ui/*.js "$T"/ui/*.css
cp "$SRC"/ui/*.js "$SRC"/ui/*.css "$T/ui/"

# 空教室版不带图：清掉可能残留的旧素材目录
rm -rf "$T/schedule-assets"

echo "已同步 → ${T#$ROOT/}（空教室版，无图片素材）"
