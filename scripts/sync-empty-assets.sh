#!/usr/bin/env bash
# 把 jwxt-empty/（空教室极简版网页源）同步到 apk-empty-source/assets。
# 空教室版是独立手写实现，不与主版共享代码：只有 index.html + ui/app.css + js/app.js。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/jwxt-empty"
T="$ROOT/apk-empty-source/assets"

need() { [ -e "$1" ] || { echo "缺少源文件：$1" >&2; exit 1; }; }
need "$SRC/index.html"
need "$SRC/ui/app.css"
need "$SRC/js/app.js"

rm -rf "$T"
mkdir -p "$T/js" "$T/ui"
cp "$SRC/index.html" "$T/index.html"
cp "$SRC/ui/app.css" "$T/ui/app.css"
cp "$SRC/js/app.js" "$T/js/app.js"

echo "已同步 → ${T#$ROOT/}（极简空教室版：$(du -sh "$T" | cut -f1)）"
