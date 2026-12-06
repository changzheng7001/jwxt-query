#!/usr/bin/env bash
# 一条命令改齐三处版本号（#12）：index.html 页内标识 + index.html 版本文案 + build.gradle versionName
# 用法：bash scripts/bump-version.sh V304 0.10.22
# versionCode 有意固定 1000（同版本覆盖安装策略），本脚本不碰它。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VSEQ="${1:?用法: bump-version.sh V304 0.10.22}"
VER="${2:?用法: bump-version.sh V304 0.10.22}"
[[ "$VSEQ" =~ ^V[0-9]+$ ]] || { echo "页内标识须形如 V304"; exit 1; }
[[ "$VER" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "versionName 须形如 0.10.22"; exit 1; }

python3 - "$ROOT" "$VSEQ" "$VER" <<'PY'
import io, re, sys
root, vseq, ver = sys.argv[1], sys.argv[2], sys.argv[3]
p = root + '/jwxt-webapp/index.html'
s = io.open(p, encoding='utf-8').read()
s, n1 = re.subn(r'(id="appVNum">)V\d+', r'\g<1>' + vseq, s)
s, n2 = re.subn(r'v\d+\.\d+\.\d+ · V\d+', 'v' + ver + ' · ' + vseq, s)
assert n1 == 1 and n2 == 1, f'index.html 匹配数异常: appVNum={n1} 文案={n2}'
io.open(p, 'w', encoding='utf-8').write(s)
p = root + '/cicp-jwxt-android/app/build.gradle'
s = io.open(p, encoding='utf-8').read()
s, n3 = re.subn(r'versionName "[^"]+"', 'versionName "' + ver + '"', s)
assert n3 == 1, f'build.gradle versionName 匹配数异常: {n3}'
io.open(p, 'w', encoding='utf-8').write(s)
print(f'已改齐：页内 {vseq} / 文案 v{ver} · {vseq} / gradle {ver}')
PY
bash "$ROOT/scripts/check-version.sh"