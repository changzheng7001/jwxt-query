'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const AND = path.join(ROOT, 'cicp-jwxt-android', 'app', 'src', 'main', 'assets');
const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(WEB, 'js', '05-study.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

// 圈：用户确认保留方案 A（位图素材），不换 SVG
ok('圈素材仍为 PNG 位图且两端一致（方案 A）', fs.existsSync(path.join(WEB, 'assets', 'locate-ring.png')) && fs.existsSync(path.join(AND, 'assets', 'locate-ring.png')) && fs.readFileSync(path.join(WEB, 'assets', 'locate-ring.png')).equals(fs.readFileSync(path.join(AND, 'assets', 'locate-ring.png'))));
ok('圈实现仍是素材图 + 遮罩揭开（未换 SVG）', /img class="ring-img" src="assets\/locate-ring.png"/.test(js) && /conic-gradient/.test(js));

// 上半（统计 + 近期缓存）：V352 的压缩覆盖已撤掉，恢复宽松
ok('近期缓存不再被压缩（V352 覆盖已撤）', !/\.cache-recent-item\{[^}]*!important/.test(html) && !/\.cache-recent\{[^}]*!important/.test(html) && !/\.cr-main b\{[^}]*!important/.test(html));
ok('统计条不再被压缩（V352 覆盖已撤）', !/\.cache-stats>div\{[^}]*!important/.test(html) && !/\.cache-stats strong\{[^}]*!important/.test(html));
ok('浮窗整体 padding 覆盖已撤', !/\.panel-floating\.open>\.card\{ padding:10px 10px 7px/.test(html));

// 下半：单行排版 —— 名称 + 说明 + 大小 + 时间 同一行
ok('条目左侧（名称 + 说明）改为同行 flex', /\.cache-entry > div:first-child\{ display:flex; align-items:baseline;/.test(html));
ok('条目右侧（大小 + 时间）改为同行 flex', /\.cache-entry-meta\{ display:flex; align-items:baseline;/.test(html));
ok('条目用基准字号 11px 而非 8.5–10px 压缩字号', /\.cache-entry\{[^}]*font:11px\/1\.4 var\(--ap-font\)!important/.test(html) && !/\.cache-entry-meta\{[^}]*font-size:8\.5px!important/.test(html));
ok('条目标题不截断、说明可收缩省略', /\.cache-entry b\{ flex:none; white-space:nowrap; \}/.test(html) && /\.cache-entry small\{ flex:1 1 auto; min-width:0;[^}]*text-overflow:ellipsis/.test(html));
ok('链接条目清掉全局按钮的边框/圆角，只留虚线分隔', /button\.cache-entry\.cache-link\{ min-height:0!important; border:0!important; border-top:1px dashed var\(--ap-line\)!important; border-radius:0!important; \}/.test(html));

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
