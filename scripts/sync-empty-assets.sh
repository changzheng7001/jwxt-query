#!/usr/bin/env bash
# 把 jwxt-empty/（空教室独立版网页源）同步到 apk-empty-source/assets。
# 空教室版只带 assets/ 里的入场字标，不带 schedule-assets（它锁定纯色皮肤，不需要背景图）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/jwxt-empty"
T="$ROOT/apk-empty-source/assets"

need() { [ -e "$1" ] || { echo "缺少源文件：$1" >&2; exit 1; }; }
need "$SRC/index.html"
need "$SRC/jwxt-mobile.html"
need "$SRC/js"
need "$SRC/ui"

mkdir -p "$T/js" "$T/ui" "$T/assets"

cp "$SRC/index.html" "$T/index.html"
cp "$SRC/jwxt-mobile.html" "$T/jwxt-mobile.html"

rm -f "$T"/js/*.js
cp "$SRC"/js/*.js "$T/js/"

rm -f "$T"/ui/*.js "$T"/ui/*.css
cp "$SRC"/ui/*.js "$SRC"/ui/*.css "$T/ui/"

# 只带入场动画那两张字标，主版的 schedule-assets（背景图）不进空教室包
rm -f "$T"/assets/*
if [ -d "$SRC/assets" ]; then cp "$SRC"/assets/* "$T/assets/"; fi
rm -rf "$T/schedule-assets"

echo "已同步 → ${T#$ROOT/}（空教室版，无图片素材）"
