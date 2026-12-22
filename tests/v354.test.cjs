'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const study = fs.readFileSync(path.join(WEB, 'js', '05-study.js'), 'utf8');
const ui = fs.readFileSync(path.join(WEB, 'js', '06-ui.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

// 定位后表头被顶掉 10px 的根因：定位滚动 + 外层内容区多出 10px 余量
ok('定位只滚 .demo-scroll，不再用 scrollIntoView 滚外层', /node\.closest\('\.demo-scroll'\)/.test(study) && /sc\.scrollTop = Math\.max\(0, Math\.min\(target, maxTop\)\)/.test(study));
ok('课表 pane 不再留外层 margin-bottom（外层无从滚动）', /body\.schedule-result #resultContent > \.demo-pane\{ margin-bottom:0!important; \}/.test(html));
ok('底部安全区留白挪进课表内部滚动区', /body\.schedule-result \.demo-scroll\{ padding-bottom:calc\(6px \+ env\(safe-area-inset-bottom,0px\)\); \}/.test(html));

// 切周不重建表头节点
ok('切周走 updateWeekHead 就地改日期', /if \(!updateWeekHead\(el, w\)\) el\.querySelector\('\.demo-head'\)\.outerHTML = buildWeekHead\(w\);/.test(ui));
ok('updateWeekHead 只改月份/日期/今日标记', /function updateWeekHead\(el, w\)/.test(ui) && /cell\.classList\.toggle\('today', today\)/.test(ui) && /dt\.textContent = txt/.test(ui));

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
