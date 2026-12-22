'use strict';
// V358：成绩只看到一次 → 改掉
//   ① 成绩查询请求从 xsfs=max 换成 xsfs=all：教务默认每门课只回一条（最高分），
//      补考/重修前的成绩全被吃掉（大英二 57→60、法理学 44+缓考、大英三 41→45、毛概 50→57 都丢了旧的）。
//   ② 取回全部历史后，同一门课按「认定成绩」合并：取最高一次，缓考/缺考只留档。
//   ③ 绩点/学分统计必须去重，否则同一门课被算两遍。
//   ④ 学习进度里的「重修 · 上次成绩」用认定成绩，不能用补考那次的低分。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const parse = fs.readFileSync(path.join(WEB, 'js', '03-parse.js'), 'utf8');
const render = fs.readFileSync(path.join(WEB, 'js', '05-render.js'), 'utf8');
const query = fs.readFileSync(path.join(WEB, 'js', '04-query.js'), 'utf8');
const study = fs.readFileSync(path.join(WEB, 'js', '05-study.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }
function fn(src, name) {
  const m = src.match(new RegExp('(?:function ' + name + '\\([^]*?^}|var ' + name + ' = [^\\n]+)', 'm'));
  if (!m) throw new Error('missing ' + name);
  return m[0];
}

const ctx = { console: console, DOMParser: require('jsdom').JSDOM ? new (require('jsdom').JSDOM)().window.DOMParser : null };
vm.createContext(ctx);
vm.runInContext([
  'function parseHTML(h){ return new DOMParser().parseFromString(h, "text/html"); }',
  parse.match(/(?:const|var) GP = \{[^}]*\};/)[0],
  fn(parse, 'firstTable'), fn(parse, 'parseScore'), fn(parse, 'scoreSkipRow'), fn(parse, 'scoreRankVal'),
  fn(parse, 'scoreBetter'), fn(parse, 'scoreUniqueCourses'), fn(parse, 'grade2pt'), fn(parse, 'isPass'), fn(parse, 'calcGPA'),
  fn(render, 'termToSemester'), fn(render, 'scoreTermSortKey'), fn(render, 'courseNatureTagClass'),
  fn(study, 'courseNameKey'), fn(study, 'courseCodeKey'),
  fn(render, 'groupScoreCourses'), fn(render, 'scoreAttemptLabel'),
  fn(parse, 'progNormKey'), fn(parse, 'progGradeKind'), fn(parse, 'progTermRank'), fn(parse, 'progKbText'), fn(parse, 'fixProgressStatus')
].join('\n'), ctx);

// —— ① 请求参数 ——
ok('成绩查询用 xsfs=all（不再只要最高一次）', /xsfs=all/.test(query) && !/xsfs=max/.test(query));

// —— ② 解析保留每一行 ——
const HDR = ['序号', '开课学期', '课程编号', '课程名称', '成绩', '成绩标识', '学分', '总学时', '绩点', '补重学期', '考核方式', '考试性质', '课程属性', '课程性质', '通选课类别'];
function row(cells) { return '<tr>' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>'; }
const html = '<html><body><table><tr>' + HDR.map(h => '<th>' + h + '</th>').join('') + '</tr>'
  + row(['1', '2025-秋季', '1111033', '大学英语(三)', '41', '', '3', '51', '0', '2026-春季', '考试', '补考一', '必修', '公共必修课', ''])
  + row(['2', '2025-秋季', '1111033', '大学英语(三)', '45', '', '3', '51', '0', '', '考试', '正常考试', '必修', '公共必修课', ''])
  + row(['3', '2025-春季', '3105020', '法理学', '0', '缓考', '2', '34', '0', '2025-秋季', '考试', '正常考试', '必修', '专业必修课', ''])
  + row(['4', '2025-春季', '3105020', '法理学', '44', '', '2', '34', '0', '2025-秋季', '考试', '正常考试', '必修', '专业必修课', ''])
  + '</table></body></html>';
const parsed = ctx.parseScore(html);
ok('同一门课的两行都保留（41 与 45 都在）', parsed.courses.length === 4 && parsed.courses.filter(c => c.code === '1111033').length === 2);

// —— ③ 合并与统计去重 ——
const uniq = ctx.scoreUniqueCourses(parsed.courses);
ok('两门课合并成两组', uniq.length === 2);
ok('大英三认定成绩取 45（不取补考那次的 41）', uniq.filter(g => g.code === '1111033')[0].final.grade === '45');
ok('法理学认定成绩取 44，缓考那行不算', uniq.filter(g => g.code === '3105020')[0].final.grade === '44');
ok('缓考行仍留在尝试记录里', uniq.filter(g => g.code === '3105020')[0].count === 2);
const gpa = ctx.calcGPA(parsed);
ok('绩点统计去重：总学分 5（3+2）不是 10', gpa.totalCredits === 5);
ok('挂科按认定成绩算：2 门（45 / 44）', gpa.failedCount === 2);
ok('缓考 0 分不算挂科记录', !gpa.failedCourses.some(c => c.gradeFlag === '缓考'));

// —— ④ 成绩卡片的排序与认定 ——
const groups = ctx.groupScoreCourses(parsed.courses);
const eng = groups.filter(g => g.code === '1111033')[0];
ok('卡片：大英三显示 45，并标出考 2 次', eng.final.grade === '45' && eng.multi === true && eng.attempts.length === 2);
ok('卡片：先正常考 45，后排到后面的补考 41（按补重学期排）', eng.attempts[0].grade === '45' && eng.attempts[1].grade === '41');
const law = groups.filter(g => g.code === '3105020')[0];
ok('卡片：法理学显示 44 不是缓考 0', law.final.grade === '44' && law.fail === true);
ok('尝试标签：缓考那行写成「缓考」而不是 0', /缓考/.test(ctx.scoreAttemptLabel(law.attempts.filter(a => a.gradeFlag === '缓考')[0])));
ok('尝试标签：正常行带学期与分数', /2025-秋季 45/.test(ctx.scoreAttemptLabel(eng.attempts[0])));
ok('缓考行有独立中性样式（index.html 内联样式）', /\.score-attempt\.skip span\{/.test(indexHtml));

// —— ⑤ 学习进度的「上次成绩」 ——
const kb = '大学英语(三)（25政工三A）';   // 课表里还有这门课 → 判本学期重修
const progs = [
  { code: '1111033', name: '大学英语(三)', status: '不及格', credit: '3', score: '' },
  { code: '3105020', name: '法理学', status: '不及格', credit: '2', score: '' }
];
ctx.fixProgressStatus(progs, { semester: '2026-2027-1', kbText: kb, scores: parsed.courses });
ok('学习进度：大英三 → 修读中，上次成绩 45（不是 41）', progs[0].status === '修读中' && progs[0].retake === '45');
ok('学习进度：法理学不在课表 → 保持不及格', progs[1].status === '不及格');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
