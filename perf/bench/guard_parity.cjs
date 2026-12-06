/* 闪电护栏：解析结果逐条等价。不过就回退，不许「大概一样」。
 *
 * 覆盖两层：
 *  1) 名录层：parseList(html, teacher/class/classroom/course) 与黄金快照逐条比对（含排序）
 *  2) 课表层：四类课表 5384 条（self/teacher/classroom/class）与黄金基线逐条比对（含职称）
 *
 * 用法：
 *   node perf/bench/guard_parity.cjs --golden <会话目录>            # 校验
 *   node perf/bench/guard_parity.cjs --golden <会话目录> --write    # 首次生成名录黄金快照
 */
const fs = require('fs');
const path = require('path');
const SESSION_DEFAULT = '/home/user/Doubao/chats/38444245528591874';

function arg(n, d) {
  const i = process.argv.indexOf('--' + n);
  return i >= 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d;
}

const GOLDEN = arg('golden', SESSION_DEFAULT);
const WRITE = !!arg('write', false);
const BOOT = path.join(GOLDEN, 'boot.cjs');
if (!fs.existsSync(BOOT)) { console.error('找不到 jsdom 台: ' + BOOT); process.exit(2); }
const { boot, FIX } = require(BOOT);
const LIST_BRIDGE = !!arg('list-bridge', false);

const LIST_CASES = [
  ['teacher', 'kbxx-teacher-all.html'],
  ['class', 'kbxx-class.html'],
  ['classroom', 'kbxx-classroom.html'],
];
const SCHED_CASES = [
  ['self', { semester: '2026-2027-1', week: '14' }],
  ['teacher', { semester: '2026-2027-1', week: '14', name: '杜丙立' }],
  ['classroom', { semester: '2026-2027-1', week: '14', name: '3-205' }],
  ['class', { semester: '2026-2027-1', week: '14', name: '法学' }],
];

function listOf(r, type) {
  const key = { teacher: 'teachers', class: 'classes', classroom: 'classrooms', course: 'courses' }[type];
  const arr = (r && r[key]) || [];
  return arr.map(x => (typeof x === 'string' ? x : x.name + '|' + (x.grade || '')));
}

(async () => {
  const { w, close } = await boot({ listBridge: LIST_BRIDGE });
  console.log('名录桥: ' + (LIST_BRIDGE ? '开（走后台扫描新路径）' : '关（走整份HTML老路径）'));
  let fail = 0;

  // ---- 名录层 ----
  for (const [type, file] of LIST_CASES) {
    const p = path.join(FIX, file);
    if (!fs.existsSync(p)) { console.log(`名录 ${type}: 样本缺失，跳过`); continue; }
    const html = fs.readFileSync(p, 'utf8');
    const t0 = Date.now();
    const r = w.parseList(html, type);
    const ms = Date.now() - t0;
    const lines = listOf(r, type);
    const gold = path.join(GOLDEN, `list_${type}.txt`);
    if (WRITE) {
      fs.writeFileSync(gold, lines.join('\n'));
      console.log(`名录 ${type}: 已写黄金快照 ${lines.length} 条 (${ms}ms)`);
      continue;
    }
    if (!fs.existsSync(gold)) { console.log(`名录 ${type}: 缺黄金快照，先跑 --write`); fail++; continue; }
    const want = fs.readFileSync(gold, 'utf8').split('\n');
    const same = lines.length === want.length && lines.every((v, i) => v === want[i]);
    console.log(`名录 ${type}: ${lines.length} 条 (黄金 ${want.length}) ${ms}ms ${same ? '一致 ✓' : '不一致 ✗'}`);
    if (!same) {
      fail++;
      for (let i = 0; i < Math.max(lines.length, want.length); i++) {
        if (lines[i] !== want[i]) { console.log(`  首处差异 @${i}: 现=${JSON.stringify(lines[i])} 黄金=${JSON.stringify(want[i])}`); break; }
      }
    }
  }

  // ---- 课表层 ----
  if (!WRITE) {
    const goldAll = path.join(GOLDEN, 'all_old.txt');
    if (!fs.existsSync(goldAll)) { console.log('课表: 缺 all_old.txt'); fail++; }
    else {
      const want = fs.readFileSync(goldAll, 'utf8').split('\n');
      const got = [];
      for (const [t, a] of SCHED_CASES) {
        const r = await w.doQuery(t, a);
        const cs = (r.courses || []).map(c => [t, c.name, c.teacher, c.teacherTitle || '', c.week, c.day, c.period, c.classroom].join('|'));
        got.push(...cs);
        console.log(`课表 ${t}: ${cs.length} 条`);
      }
      const same = got.length === want.length && got.every((v, i) => v === want[i]);
      console.log(`课表合计: ${got.length} 条 (黄金 ${want.length}) ${same ? '一致 ✓' : '不一致 ✗'}`);
      if (!same) {
        fail++;
        for (let i = 0; i < Math.max(got.length, want.length); i++) {
          if (got[i] !== want[i]) { console.log(`  首处差异 @${i}:\n   现=${got[i]}\n   黄金=${want[i]}`); break; }
        }
      }
    }
  }

  close();
  console.log(fail ? `\n护栏未通过（${fail} 项）——改动必须回退` : '\n护栏全部通过 ✓');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('护栏异常: ' + e.message); process.exit(2); });