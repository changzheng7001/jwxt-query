'use strict';
// V359：浮窗收起过程中会露出旧样式
//   收起时 toggleDockFloat 先摘掉 .open，而「无底、无边、无影、内边距 13」这套样式只挂在 .open 上，
//   于是 fx-out 那 145ms 里卡片退回基础 .card 的旧外观：奶油色玻璃底 + 1px 边 + 14px 圆角 + 投影 + 14 内边距，
//   看起来就是收起动画里闪出一块旧白卡。修法：fx-out 期间把 open 态那套样式原样钉住。
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const indexHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const foundation = fs.readFileSync(path.join(WEB, 'js', '01-foundation.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

const all = indexHtml.match(/html\[data-theme\] body \.panel-floating\.fx-out\[class\] > \.card\{[^}]*\}/g) || [];
const m = all.filter(r => /background:transparent/.test(r))[0] || null;
ok('有一条专门钉住 fx-out 期间卡片样式的规则（与「保持可见」那条并存）', !!m && all.length >= 2);
const rule = m || '';
ok('fx-out 期间卡片底色透明（不退回奶油玻璃底）', /background:transparent\s*!important/.test(rule));
ok('fx-out 期间去掉 1px 边框与 14px 圆角', /border:0\s*!important/.test(rule) && /border-radius:0\s*!important/.test(rule));
ok('fx-out 期间去掉投影', /box-shadow:none\s*!important/.test(rule));
ok('fx-out 期间内边距与外边距和 open 态一致（不跳 1px、不多出 14px 下边距）', /padding:13px\s*!important/.test(rule) && /margin:0\s*!important/.test(rule));
ok('fx-out 期间关掉卡片自身模糊（不吃两次 backdrop）', /backdrop-filter:none\s*!important/.test(rule));

// 收起路径本身：.open 先摘、fx-out 后加、145ms 后摘 fx-out
ok('收起时先摘 open 再加 fx-out', /target\.classList\.remove\('open', 'fx-in', 'tile-back'\);[\s\S]{0,120}classList\.add\('fx-out'\)/.test(foundation));
ok('fx-out 只留 145ms（卡片退场动画 .13s 之内）', /classList\.remove\('fx-out'\); \}, 145\);/.test(foundation));
ok('退场期间卡片仍保持可见（否则动画播不出来）', /\.fx-out\[class\] > \.card\{\s*display:block\s*!important/.test(indexHtml));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
