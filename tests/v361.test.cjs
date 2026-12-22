'use strict';
// V361：单个学期看不到两次成绩 → 单学期改用全量缓存 + 前端筛选
//   实测（12-21）：/jsxsd/kscj/cjcx_list 带 kksj=单个学期（如 2025-2026-1）时，教务不回补考/重修那几行——
//   2025-2026-1 只给 12 行，全量 60 行里大英三 41 / 毛概 50 / 大英二 60 / 法理 44 四行全丢（xsfs 传 all 也一样）。
//   所以单学期不再单独发请求，一律读「全部学期 + xsfs=all」那一份缓存，渲染前 scoreForSemester 筛出该学期；
//   既不丢多次成绩，也不会全部学期拉一遍、单学期再拉一遍重复存。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const parse = fs.readFileSync(path.join(WEB, 'js', '03-parse.js'), 'utf8');
const render = fs.readFileSync(path.join(WEB, 'js', '05-render.js'), 'utf8');
const query = fs.readFileSync(path.join(WEB, 'js', '04-query.js'), 'utf8');
const study = fs.readFileSync(path.join(WEB, 'js', '05-study.js'), 'utf8');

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
  parse.match(/(?:const|var) GP = \{[^}]*\};/)[0],
  fn(parse, 'scoreSkipRow'), fn(parse, 'scoreRankVal'), fn(parse, 'scoreBetter'),
  fn(parse, 'grade2pt'), fn(parse, 'isPass'),
  fn(render, 'termToSemester'), fn(render, 'scoreTermSortKey'), fn(render, 'courseNatureTagClass'),
  fn(study, 'courseNameKey'), fn(study, 'courseCodeKey'),
  fn(query, 'scoreForSemester'), fn(render, 'groupScoreCourses')
].join('\n'), ctx);

// —— 请求层：只有一份全量请求，没有按学期发 ——
const fetchBody = query.slice(query.indexOf('function fetchScores'), query.indexOf('function scoreForSemester'));
ok('成绩请求参数 kksj 固定为空（全部学期）', /kksj=&kcxz=&kcsx=&kcmc=&xsfs=all/.test(fetchBody));
ok('成绩请求 xsfs=all', /xsfs=all/.test(fetchBody));
ok('成绩缓存键只有 cacheKey(\'score\') 一份', /const key = cacheKey\('score'\)/.test(fetchBody) && !/cacheKey\('score',\s*\{/.test(fetchBody));
ok('doQuery 不再把学期传给 fetchScores', /case 'score':\s*\n\s*return fetchScores\(\);/.test(query));
ok('全文件没有 fetchScores(单个学期) 的调用', !/fetchScores\(\s*[^)\s]/.test(query));
ok('runQuery 里成绩的缓存键固定为全量', /if \(type === 'score'\) ck = cacheKey\('score'\);/.test(render));
ok('旧的「全量→单学期」回退块已删（原来拿 2025-2026-1 比 2025-春季，恒不相等）', !/c\.semester === params\.semester/.test(render));
ok('缓存分支和新数据分支渲染前都过 scoreForSemester', (render.match(/type === 'score' \? scoreForSemester\(/g) || []).length >= 3);

// —— 筛选：用真实 60 行全量数据 ——
const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tests', 'fixtures', 'score_all_v361.json'), 'utf8'));
const all = real.courses;
const s1 = ctx.scoreForSemester(real, '2025-2026-1');
const s2 = ctx.scoreForSemester(real, '2024-2025-2');
const s3 = ctx.scoreForSemester(real, '2026-2027-1');
ok('全量 60 行不被改动（不传学期原样返回）', ctx.scoreForSemester(real, '') === real && all.length === 60);
ok('2025-2026-1 筛出 14 行（12 门正常考 + 大英三 41、毛概 50 两行补考）', s1.courses.length === 14 && s1.count === 14);
ok('2024-2025-2 筛出 17 行（15 门 + 大英二 60、法理学 44 两行补考）', s2.courses.length === 17);
ok('2026-2027-1 无成绩 → 0 行（显示空态）', s3.courses.length === 0);
const g1 = ctx.groupScoreCourses(s1.courses);
const eng3 = g1.filter(g => g.code === '1111033')[0];
const mao = g1.filter(g => g.code === '1111050')[0];
ok('2025-2026-1：大学英语(三) 合并为一组、标考 2 次，主成绩 45', g1.length === 12 && eng3 && eng3.multi === true && eng3.final.grade === '45' && eng3.attempts.length === 2);
ok('2025-2026-1：毛概同样两行都在，主成绩 57', mao && mao.multi === true && mao.final.grade === '57');
ok('2025-2026-1：两次成绩的学期都属于这个学期', s1.courses.every(c => ctx.termToSemester(c.semester) === '2025-2026-1'));
const g2 = ctx.groupScoreCourses(s2.courses);
const law = g2.filter(g => g.code === '3105020')[0];
const eng2 = g2.filter(g => g.code === '1111032')[0];
ok('2024-2025-2：法理学 缓考 + 44 两行都在，主成绩 44', law && law.attempts.length === 2 && law.final.grade === '44');
ok('2024-2025-2：大学英语(二) 57 + 60 两行都在，主成绩 60', eng2 && eng2.attempts.length === 2 && eng2.final.grade === '60');
ok('各学期行数相加 = 全量 60（没有重复也没有漏）', [ '2024-2025-1','2024-2025-2','2025-2026-1','2025-2026-2' ].reduce((n, sem) => n + ctx.scoreForSemester(real, sem).courses.length, 0) === 60);

// —— 旧缓存清理 ——
const sweep = fn(query, 'dropLegacySemesterScoreCaches');
const store = {
  'jwxt_cache_score_u123456789012_2025-2026-1': 'x',
  'jwxt_cache_score_u123456789012_2024-2025-2': 'x',
  'jwxt_cache_score_u123456789012': 'keep',
  'jwxt_cache_score_u123456789012_2025-2026-1_w1': 'keep2',
  'jwxt_cache_self_u123456789012_2025-2026-1': 'keep3'
};
const keys = Object.keys(store);
ctx.__ls = { get length() { return keys.length; }, key: i => keys[i], removeItem: k => { delete store[k]; } };
ctx.__rev = 0;
const c2 = { localStorage: ctx.__ls, cacheRevision: 0 };
vm.createContext(c2);
vm.runInContext(sweep, c2);
c2.dropLegacySemesterScoreCaches();
ok('开机清掉旧版按学期存的成绩缓存（两条）', !('jwxt_cache_score_u123456789012_2025-2026-1' in store) && !('jwxt_cache_score_u123456789012_2024-2025-2' in store));
ok('全量成绩缓存、课表缓存、其它键都不动', ['jwxt_cache_score_u123456789012','jwxt_cache_score_u123456789012_2025-2026-1_w1','jwxt_cache_self_u123456789012_2025-2026-1'].every(k => k in store));
ok('init() 启动时调用清理', /function init\(\) \{\s*\n\s*try \{ dropLegacySemesterScoreCaches\(\); \}/.test(query));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);