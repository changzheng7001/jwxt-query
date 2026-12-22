'use strict';
// V357：重判「修读中」不再依赖选课结果接口（它现在对任何学期都返回「未查询到数据」），
// 改用每门课的修读学期 + 本学期课表原文：
//   修读学期 = 当前学期 → 在修；早于当前 → 待出分；晚于当前 → 未修读；
//   课表里还出现的课（已有成绩也算）→ 本学期重修，转修读中并带出上次成绩。
// 数据取真实教务页面（学习完成情况 12-15、学期理论课表 2026-2027-1、成绩表），只留相关行。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const parse = fs.readFileSync(path.join(WEB, 'js', '03-parse.js'), 'utf8');
const render = fs.readFileSync(path.join(WEB, 'js', '05-render.js'), 'utf8');
const query = fs.readFileSync(path.join(WEB, 'js', '04-query.js'), 'utf8');
const css = fs.readFileSync(path.join(WEB, 'ui', 'app.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }
function fn(src, name) {
  const m = src.match(new RegExp('(?:function ' + name + '\\([^]*?^}|var ' + name + ' = [^\\n]+)', 'm'));
  if (!m) throw new Error('missing ' + name);
  return m[0];
}

const ctx = { console: console };
vm.createContext(ctx);
vm.runInContext([
  fn(render, 'termToSemester'),
  parse.match(/(?:const|var) GP = \{[^}]*\};/)[0],
  fn(parse, 'scoreSkipRow'), fn(parse, 'scoreRankVal'), fn(parse, 'scoreBetter'),
  fn(parse, 'grade2pt'), fn(parse, 'isPass'), fn(parse, 'scoreUniqueCourses'),
  fn(parse, 'progNormKey'), fn(parse, 'progGradeKind'), fn(parse, 'progTermRank'),
  fn(parse, 'progKbText'), fn(parse, 'fixProgressStatus')
].join('\n'), ctx);

const SEM = '2026-2027-1';
const MAO = '毛泽东思想和中国特色社会主义理论体系概论';
// 学期理论课表 2026-2027-1 里实际出现的课名（含备注行里的无课时课程）
const KB = [
  '大学英语(三)（25政工三A）', MAO, '形势与政策(三)', '心理咨询与心理治疗', '狱政管理学',
  '罪犯改造心理学', '国外矫正制度', '行政法与行政诉讼法', '习近平新时代中国特色社会主义思想概论',
  '学年论文', '应用文写作', '警务战术', '警用射击'
].join('\n');
const SCORES = [
  { name: '大学英语(三)（25政工三A）', grade: '45' },
  { name: MAO, grade: '57' },
  { name: '法理学', grade: '44' },
  { name: '宪法学', grade: '88' }
];

function run(list, kbText) {
  const courses = list.map(function (c) { return Object.assign({}, c); });
  const stat = ctx.fixProgressStatus(courses, { semester: SEM, kbText: kbText, scores: SCORES });
  return { courses: courses, stat: stat, by: function (n) { return courses.filter(function (c) { return c.name === n; })[0]; } };
}

const BASE = [
  { code: '1310010', name: '社会实践', status: '修读中', credit: '2', learnTerm: '2026-春季' },
  { code: '1310030', name: '专业实习', status: '修读中', credit: '17', learnTerm: '2027-春季' },
  { code: '1310020', name: '学年论文', status: '修读中', credit: '2', learnTerm: '2026-秋季' },
  { code: '1311093', name: '形势与政策(三)', status: '修读中', credit: '0.5', learnTerm: '2026-秋季' },
  { code: '1111033', name: '大学英语(三)', group: '文化基础类', status: '不及格', credit: '3', score: '45' },
  { code: '1111050', name: MAO, group: '政治理论类', status: '不及格', credit: '3', score: '57' },
  { code: '3105020', name: '法理学', group: '专业核心课', status: '不及格', credit: '2', score: '44' },
  { code: '1111093', name: '形势与政策(四)', group: '政治理论类', status: '未修读', credit: '1' },
  { code: '1101010', name: '宪法学', group: '专业核心课', status: '已修', credit: '3', score: '88' }
];

const r = run(BASE, KB);
ok('社会实践：修读学期 2026-春季（已过）→ 待出分', r.by('社会实践').status === '待出分');
ok('专业实习：修读学期 2027-春季（未到）→ 未修读', r.by('专业实习').status === '未修读');
ok('学年论文：修读学期是当前学期 → 保持修读中', r.by('学年论文').status === '修读中');
ok('形势与政策(三)：当前学期 → 修读中', r.by('形势与政策(三)').status === '修读中');
ok('大学英语(三)：课表里还有 → 修读中并带上次 45', r.by('大学英语(三)').status === '修读中' && r.by('大学英语(三)').retake === '45');
ok('毛概：课表里还有（编号已换成 1111180）→ 修读中并带上次 57', r.by(MAO).status === '修读中' && r.by(MAO).retake === '57');
ok('法理学：课表里没有 → 保持不及格', r.by('法理学').status === '不及格' && !r.by('法理学').retake);
ok('形势与政策(四)：不被 (三) 连坐 → 仍未修读', r.by('形势与政策(四)').status === '未修读');
ok('已修且课表没有 → 不动', r.by('宪法学').status === '已修');
ok('统计：在修 4 门 · 重修 2 门 · 待出分 1 门 · 判未修读 1 门', r.stat.reading === 4 && r.stat.retake === 2 && r.stat.pending === 1 && r.stat.unread === 1);
ok('在修学分 = 修读中课程学分合计（学年论文 2 + 形势与政策 0.5 + 大英三 3 + 毛概 3，不含专业实习 17）', r.stat.studying === 8.5);

// 课表取不到：学期判定照旧生效，重修不瞎认
const noKb = run(BASE, '');
ok('没有课表原文时：社会实践仍判待出分、专业实习仍判未修读', noKb.by('社会实践').status === '待出分' && noKb.by('专业实习').status === '未修读');
ok('没有课表原文时：大英三/毛概 不翻成在读（不猜）', noKb.by('大学英语(三)').status === '不及格' && noKb.by(MAO).status === '不及格');
ok('没有课表原文时：kb 标记为 false', noKb.stat.kb === false && noKb.stat.retake === 0);

// 修读学期缺失时，用课表兜底
const noTerm = run([
  { code: '9999999', name: '狱政管理学', status: '修读中', credit: '3' },
  { code: '9999998', name: '不存在的课', status: '修读中', credit: '2' }
], KB);
ok('修读学期缺失但在课表里 → 算在修', noTerm.by('狱政管理学').status === '修读中' && noTerm.stat.reading === 1);
ok('修读学期缺失且不在课表里 → 保持原样（不猜）', noTerm.by('不存在的课').status === '修读中' && !noTerm.by('不存在的课').statusFixed1);

// 名称归一
ok('班级括号被剥掉、全角括号归一', ctx.progNormKey('大学英语(三)（25政工三A）') === '大学英语(三)');
ok('中文序号括号保留', ctx.progNormKey('形势与政策（四）') === '形势与政策(四)');
ok('成绩判定：45 不及格 / 60 及格 / 优 及格', ctx.progGradeKind('45') === 'fail' && ctx.progGradeKind('60') === 'pass' && ctx.progGradeKind('优') === 'pass');
ok('学期换算：2026-秋季 = 2026-2027-1，2027-春季更晚', ctx.progTermRank('2026-秋季') === ctx.progTermRank(SEM) && ctx.progTermRank('2027-春季') > ctx.progTermRank(SEM));

// —— 渲染：总览重算 + 待出分展示 ——
const rctx = { console: console };
rctx.esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
let sheet = null;
rctx.openDetailSheet = function (t, b) { sheet = { title: t, body: b }; };
vm.createContext(rctx);
vm.runInContext('var PROG_COURSES = null, PROG_VIEW = null;\n' + [
  'progCourseRowHtml', 'progCourseBucket', 'progBucketCourses', 'progSheetStats', 'progSheetListHtml',
  'openProgGroup', 'buildProgressView', 'progNum', 'progFmt', 'buildProgressCourseGroups', 'renderProgressPane'
].map(function (f) { return fn(render, f); }).join('\n'), rctx);

const rows = [
  { system: '总计', attr: '', required: '20', done: '10', studying: '7', remaining: '3' },
  { system: '公共必修体系', attr: '必修', required: '20', done: '10', studying: '7', remaining: '3' },
  { system: '公共必修体系_实践教学环节', attr: '必修', required: '20', done: '10', studying: '7', remaining: '3' }
];
const viewCourses = [
  { code: '1310010', name: '社会实践', group: '实践教学环节', status: '待出分', credit: '2', attr: '必修', nature: '必修课' },
  { code: '1310020', name: '学年论文', group: '实践教学环节', status: '修读中', credit: '3', attr: '必修', nature: '必修课' },
  { code: '1111033', name: '大学英语(三)', group: '文化基础类', status: '修读中', credit: '3', attr: '必修', nature: '必修课', retake: '45' },
  { code: '1101010', name: '宪法学', group: '专业核心课', status: '已修', credit: '10', score: '88', attr: '必修', nature: '必修课' }
];
const el = { innerHTML: '' };
rctx.renderProgressPane(el, { rows: rows, courses: viewCourses, statusFixed: true, semester: SEM });
const html = el.innerHTML;
ok('总览：在修按修读中重算为 6', /<em>在修<\/em><b>6<\/b>/.test(html));
ok('总览：待出分单列 2', /<em>待出分<\/em><b>2<\/b>/.test(html));
ok('总览：还需 = 20-10-6-2 = 2', /<em>还需<\/em><b>2<\/b>/.test(html));
ok('总览：完成按已修 10/20 = 50%', /<em>完成<\/em><b>50%<\/b>/.test(html));
ok('总览下有校正口径说明', /prog-fixnote/.test(html));
ok('课程清单有「待出分」筛选与计数', /progFilter\(this,'待出分'\)/.test(html) && /待出分 1/.test(html));
ok('待出分课程行用 st-pending', /class="pc-st st-pending"/.test(html));
ok('重修课程行标出上次成绩', /pc-retake[^>]*>重修 · 上次成绩 45/.test(html));
ok('重修行不再把旧成绩混进状态标签', !/修读中 45<|修读中 45\b/.test(html));

const el2 = { innerHTML: '' };
rctx.renderProgressPane(el2, { rows: rows, courses: viewCourses, statusFixed: false, semester: SEM });
ok('未校正时不加待出分与说明', !/prog-fixnote/.test(el2.innerHTML) && !/<em>待出分<\/em>/.test(el2.innerHTML));

// —— 查询侧接线 ——
ok('进度查询拉本学期课表原文交给校正', /xskb_list\.do\?xnxq01id=/.test(query) && /kbText: kbText/.test(query));
ok('进度查询不再依赖选课结果接口', !/loadXsxkjgList/.test(query.split("case 'progress'")[1].split("case 'exam'")[0]));

// —— 虚线下划线 ——
ok('体系标题/子项统一虚线下划线', /\.prog-gh\[data-pkind\] \.prog-gn, \.prog-sub\[data-pkind\] \.prog-sn\{ text-decoration:underline dashed;/.test(css));
ok('与课程详情那套同参数', /text-decoration-thickness:1\.5px; text-underline-offset:3px/.test(css) && /\.el-name span,\.exam-dname-btn span/.test(indexHtml));
ok('待出分配色浅/深色都有', /\.pc-st\.st-pending\{/.test(css) && /html\[data-theme="dark"\] \.pc-st\.st-pending\{/.test(css));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
