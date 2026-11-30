#!/usr/bin/env bash
# 生成「空教室独立版」的网页源。
#
# 结构是「共享内核 + 差异层」：
#   - 内核（index.html / js/01-06 / ui/app.css / ui/experience.js / assets）全部由本脚本
#     从 jwxt-webapp 复制，主版怎么改，空教室版下次跑一遍就全量继承；
#   - 差异只有两处，放在 jwxt-empty/emptydiff/ 下，不参与复制：
#       ui/empty.css   只影响空教室版的样式
#       js/07-empty.js 只影响空教室版的裁剪逻辑与启动落点
#   - 主版新增的功能如果不想带进空教室版，在 07-empty.js 的隐藏清单里加一条即可，
#     不需要改主版任何代码。这就是「可选择性吸收」的实现方式。
#
# 用法：bash scripts/build-empty-web.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MAIN="$ROOT/jwxt-webapp"
DIFF="$ROOT/jwxt-empty/emptydiff"
OUT="$ROOT/jwxt-empty"

need() { [ -e "$1" ] || { echo "缺少源文件：$1" >&2; exit 1; }; }
need "$MAIN/index.html"
need "$DIFF/js/07-empty.js"
need "$DIFF/ui/empty.css"

rm -rf "$OUT/js" "$OUT/ui" "$OUT/assets" "$OUT/index.html" "$OUT/jwxt-mobile.html"
mkdir -p "$OUT/js" "$OUT/ui" "$OUT/assets"

cp "$MAIN/index.html" "$OUT/index.html"
cp "$MAIN/jwxt-mobile.html" "$OUT/jwxt-mobile.html"
cp "$MAIN"/js/*.js "$OUT/js/"
cp "$MAIN"/ui/*.js "$MAIN"/ui/*.css "$OUT/ui/"
[ -d "$MAIN/assets" ] && cp -r "$MAIN/assets/." "$OUT/assets/"

cp "$DIFF/js/07-empty.js" "$OUT/js/07-empty.js"
cp "$DIFF/ui/empty.css" "$OUT/ui/empty.css"

python3 - "$OUT/index.html" <<'PY'
import sys, io
p = sys.argv[1]
s = io.open(p, encoding='utf-8').read()

s = s.replace('<title>教务查询 · 中央司法警官学院</title>',
              '<title>空教室查询 · 中央司法警官学院</title>', 1)

# 皮肤锁定纯色：在 <head> 第一段脚本里就定下来，避免先闪一下唐韵背景
hook = '<script>document.documentElement.setAttribute("data-skin","plain");</script>\n'
if 'data-skin","plain"' not in s:
    s = s.replace('<meta name="viewport"', hook + '<meta name="viewport"', 1)

# 差异样式 + 差异脚本
s = s.replace('</head>', '<link rel="stylesheet" href="ui/empty.css">\n</head>', 1)
s = s.replace('<script src="js/06-ui.js"></script>',
              '<script src="js/06-ui.js"></script>\n<script src="js/07-empty.js"></script>', 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('注入完成：', p)
PY

# 空教室版不加载任何背景图素材；主版的 schedule-assets 不进这个包
rm -rf "$OUT/schedule-assets"

echo "已生成空教室网页源 → ${OUT#$ROOT/}"
