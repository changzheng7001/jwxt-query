'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const render = fs.readFileSync(path.join(WEB, 'js', '05-render.js'), 'utf8');
const css = fs.readFileSync(path.join(WEB, 'ui', 'app.css'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

// —— 静态：卡片标题和子项都挂了点击入口，CSS 有可点的箭头与弹层样式 ——
ok('体系卡片标题挂 data-pkind="sys" + openProgGroup', /class="prog-gh" role="button" tabindex="0" data-pkind="sys" data-psys="' \+ esc\(g\.name\) \+ '" onclick="openProgGroup\(this\)"/.test(render));
ok('子项挂 data-pkind="sub" + data-psys + data-psub + openProgGroup', /data-pkind="sub" data-psys="' \+ esc\(g\.name\) \+ '" data-psub="' \+ esc\(it\.name\) \+ '" onclick="openProgGroup\(this\)"/.test(render));
ok('可点项有箭头与按压反馈样式', /\.prog-gh\[data-pkind\], \.prog-sub\[data-pkind\]\{ cursor:pointer;/.test(css) && /\.prog-sub\[data-pkind\]::after\{ content:'›'/.test(css));

// —— 纯函数：课程 → 体系/子项归属 ——
function fn(name) { const m = render.match(new RegExp('(?:function ' + name + '\\([^]*?^}|var ' + name + ' = [^\\n]+)', 'm')); if (!m) throw new Error('missing ' + name); return m[0]; }
const ctx = { console };
ctx.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let sheet = null;
ctx.openDetailSheet = (title, body) => { sheet = { title: title, body: body }; };
vm.createContext(ctx);
vm.runInContext('var PROG_COURSES = null, PROG_VIEW = null;\n' + [
  'progCourseRowHtml','progCourseBucket','progBucketCourses','progSheetStats','progSheetListHtml',
  'openProgGroup','buildProgressView','progNum','progFmt','buildProgressCourseGroups','renderProgressPane'
].map(fn).join('\n'), ctx);

const rows = [
  ['总计','','164.0','105.0','39.5','23.5'],
  ['专业选修体系','必修','6','2.0','0.0','4.0'],
  ['专业选修体系','限选','18','18.0','0.0','0.0'],
  ['专业选修体系_专业限选课','必修','6','2.0','0.0','4.0'],
  ['公共必修体系','必修','74','34.0','25.5','14.5'],
  ['公共必修体系_文化基础类','必修','21','17.0','1.0','3.0'],
  ['公共必修体系_政治理论类','必修','16','9.0','3.5','3.5'],
  ['公共必修体系_体育劳动与国防教育类','必修','6','6.0','0.0','0.0'],
  ['公共必修体系_实践教学环节','必修','31','2.0','21.0','8.0'],
  ['专业必修体系','必修','54','35.0','14.0','5.0'],
  ['专业必修体系_专业核心课','必修','38','23.0','10.0','5.0'],
  ['专业必修体系_专业基础课','必修','12','10.0','2.0','0.0'],
  ['专业必修体系_警察技能课','必修','4','2.0','2.0','0.0'],
  ['公共选修体系','必修','4','4.0','0.0','0.0'],
  ['公共选修体系','公选','6','10.0','0.0','0.0'],
  ['公共选修体系_公共限选课','必修','4','4.0','0.0','0.0'],
  ['公共选修体系_艺术类','公选','2','3.0','0.0','0.0'],
  ['公共选修体系_四史类','公选','1','1.0','0.0','0.0'],
  ['通选课','公选','2.0','2.0','0.0','0.0']
].map(r => ({ system: r[0], attr: r[1], required: r[2], done: r[3], studying: r[4], remaining: r[5] }));

const courses = [
  { code: '6302020', name: '社会学(限选)', group: '专业限选课', attr: '必修', nature: '专业限选课', status: '已修', credit: '2', score: '中' },
  { code: '6301080', name: '监狱执法文书(限选)', group: '专业限选课', attr: '专业限选课', nature: '必修', status: '未修读', credit: '2' },
  { code: '6305050', name: '民事诉讼法(限选)', group: '专业限选课', attr: '专业限选课', nature: '必修', status: '未修读', credit: '2' },
  { code: '4301320', name: '心理学研究方法', group: '实务技能类', attr: '限选', nature: '专业任选课', status: '已修', credit: '2' },
  { code: '4305170', name: '经济法', group: '拓展类', attr: '限选', nature: '专业任选课', status: '已修', credit: '2' },
  { code: '2304060', name: '美学概论', group: '艺术类', attr: '公选', nature: '公共任选课', status: '已修', credit: '2' },
  { code: '2301080', name: '恋爱心理学', group: '人文与社会科学类', attr: '公选', nature: '公共任选课', status: '已修', credit: '1' },
  { code: '2311030', name: '社会主义发展史', group: '四史类', attr: '公选', nature: '公共任选课', status: '已修', credit: '1' },
  { code: '5311010', name: '大学生心理健康教育(限选)', group: '公共限选课', attr: '必修', nature: '公共限选课', status: '已修', credit: '1' },
  { code: '1111033', name: '大学英语(三)', group: '文化基础类', attr: '必修', nature: '公共必修课', status: '不及格', credit: '3', score: '45' },
  { code: '1111050', name: '毛泽东思想和中国特色社会主义理论体系概论', group: '政治理论类', attr: '必修', nature: '公共必修课', status: '已修', credit: '3', score: '57' },
  { code: '3101230', name: '狱政管理学', group: '专业核心课', attr: '必修', nature: '专业必修课', status: '修读中', credit: '3' },
  { code: '3308020', name: '警务战术', group: '警察技能课', attr: '必修', nature: '专业必修课', status: '修读中', credit: '1' },
  { code: '1310010', name: '社会实践', group: '实践教学环节', attr: '必修', nature: '公共必修课', status: '修读中', credit: '2' },
  { code: 'XZ20220723', name: 'Python语言基础与应用', group: '通选课', attr: '公选', nature: '公共选修课', status: '已修', credit: '2' }
];
const bucket = c => JSON.stringify(ctx.progCourseBucket(c));
ok('专业限选课归专业选修体系/专业限选课（含属性列错位行）', bucket(courses[0]) === JSON.stringify({ sys: '专业选修体系', sub: '专业限选课' }) && bucket(courses[1]) === JSON.stringify({ sys: '专业选修体系', sub: '专业限选课' }));
ok('蓝课（专业任选课：实务技能类/拓展类）归专业选修体系/限选', ctx.progCourseBucket(courses[3]).sub === '限选' && ctx.progCourseBucket(courses[4]).sub === '限选');
ok('公选（艺术类/四史类/人文）归公共选修体系/公选', ctx.progCourseBucket(courses[5]).sub === '公选' && ctx.progCourseBucket(courses[6]).sub === '公选' && ctx.progCourseBucket(courses[7]).sub === '公选');
ok('公共限选课、通选课各归各的', ctx.progCourseBucket(courses[8]).sub === '公共限选课' && ctx.progCourseBucket(courses[14]).sys === '通选课');
ok('必修课按 leaf group 归公共必修/专业必修', ctx.progCourseBucket(courses[9]).sys === '公共必修体系' && ctx.progCourseBucket(courses[11]).sys === '专业必修体系' && ctx.progCourseBucket(courses[12]).sub === '警察技能课');

const el = { innerHTML: '' };
ctx.renderProgressPane(el, { rows: rows, courses: courses });
ok('渲染后卡片标题与子项都带点击入口', el.innerHTML.includes('data-pkind="sys" data-psys="专业选修体系" onclick="openProgGroup(this)"') && el.innerHTML.includes('data-pkind="sub" data-psys="专业选修体系" data-psub="限选" onclick="openProgGroup(this)"'));
const trig = attrs => ({ getAttribute: k => attrs[k] || null });
ctx.openProgGroup(trig({ 'data-pkind': 'sub', 'data-psys': '专业选修体系', 'data-psub': '限选' }));
ok('点子项「限选(蓝课)」只弹出蓝课两门', sheet && sheet.title === '限选 · 专业选修体系' && sheet.body.includes('心理学研究方法') && sheet.body.includes('经济法') && !sheet.body.includes('社会学') && !sheet.body.includes('大学英语(三)'));
ctx.openProgGroup(trig({ 'data-pkind': 'sys', 'data-psys': '专业选修体系' }));
ok('点体系卡片弹出该体系全部课程，并分「专业限选课 / 限选」两段', sheet && sheet.body.includes('社会学(限选)') && sheet.body.includes('心理学研究方法') && sheet.body.includes('>专业限选课<') && sheet.body.includes('>限选<em>蓝课</em><') && !sheet.body.includes('大学英语(三)'));
ctx.openProgGroup(trig({ 'data-pkind': 'sys', 'data-psys': '公共必修体系' }));
ok('点公共必修体系弹出文化基础/政治理论/实践教学等课程', sheet && sheet.body.includes('大学英语(三)') && sheet.body.includes('社会实践') && sheet.body.includes('文化基础类') && !sheet.body.includes('狱政管理学'));
ctx.openProgGroup(trig({ 'data-pkind': 'sub', 'data-psys': '公共必修体系', 'data-psub': '文化基础类' }));
ok('点「文化基础类」只弹出该子项课程且带状态', sheet && sheet.body.includes('大学英语(三)') && sheet.body.includes('45') && !sheet.body.includes('社会实践'));
ctx.openProgGroup(trig({ 'data-pkind': 'sys', 'data-psys': '通选课' }));
ok('点通选课卡片弹出 Python 通选课', sheet && sheet.body.includes('Python语言基础与应用'));
ctx.openProgGroup(trig({ 'data-pkind': 'sys', 'data-psys': '公共选修体系' }));
ok('点公共选修体系含公共限选课和公选（黄课）课程', sheet && sheet.body.includes('大学生心理健康教育(限选)') && sheet.body.includes('美学概论') && sheet.body.includes('>公选<em>黄课</em><'));

// —— 真 DOM：jsdom 启动后直接渲染学习进度并模拟点击，确认弹层真的打开 ——
const { boot, fixturesReady } = require('./helpers/realdom.cjs');
(async () => {
  if (fixturesReady()) {
    const { w, close } = await boot({});
    try {
      w.eval('renderProgressPane(document.getElementById("resultContent"), ' + JSON.stringify({ rows: rows, courses: courses }) + ')');
      const node = w.document.querySelector('#resultContent .prog-sub[data-pkind="sub"][data-psys="专业选修体系"][data-psub="限选"]');
      ok('真 DOM 里子项节点存在', !!node);
      if (node) node.click();
      const vis = w.document.getElementById('detailSection').classList.contains('sheet-visible');
      ok('点击后弹出课程弹层并列出蓝课课程', vis && w.document.getElementById('detailBody').textContent.includes('心理学研究方法') && !w.document.getElementById('detailBody').textContent.includes('社会学'));
    } finally { close(); }
  }
  console.log(`\n通过 ${pass} 项，失败 ${fail} 项`);
  process.exit(fail ? 1 : 0);
})();
