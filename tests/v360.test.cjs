'use strict';
// V360：收起动画期间，面板自身那层也沿用展开态样式
//   V359 只钉住了 .card。V312 那套玻璃浮层样式（玻璃底 18% 白、28px 圆角、blur 34、投影、
//   标题 17px/680、胶囊按钮 16px 圆角、输入框）全部挂在 .panel-floating.open 上，
//   .open 一摘就整段失效，fx-out 那 145ms 里面板当场退回磁贴旧外观（透明底、9px 圆角、blur 22、标题 13px）。
//   修法：把 V312 整段复制一份，选择器 .open 换成 .fx-out，专管退场期间。
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const indexHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

const v312 = indexHtml.indexOf('/* ==== V312：悬浮面板改「玻璃浮层」风格 ====');
const v360 = indexHtml.indexOf('/* ==== V360：收起动画期间沿用展开态样式 ====');
const v360end = indexHtml.indexOf('/* 真机反馈「展开先偏宽', v360);
ok('V360 段存在且在 V312 之后', v312 > 0 && v360 > v312 && v360end > v360);
const src = indexHtml.slice(v312, v360).replace(/\/\*[\s\S]*?\*\//g, '');
const dup = indexHtml.slice(v360, v360end).replace(/\/\*[\s\S]*?\*\//g, '');
const openSel = (src.match(/\.panel-floating\.open/g) || []).length;
const fxSel = (dup.match(/\.panel-floating\.fx-out/g) || []).length;
ok('V312 里每条 .panel-floating.open 在 V360 都有一条 .fx-out 对应', openSel > 0 && openSel === fxSel);
ok('V360 段里不再出现 .panel-floating.open（退场时 .open 已摘掉）', !/\.panel-floating\.open/.test(dup));
ok('退场期间面板仍是玻璃底（18% 白）', /\.panel-floating\.fx-out\[class\][\s\S]{0,400}background:rgba\(255,255,255,\.18\) !important/.test(dup));
ok('退场期间面板仍是 28px 圆角（不跳回 9px）', /\.panel-floating\.fx-out\[class\][\s\S]{0,400}border-radius:28px !important/.test(dup));
ok('退场期间仍是 blur(34px) 不是 blur(22px)', /\.panel-floating\.fx-out\[class\][\s\S]{0,500}backdrop-filter:blur\(34px\) saturate\(190%\) !important/.test(dup));
ok('退场期间标题仍是 17px/680 不是 13px', /fx-out\[class\] \.card-header \.mono\{[\s\S]{0,160}font-size:17px !important/.test(dup));
ok('退场期间按钮仍是 16px 圆角胶囊', /fx-out\[class\] \.type-btn,[\s\S]{0,600}border-radius:16px !important/.test(dup));
ok('四个浮窗都在：今日 / 查询参数 / 浏览列表 / 缓存', ['#todaySection','#querySection','#browseNav','#cacheInfoSection'].every(id => dup.indexOf(id) >= 0));
ok('浅/深两套都有（深色 .fx-out 单独一份底色）', /html\[data-theme="dark"\] body #todaySection\.panel-floating\.fx-out\[class\]/.test(dup));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);