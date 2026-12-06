#!/usr/bin/env bash
# 出包前校验三处版本号一致（#12）：不一致直接拒绝出包。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
A="$(grep -oP 'id="appVNum">\KV[0-9]+' "$ROOT/jwxt-webapp/index.html" | head -1)"
LINE="$(grep -oP 'v[0-9]+\.[0-9]+\.[0-9]+ · V[0-9]+' "$ROOT/jwxt-webapp/index.html" | head -1)"
B="${LINE##* }"
VTEXT="${LINE%% *}"
G="$(grep -oP 'versionName "\K[^"]+' "$ROOT/cicp-jwxt-android/app/build.gradle")"
if [ "$A" != "$B" ] || [ "$VTEXT" != "v$G" ]; then
  echo "版本号不一致：页内=$A 文案=$LINE gradle=$G —— 先跑 scripts/bump-version.sh" >&2
  exit 1
fi
echo "版本号一致：$A / v$G"