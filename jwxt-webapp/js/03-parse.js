/* ===== 03-parse ===== 原 index.html 内联脚本第 1122-1623 行（顺序分片，逻辑未改） */
function saveSemesterCalendar() {
  var date = document.getElementById('semesterStartInput').value;
  var weeks = parseInt(document.getElementById('semesterWeeksInput').value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isFinite(weeks) || weeks < 1 || weeks > 30) { alert('请填写有效的开学周一日期和 1–30 周的学期周数'); return; }
  localStorage.setItem('jwxt_semester_start', date);
  localStorage.setItem('jwxt_semester_weeks', String(weeks));
  SEMESTER_START = new Date(date + 'T00:00:00');
  refreshToday();
  refreshCacheList();
}

function weekMonday(week) {
  const w = parseInt(week) || 1;
  const d = new Date(semesterStartDate() + 'T00:00:00');
  d.setDate(d.getDate() + (w - 1) * 7);
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}

function parseHTML(html) { return new DOMParser().parseFromString(html, 'text/html'); }

function splitCourseGroup(name, classes) {
  const suffix = name.match(/^(.*)[（(]([^()（）]*)[)）]$/);
  if (!suffix || !suffix[1].trim()) return null;
  const group = suffix[2].trim();
  /* 班级代号还有「25政工三A」这种：入学年份开头、末尾带字母，既不含「班/级/组」也不是纯序号 */
  // 教务的短班号也可能省略“班”字，例如 25政工三A。
  const compactClassCode = /^[0-9]{2}\p{Script=Han}+[0-9]*[A-Za-z]$/u.test(group);
  if (!group || (group !== classes &&
      !compactClassCode &&
      !/(?:班[\d一二三四五六七八九十]*|[0-9]{2,4}级|第?[\d一二三四五六七八九十]+组)$/.test(group))) return null;
  return {name:suffix[1].trim(), group};
}

/* ============ 学期理论课表（/jsxsd/xskb/xskb_list.do）============
   表结构：#timetable 一行 = 一个大节，7 列 = 周一~周日；
   每格可含多个 div.kbcontent1，每个块内 font 依次是
   课程名(可能带班级) / 周次 / 教室 / 教师(name=wkxx)。
   这份数据是整学期全量，按周筛选交给渲染层（weekInRange）。 */
function parseTheorySchedule(html) {
  const doc = parseHTML(html);
  const table = doc.querySelector('#timetable') || firstTable(doc);
  if (!table) return { courses: [], error: '未找到学期理论课表' };
  const WD = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const rows = table.querySelectorAll('tr');
  const raw = [];
  let rowIdx = -1;
  for (const row of rows) {
    const cells = row.querySelectorAll('td');
    if (!cells.length) continue;
    rowIdx++;
    if (rowIdx >= 6) break;
    const th = row.querySelector('th');
    const rowLabel = th ? th.textContent.replace(/\s+/g, ' ').trim() : '';
    for (let ci = 0; ci < cells.length && ci < 7; ci++) {
      /* 真实可见块是 div.kbcontent（含教师/节次），kbcontent1 是隐藏副本，只作兜底 */
      const primary = cells[ci].querySelectorAll('div.kbcontent');
      const blocks = primary.length ? primary : cells[ci].querySelectorAll('div.kbcontent1');
      for (const b of blocks) {
        const fonts = Array.from(b.querySelectorAll('font'));
        let cur = null;
        for (const f of fonts) {
          const title = (f.getAttribute('title') || '').trim();
          const val = f.textContent.replace(/\s+/g, ' ').trim();
          if (!title) {
            if (val) {
              if (cur) raw.push(cur);
              cur = { name: val, teacher: '', week: '', period: '', classroom: '', classes: '',
                      weekday: ci + 1, weekdayName: WD[ci], periodLabel: rowLabel };
            }
            continue;
          }
          if (!cur) continue;
          if (title === '教师') { cur.teacher = cleanTeacherName(val); cur.teacherTitle = teacherTitle(val); }
          else if (title.indexOf('周次') >= 0) {
            const wm = val.match(/^([^\[\]]*?)\(\s*周\s*\)/);
            cur.week = wm ? wm[1].trim() : val;
            const pm = val.match(/\[([0-9\-]+)\s*节\]/);
            if (pm) {
              /* 只保留首末两节：单节 [01节] → 0101（否则会被当成“第1-2节”画成两节高） */
              var segs = pm[1].split('-').map(function (x) { return ('0' + parseInt(x, 10)).slice(-2); });
              cur.period = segs[0] + segs[segs.length - 1];
            }
          }
          else if (title === '教室') cur.classroom = val;
          else if (/^(课程编号|课程代码|学分|总学时|学时|考核方式|考核性质)$/.test(title)) {
            const field = {'课程编号':'code','课程代码':'code','学分':'credit','总学时':'hours','学时':'hours','考核方式':'examType','考核性质':'examType'}[title];
            cur[field] = val;
          }
          else if (title === '班级') cur.classes = val.replace(/^班级[:：]\s*/, '');
        }
        if (cur) raw.push(cur);
      }
    }
  }
  /* 只拆明确的班级或分组后缀，保留课程名里的括号。 */
  const seen = {}; let out = [];
  raw.forEach(c => {
    /* 学时/实验这类纯备注行不是课程（如“(讲课:51)”“实验:34”），丢掉。
       以前用 `^(讲课|实验|…)` 裸前缀匹配，把“实验心理学”这种以“实验”开头的正式课程也一起丢了。 */
    if (/^[(（].*[:：].*[)）]$/.test(c.name) || /^(讲课|实践|实验|上机|学时|周学时)\s*[:：]\s*[\d,，\s]+$/.test(c.name)) return;
    const split = splitCourseGroup(c.name, c.classes);
    if (split) { c.name = split.name; if (!c.classes) c.classes = split.group; }
    if (!c.name) return;
    const k = [c.name, c.weekday, c.period, c.week, c.classroom, c.teacher].join('|');
    if (seen[k]) return;
    seen[k] = 1; out.push(c);
  });
  /* 跨大节的课在表格里会被切成两格（例如 [05-06节] + [07节]），解析后是两条记录，
     这里把同一门课里“首尾相接”的两段并回一条，避免 3 小节连上的课显示成 2 段 + 1 段。 */
  const mergedCourses = mergeAdjacentPeriods(out);
  /* 同一门课、同一周、同一节次由两位教师合上（如警体课）：并成一门课，
     教师取并集逐行展示，不再拆成两个课程格。不同周的分段授课仍保持独立（teacherPlan）。 */
  var coMap = {}, coOut = [];
  mergedCourses.forEach(function (c) {
    var ck = [c.name, c.weekday, c.period, c.week].join('|');
    var e = coMap[ck];
    if (!e) { coMap[ck] = c; coOut.push(c); return; }
    e.teacher = unionTeachers(e.teacher, c.teacher);
    if (c.classroom && e.classroom !== c.classroom) e.classroom = joinUnique(e.classroom, c.classroom, '，');
    if (c.classes && e.classes !== c.classes) e.classes = joinUnique(e.classes, c.classes, '，');
  });
  /* 同一门课不同周由不同老师上：把同格同名课的其它周次整理成“分段授课”，
     详情弹窗里原本就有这块展示，换到“学期理论课表”后要在这里补回来。 */
  var plans = {};
  out.forEach(function (c) {
    var gk = [c.name, c.weekday, c.period].join('|');
    (plans[gk] || (plans[gk] = [])).push({ weeks: c.week, teacher: c.teacher, room: c.classroom });
  });
  out.forEach(function (c) {
    var g = plans[[c.name, c.weekday, c.period].join('|')] || [];
    if (g.length > 1) c.teacherPlan = g;
  });
  return { courses: coOut, count: coOut.length, source: 'theory' };
}

/* 教师字段带职称（“朱晓杰讲师（高校）”“李娜副教授”），只留姓名 */
function mergeAdjacentPeriods(list) {
  var groups = {};
  list.forEach(function (c) {
    var k = [c.name, c.weekday, c.teacher, c.classroom, c.week, c.classes].join('|');
    (groups[k] || (groups[k] = [])).push(c);
  });
  var merged = [];
  Object.keys(groups).forEach(function (k) {
    var rows = groups[k].sort(function (a, b) { return parseInt(a.period, 10) - parseInt(b.period, 10); });
    var cur = null;
    rows.forEach(function (c) {
      var pm = String(c.period || '').match(/^(\d{2})(\d{2})$/);
      if (!pm) { merged.push(c); return; }
      var first = parseInt(pm[1], 10), last = parseInt(pm[2], 10);
      if (cur && first === cur.last + 1) {
        cur.last = last;
        /* 注意要写到课程对象上（写到 cur 上等于没改，第二段又被丢掉） */
        cur.row.period = ('0' + cur.first).slice(-2) + ('0' + cur.last).slice(-2);
        return;
      }
      cur = {row: c, first: first, last: last};
      merged.push(c);
    });
  });
  return merged;
}
function cleanTeacherName(v) {
  var t = String(v || '').replace(/\s+/g, '').replace(/[,，、;；]+$/, '');
  /* 先去掉尾部的“（高校）（外聘）”这类后缀，再剥职称 */
  t = t.replace(/[（(](高校|外聘|兼职|聘用|校内|校外)[)）]$/, '');
  t = t.replace(/(副教授|讲师|教授|助教|高级实验师|实验师|研究员|高级工程师|工程师)$/, '');
  t = t.replace(/(未知|待定|暂无)/g, '');
  return t;
}
/* 从「李娜副教授」「朱晓杰讲师（高校）」里取出职称。教务系统教师字段本就带职称，
   以前 cleanTeacherName 直接剥掉丢了，这里单独留存供界面显示。 */
function teacherTitle(v) {
  var t = String(v || '').replace(/\s+/g, '').replace(/[（(](高校|外聘|兼职|聘用|校内|校外)[)）]$/, '');
  var m = t.match(/(副教授|讲师|教授|助教|高级实验师|实验师|研究员|高级工程师|工程师)$/);
  return m ? m[1] : '';
}
/* 详情页/列表显示的教师名：有分段授课（teacherPlan）时按当前查看的周次挑出
   真正那一周、那一间教室的老师；只有同时段合上的才并列多位。绝不跨时段合并。 */
function detailTeacherName(c, week) {
  if (!c) return '';
  var w = week || (typeof scheduleWeek === 'function' ? scheduleWeek() : 0);
  if (c.teacherPlan && c.teacherPlan.length && w && typeof weekInRange === 'function') {
    var hit = c.teacherPlan.filter(function (pl) { return weekInRange('第' + (pl.weeks || '') + '周', w); });
    if (hit.length) {
      var rk = (typeof roomKey === 'function') ? roomKey(c.classroom) : '';
      var same = rk ? hit.filter(function (pl) { return roomKey(pl.room) === rk; }) : [];
      var use = same.length ? same : hit, names = [];
      use.forEach(function (pl) {
        String(pl.teacher || '').split(/[、,，;；\/\s]+/).forEach(function (x) { x = x.trim(); if (x && names.indexOf(x) < 0) names.push(x); });
      });
      if (names.length) return names.join('、');
    }
  }
  return (c.teacherAll || c.teacher || '');
}
/* 教师名+职称展示文本：有职称缀在后面（李娜·副教授），没有就只返回名字 */
function teacherWithTitle(c, week) {
  var name = (typeof detailTeacherName === 'function') ? detailTeacherName(c, week) : ((c && (c.teacherAll || c.teacher)) || '');
  var title = c && c.teacherTitle;
  if (title && name && name.indexOf(title) < 0) return name + '·' + title;
  return name;
}
function firstTable(doc) { return doc.querySelector('table'); }
function esc(s) { return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

// ============ 全校教师名单（教师名精确解析依赖） ============
// 真实全校教师名单：优先用缓存，缓存缺失时由 ensureTeacherSet 自动空参预拉一次
var TEACHER_SET = null;
var _teacherSetLoading = false;
/* 低置信拆名计数（#5）：名录已就绪但尾部名字不在名录里、靠 SUR_ALL 兜底拆出的，
   每次 +1。markFullSemester 取走并清零，随结果存进缓存，渲染层按比例挂警告。 */
var _LOWCONF = 0;
function takeLowConf() { var v = _LOWCONF; _LOWCONF = 0; return v; }

function loadTeacherSetFromCache() {
  try {
    var tc = getCache('browse_teacher_' + selectedSemester());
    if (tc && tc.data && Array.isArray(tc.data.teachers) && tc.data.teachers.length) {
      TEACHER_SET = new Set(tc.data.teachers);
    }
  } catch (e) {}
  return TEACHER_SET;
}

// 解析课表前调用：确保教师名单就绪。已就绪/未登录/正在拉取时直接返回，不阻塞已有流程
async function ensureTeacherSet() {
  if (TEACHER_SET) return TEACHER_SET;
  if (loadTeacherSetFromCache()) return TEACHER_SET;
  if (!S.loggedIn || _teacherSetLoading) return null;
  _teacherSetLoading = true;
  try {
    // 空参枚举：教师名留空 + 周次 1~总周数，可一次拿到全校教师课表，表格首列即教师名
    var body = 'xnxqh=' + selectedSemester() + '&kbjcmsid=' + KBJCMSID +
      '&skyx=&jszc=&skjsid=&skjs=&zc1=1&zc2=' + semesterWeekCount() + '&jc1=&jc2=';
    var data = await netList('POST', '/jsxsd/kbcx/kbxx_teacher_ifr', body, 'teacher');
    var list = data && data.teachers;
    if (list && list.length) {
      TEACHER_SET = new Set(list);
      try { setCache('browse_teacher_' + selectedSemester(), data); } catch (e) {}
    }
  } catch (e) {
  } finally {
    _teacherSetLoading = false;
  }
  return TEACHER_SET;
}

// ============ 课表解析 ============
/* 大页面解析要 700~1300ms，整段同步跑会把点击和滑动全堵死。
   每处理若干行就让出一次主线程，UI 事件得以插空处理。 */
function yieldToUI() { return new Promise(function (r) { setTimeout(r, 0); }); }

/* 解析器内部有跨行共享的临时状态，切片让出主线程后别的定时任务可能重入解析，
   把行缓冲搅乱（表现为教师/教室行被当成课名）。这里串行化：同一时刻只跑一个解析。 */
var _PARSE_CHAIN = Promise.resolve();
function parseExclusive(fn) {
  var run = _PARSE_CHAIN.then(fn, fn);
  _PARSE_CHAIN = run.then(function () {}, function () {});
  return run;
}

function parseSchedule(html, type) {
  return parseExclusive(function () { return parseScheduleInner(html, type); });
}

/* ===== kbxx 课表解析（#10 拆分）=====
   原 249 行巨型函数按「取矩阵 / 逐格解析 / 合并去重」拆成三段 + 顶层工具函数。
   纯机械搬移：逻辑逐行未动，5384 条黄金基线护栏盯着。 */

/* SUR_ALL：教师名拆分兜底专用百家姓（仅 matchTeacherFromName 尾兜底用）。
   主判定是全校名录精确匹配；此表只在名录缺位/匹配不上时兜底，命中标低置信。
   ⚠ 与 01-foundation 的 PINYIN_INITIALS（拼音分组专用）角色禁止互换。 */
const SUR_ALL = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳酆鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯昝管卢莫经房裘缪干解应宗丁宣贲邓郁单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁荀羊於惠甄曲家封芮羿储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫宁仇栾暴甘厉戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴郁胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍卻璩桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越夔隆师巩厍聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓';

// 从课程名尾部匹配教师名：优先真实教师名单（最长优先），否则百家姓兜底
function matchTeacherFromName(name) {
  if (TEACHER_SET) {
    for (var ln = Math.min(4, name.length); ln >= 2; ln--) {
      var tail = name.slice(-ln);
      if (TEACHER_SET.has(tail) && name.length - ln >= 2) return tail;
    }
  }
  for (var tn = 3; tn >= 2; tn--) {
    var tail2 = name.slice(-tn);
    if (/^[\u4e00-\u9fa5]{2,3}$/.test(tail2) && SUR_ALL.indexOf(tail2.charAt(0)) >= 0 && name.length - tn >= 2) {
      if (TEACHER_SET) _LOWCONF++;   /* 名录在场却匹配不上，兜底拆名 = 低置信 */
      return tail2;
    }
  }
  return '';
}

/* 课表查询接口（kbxx_*_ifr）里每个课程是独立的 div.kbcontent1，
   块内用 <br> 分行。外层 <nobr> 会让 innerText 丢掉换行，把
   「课程名/班级/教师/周次/教室」粘成一串，所以必须按块 + 按 <br> 取行。 */
function brLines(el) {
  var out = [], cur = '';
  (function walk(node) {
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n.nodeType === 3) { cur += n.nodeValue; continue; }
      if (n.nodeType !== 1) continue;
      var tag = n.tagName.toLowerCase();
      if (tag === 'br') { out.push(cur); cur = ''; continue; }
      if (tag === 'script' || tag === 'style') continue;
      walk(n);
    }
  })(el);
  out.push(cur);
  /* 源码文本节点里还夹杂真实换行（<br> 之外），一并当行分隔处理 */
  var flat = [];
  out.forEach(function (s) {
    String(s).split(/\r?\n/).forEach(function (x) {
      var v = String(x).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
      if (v) flat.push(v);
    });
  });
  return flat;
}
function blocksOf(td) {
  var bs = td.querySelectorAll('div.kbcontent1, div.kbcontent');
  if (bs.length) return Array.prototype.map.call(bs, brLines);
  return [brLines(td)];
}
function looksWeek(L) {
  if (!/周/.test(L) || L.length > 26) return false;
  return /^[（(]?\s*[\d０-９,，、\-—~～至\/]+\s*[)）]?/.test(L);
}
function looksRoom(L) {
  if (/周/.test(L)) return false;
  /* 纯括号行是课程简称/分组（如 (26A法学一)），不是教室 */
  if (/^[（(].*[)）]$/.test(L) && !/楼|馆|教室|实验室|机房|操场|场地|基地/.test(L)) return false;
  if (/楼|馆|教室|实验室|机房|操场|场地|场馆|基地|中心|室|厅/.test(L)) return true;
  /* 「语五（4-310）」「语音三室(C4)」「多功能室（3C1）」这类语音室/多功能室 */
  if (/[（(][\dA-Z]+[\-－][\dA-Z]+[)）]/.test(L)) return true;
  /* 教室编码：2-301 / y-108 / 3C5 / 4-303（25信息安全班） */
  if (/^[（(]?[A-Za-z]{0,2}\d{1,2}(?:[-－]|[A-Za-z])\d*/.test(L)) return true;
  /* 「2026级法学班（一、二区队）」这类以年份开头的班级名，不能当成教室 */
  if (/班|级|队|专业|学院|系/.test(L)) return false;
  return /^[（(]?[\dA-Za-z一二三四五六七八九十]/.test(L);
}
function looksClass(L) {
  if (looksRoom(L)) return false;
  /* 纯括号行是课程分组标记（如 (改革开放史2班)），不是班级 */
  if (/^[（(].*[)）]$/.test(L)) return false;
  /* 班级行有明确形态：…班23 / …队 / 2026级… / …（一、二区队）；
     不能只因子串含「专业」就把「专业外语」这类课程名当班级 */
  if (/(?:班|队)\s*\d{0,6}$/.test(L)) return true;
  if (/^\d{4}级/.test(L)) return true;
  if (/（[一二三四五六七八九十、]+区队）$/.test(L)) return true;
  return false;
}
function looksTeacher(L) {
  var t = String(L).replace(/^教师\s*[:：]?\s*/, '').trim();
  if (!t || t.length > 24) return false;
  if (isTeacherLine(t)) return true;
  if (TEACHER_SET && TEACHER_SET.has(t)) return true;
  if (!/^[\u4e00-\u9fa5·]{2,4}$/.test(t)) return false;
  /* 首字是常见姓氏只是弱信号，不能单独定教师：
     「经济法」的「经」就在百家姓里，会整门课被当成教师、教师名反过来被当成课程名。
     姓氏兜底交给调用点的位置判断（后一行是周次/教室/班级才算教师）。 */
  return false;
}

/* 段1：取矩阵——DOM 解析 + 表头偏移判定 */
async function kbMatrix(html) {
  /* DOMParser 解 2MB 页面要 700ms 且无法切片：先让出一次，
     让加载动画画出来、排队的点击先处理掉，再进这段长活。 */
  await yieldToUI();
  const doc = parseHTML(html);
  const table = firstTable(doc);
  if (!table) return {courses: [], error: '未找到课表'};
  const rows = table.querySelectorAll('tr');
  if (rows.length < 2) return {courses: [], error: '课表为空'};
  let start = 1;
  if (rows.length > 1) {
    const c2 = rows[1].querySelectorAll('td, th');
    let allP = true;
    for (let i = 1; i < c2.length; i++) { if (!/^\d{2,4}$/.test(c2[i].textContent.trim())) { allP = false; break; } }
    if (allP) start = 2;
  }
  return {rows: rows, start: start};
}

/* 段2：逐格解析——每 40 行让出一次主线程 */
async function parseKbRows(rows, start, type) {
  const courses = [];
  for (let ri = start; ri < rows.length; ri++) {
    if ((ri - start) % 40 === 39) await yieldToUI();
    const cells = rows[ri].querySelectorAll('td');
    if (!cells.length) continue;
    const rowName = txtOf(cells[0]);
    if (!rowName || rowName === '\u00a0') continue;
    for (let ci = 1; ci < cells.length; ci++) {
      const dayIdx = Math.floor((ci - 1) / 7);
      const perIdx = (ci - 1) % 7;
      if (dayIdx >= 7) continue;
      var blocks = blocksOf(cells[ci]);
      for (var bi = 0; bi < blocks.length; bi++) {
        var lines = [];
        blocks[bi].forEach(function (L) {
          /* 周次黏在教师行尾（「任莉桃 (1-17周)」）：整行既不匹配教师也不匹配周次，
             会把首行课名顶进教师位造成串台。先把周次后缀拆成独立行。 */
          var mw = String(L).match(/^(.{1,24}?)\s*[（(]([\d,，、\-—~～至\s]+周)[)）]$/);
          if (mw && /^[\u4e00-\u9fa5·、]+$/.test(mw[1].trim())) {
            lines.push(mw[1].trim()); lines.push('(' + mw[2].trim() + ')'); return;
          }
          /* 有些块的课程名和班级挤在同一行（「改革开放史 涉外法治班24」），先拆开 */
          var m = String(L).match(/^(.{2,}?)\s+((?:\S{2,}?)(?:班|级|队)\s*\d{0,6})$/);
          if (m) { lines.push(m[1].trim()); lines.push(m[2].trim()); }
          else lines.push(L);
        });
        if (!lines.length) continue;
        var pd = PERIODS[perIdx] || {n: '', l: ''};
        var c = {name: '', teacher: '', classroom: '', classes: '', week: '',
                 weekday: dayIdx + 1, weekdayName: WEEKDAYS[dayIdx],
                 period: pd.n, periodLabel: pd.l};
        var nameParts = [];
        for (var li = 0; li < lines.length; li++) {
          var L = lines[li];
          if (!c.week && looksWeek(L)) { c.week = L.replace(/^[（(]|[)）]$/g, '').trim(); continue; }
          if (!c.classroom && looksRoom(L)) { c.classroom = L; continue; }
          if (!c.classes && looksClass(L)) { c.classes = L; continue; }
          if (!c.teacher && looksTeacher(L)) { c.teacher = normTeachers(L); continue; }
          /* 2~4 字的中文行靠位置判断是不是教师：后一行是周次/教室/班级，
             或本块已经有课程名（肖/闫/代这类姓氏表覆盖不到的教师名）。
             位置条件必不可少——否则「经济法」这种首字恰是姓氏的课程名会被当教师。 */
          if (!c.teacher && nameParts.length && /^[\u4e00-\u9fa5·]{2,4}$/.test(L)) {
            var nx = lines.slice(li + 1).find(function (x) { return !!x; });
            if (!nx || looksWeek(nx) || looksRoom(nx) || looksClass(nx)) {
              c.teacher = normTeachers(L); continue;
            }
          }
          /* 其余都算课程名（含被拆成多行的长课程名、括号简称） */
          nameParts.push(L);
        }
        if (nameParts.length) c.name = nameParts.join(' ');
        /* 课程名尾部还黏着班级（「刑事技术学 侦查学二班25」）时拆出来 */
        if (!c.classes && c.name) {
          var mc = c.name.match(/^(.{2,}?)\s+([\u4e00-\u9fa5]{2,}?(?:班|级|队)\s*\d{0,6})$/);
          if (mc) { c.name = mc[1].trim(); c.classes = mc[2].trim(); }
        }
        /* 有的块首行放的是班级（该格课程名缺失），别把它当课程名 */
        if (c.name && (/^\d{4}级/.test(c.name) || /（[一二三四五六七八九十、]+区队）$/.test(c.name)) && c.teacher) {
          if (!c.classes) c.classes = c.name;
          c.name = '';
        }
        /* 课程名里黏着教师名（如「马克思主义基本原理闫淑珊」）时拆出来 */
        if (!c.teacher && c.name && c.name.length >= 4) {
          var tn2 = matchTeacherFromName(c.name);
          if (tn2) { c.teacher = tn2; c.name = c.name.slice(0, c.name.length - tn2.length).trim(); }
        }
        if (type === 'teacher') c.teacher = rowName;
        else if (type === 'class') c.classes = rowName;
        else if (type === 'course') c.name = rowName;
        else if (type === 'classroom') c.classroom = rowName;
        if (c.name || c.teacher) courses.push(c);
      }
    }
  }
  return courses;
}

/* 段3a：去重 + 班级列教师修正 */
function dedupeKbCourses(courses) {
  // 过滤伪条目：课表格子偶发把"教室名"当作独立课程重复渲染（name===classroom），并按 星期+时段+课程 去重
  const uniq = [];
  const seenK = new Set();
  for (const c of courses) {
    if (c.name && c.classroom && c.name === c.classroom) continue;
    /* 去重键带上周次：教务把一个格子拆成多段周次（如「(16-17周)」+「(6-15周)」），
       两段内容除周次外完全相同，以前的键会把后一段当重复丢掉，导致该课在大部分周次里消失 */
    const k = c.weekday + '|' + (c.period || c.periodLabel || '') + '|' + c.name + '|' + (c.teacher || '') + '|' + (c.classes || '') + '|' + (c.classroom || '') + '|' + (c.week || '');
    if (seenK.has(k)) continue;
    seenK.add(k); uniq.push(c);
  }
  // 修正：课程课表的班级列偶发把教师名塞进班级，或教师名没被识别
  uniq.forEach(function (c) {
    if (!c.teacher && c.classes) {
      var t = String(c.classes).trim();
      // 单元格里「班级」和「教师」粘成一行（如 矫正教育一班26闵奎元），拆出末尾的教师名
      var m = t.match(/^(.*?(?:班|级|队)\s*\d{0,6})\s*([\u4e00-\u9fa5·]{2,4})$/);
      if (m) { c.classes = m[1]; c.teacher = m[2]; return; }
      if (TEACHER_SET && TEACHER_SET.has(t)) { c.teacher = t; c.classes = ''; return; }
      if (/^[\u4e00-\u9fa5·]{2,4}$/.test(t)) { c.teacher = t; c.classes = ''; }
    }
  });
  return uniq;
}

  /* 交叉补齐：同一门课/同一位教师只要在别的块里解析完整，就用来补缺失字段 */
  function fillMissingFields(list) {
    var teacherByName = {}, nameByTeacherClass = {}, nameByTeacherRoom = {};
    list.forEach(function (c) {
      if (c.name && c.teacher) {
        var k1 = c.name + '|' + (c.classes || '');
        if (!teacherByName[k1]) teacherByName[k1] = c.teacher;
        var base1 = String(c.name).replace(/\s*[（(][^)）]*[)）]\s*$/g, '').trim();
        var k1b = base1 + '|' + (c.classes || '');
        if (!teacherByName[k1b]) teacherByName[k1b] = c.teacher;
        var k2 = c.teacher + '|' + (c.classes || '');
        if (!nameByTeacherClass[k2]) nameByTeacherClass[k2] = c.name;
        var k3 = c.teacher + '|' + (c.classroom || '');
        if (!nameByTeacherRoom[k3]) nameByTeacherRoom[k3] = c.name;
      }
    });
    list.forEach(function (c) {
      if (!c.teacher && c.name) {
        var k1 = c.name + '|' + (c.classes || '');
        if (teacherByName[k1]) c.teacher = teacherByName[k1];
        else {
          /* 同名课程的括号分组（大学英语(一) vs 大学英语(一) (26A法学一)）也参与补齐 */
          var base = String(c.name).replace(/\s*[（(][^)）]*[)）]\s*$/g, '').trim();
          var k1b = base + '|' + (c.classes || '');
          if (teacherByName[k1b]) c.teacher = teacherByName[k1b];
        }
      }
      if (!c.name && c.teacher) {
        var k2 = c.teacher + '|' + (c.classes || '');
        var k3 = c.teacher + '|' + (c.classroom || '');
        c.name = nameByTeacherClass[k2] || nameByTeacherRoom[k3] || '';
      }
      if (!c.name) c.name = '';
      if (!c.teacher) c.teacher = '';
    });
}

async function parseScheduleInner(html, type) {
  _LOWCONF = 0;
  const m = await kbMatrix(html);
  if (m.error) return {courses: [], error: m.error};
  // 真实全校教师名单（有缓存时用于精确匹配教师名，比百家姓更准）
  if (!TEACHER_SET) loadTeacherSetFromCache();
  const courses = await parseKbRows(m.rows, m.start, type);
  const uniq = dedupeKbCourses(courses);
  fillMissingFields(uniq);
  var merged = mergeSameCourse(uniq, type);
  return {courses: merged, count: merged.length};
}

/* 同周同格双教师合上（警体课等）并成一門：教师并集逐行显示。
   bySpan=true 时忽略周次串、只按 课名+星期+节次跨度 合并（用于按周过滤后的网格）。 */
function coalesceCoTeachers(list, bySpan) {
  var map = new Map(), out = [];
  (list || []).forEach(function (c) {
    if (!c || !c.name) { out.push(c); return; }
    var span = bySpan ? courseSpan(c) : null;
    var k = bySpan
      ? [c.name, c.weekday, span ? span.s + '-' + span.e : (c.period || ''), (c.classes || ''), (c.classroom || '')].join('|')
      : [c.name, c.weekday, (c.period || c.periodLabel || ''), (c.week || ''), (c.classes || ''), (c.classroom || '')].join('|');
    var first = map.get(k);
    if (!first) {
      map.set(k, {index:out.length, original:c});
      out.push(c);
      return;
    }
    // 只有发生合并时才复制，避免预览周把合上的教师写回其他周。
    var e = out[first.index];
    if (e === first.original) e = out[first.index] = Object.assign({}, e);
    e.teacher = unionTeachers(e.teacher, c.teacher);
    if (c.teacherAll) e.teacherAll = unionTeachers(e.teacherAll, c.teacherAll);
    if (c.classroom && e.classroom !== c.classroom) e.classroom = joinUnique(e.classroom, c.classroom, '，');
    if (c.classes && e.classes !== c.classes) e.classes = joinUnique(e.classes, c.classes, '，');
  });
  return out;
}
// 合并同一时段同名课程（不同周由不同老师上）：教师取并集、周次拼接、教室去重
function unionTeachers(a, b) {
  var arr = [];
  [a, b].forEach(function(src){
    if (!src) return;
    String(src).split(/[、,，;；\/\s]+/).forEach(function(x){
      x = x.trim();
      if (x && arr.indexOf(x) < 0) arr.push(x);
    });
  });
  return arr.join('、');
}
/* 拼接两个同分隔符字段并去重（教室/周次重复堆叠会让字段看起来像解析错误） */
function joinUnique(a, b, sep) {
  var arr = [];
  [a, b].forEach(function (src) {
    if (!src) return;
    String(src).split(sep).forEach(function (x) {
      x = x.trim();
      if (x && arr.indexOf(x) < 0) arr.push(x);
    });
  });
  return arr.join(sep);
}
function mergeSameCourse(list, type) {
  var map = {}, out = [];
  /* 班级课表会把多个班的同名课混在一起；键里带上班级，才能一格多班各自可见。
     教室/教师/课程课表同理：不同教室、不同班的同名课是并存条目，
     键里不带它们会把 3-405 的课并进 3-205、把别的班的周次拼进来 */
  var splitByClass = (type === 'class' || type === 'classroom' || type === 'teacher' || type === 'course');
  (list || []).forEach(function(c){
    var k = c.weekday + '|' + (c.period || c.periodLabel || '') + '|' + c.name
          + (splitByClass ? '|' + (c.classes || '') + '|' + (c.classroom || '') : '');
    var e = map[k];
    if (!e) {
      map[k] = c; out.push(c);
      /* 记录每个原始分段（周次/教师/教室/班级），供「分段授课」与按周取教师用 */
      c._segs = [{ week: c.week || '', teacher: c.teacher || '', room: c.classroom || '', classes: c.classes || '' }];
      return;
    }
    e._segs.push({ week: c.week || '', teacher: c.teacher || '', room: c.classroom || '', classes: c.classes || '' });
    /* 多位教师共同授课的判定必须苛刻：周次、教室、班级完全相同才算合上，
       才把教师并进 teacherAll。不同周 / 不同教室的同名课是分段或并存，绝不能合并教师。 */
    var sameTime = (e._segs[0].week === (c.week || ''))
      && (e._segs[0].room === (c.classroom || ''))
      && (e._segs[0].classes === (c.classes || ''));
    if (sameTime) e.teacherAll = unionTeachers(e.teacherAll || e.teacher, c.teacher);
    if (c.classes) e.classes = e.classes ? joinUnique(e.classes, c.classes, '，') : c.classes;
    if (c.week && e.week !== c.week) e.week = e.week ? joinUnique(e.week, c.week, '，') : c.week;
    if (!e.classroom && c.classroom) e.classroom = c.classroom;
    else if (c.classroom && e.classroom && c.classroom !== e.classroom) e.classroom = joinUnique(e.classroom, c.classroom, '，');
  });
  /* 分段授课：同一格同名课跨多个周次段时，整理成 teacherPlan（详情里逐段列出教师/教室）。
     不再按课程名跨时段汇总教师——那会把别的时段、别的教室的老师错误并进详情页。 */
  out.forEach(function(c){
    var segs = c._segs || []; delete c._segs;
    if (segs.length > 1) {
      var weeks = segs.map(function(s){ return s.week; }).filter(function(v,i,a){ return a.indexOf(v) === i; });
      if (weeks.length > 1) {
        c.teacherPlan = segs.map(function(s){ return { weeks: s.week, teacher: s.teacher, room: s.room }; });
      }
    }
  });
  return out;
}

// 取元素可见文本：innerText 会把 <br>/块级元素转成换行，textContent 会把它们粘在一起
function txtOf(el) {
  if (!el) return '';
  var t = '';
  try { t = el.innerText || ''; } catch(e) { t = ''; }
  if (!t) t = el.textContent || '';
  return t.replace(/\r/g, '\n').replace(/[ \t\u00a0]+/g, ' ').trim();
}

// 一行里可能是「张伟」「张伟、李娜」「张伟 李娜」这种多教师写法
function isTeacherLine(line) {
  if (!line) return false;
  var t = String(line).replace(/^教师\s*[:：]?\s*/, '').trim();
  if (!t || t.length > 24) return false;
  var parts = t.split(/[、,，;；\/\|\s]+/).filter(function(x){ return x; });
  if (parts.length < 2 || parts.length > 6) return false;
  for (var i = 0; i < parts.length; i++) {
    if (!/^[\u4e00-\u9fa5·]{2,4}$/.test(parts[i])) return false;
  }
  return true;
}

// 教师名归一：支持一格多教师（顿号/逗号/斜杠/空格分隔），去重后统一用「、」连接

// 教师名单缓存（全校教师）与「张伟李娜」这种粘在一起的拆分
var _TSET = null;
function teacherSet() {
  if (_TSET !== null) return _TSET;
  try {
    var tc = getCache('browse_teacher');
    if (tc && tc.data && Array.isArray(tc.data.teachers) && tc.data.teachers.length) _TSET = new Set(tc.data.teachers);
    else _TSET = false;
  } catch(e) { _TSET = false; }
  return _TSET;
}
var SUR2 = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯昝管卢莫经房裘缪干解应宗丁宣贲邓郁单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁荀羊於惠甄曲家封芮羿储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫宁仇栾暴甘厉戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍卻璩桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越夔隆师巩厍聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓';
function splitNameRun(run) {
  if (!run) return null;
  run = String(run).replace(/\s+/g, '');
  if (run.length < 4 || !/^[\u4e00-\u9fa5·]+$/.test(run)) return null;
  var set = teacherSet(), out = [], i = 0, j;
  if (set) {
    while (i < run.length) {
      var hit = '';
      for (var ln = Math.min(4, run.length - i); ln >= 2; ln--) {
        if (set.has(run.substr(i, ln))) { hit = run.substr(i, ln); break; }
      }
      if (!hit) return null;
      out.push(hit); i += hit.length;
    }
    return out.length > 1 ? out : null;
  }
  // 没有教师名单时的兜底：回溯切分，每段 2~3 字且以常见姓氏开头
  function cut(pos, acc) {
    if (pos === run.length) return acc.length > 1 ? acc : null;
    for (var ln = 3; ln >= 2; ln--) {
      if (pos + ln > run.length) continue;
      var seg = run.substr(pos, ln);
      if (SUR2.indexOf(seg.charAt(0)) < 0) continue;
      var r = cut(pos + ln, acc.concat([seg]));
      if (r) return r;
    }
    return null;
  }
  return cut(0, []);
}

function normTeachers(raw) {
  if (!raw) return '';
  var arr = String(raw).split(/[、,，;；\/\|]+|\s{1,}/).map(function(x){ return x.trim(); }).filter(function(x){
    return x && x.length <= 6 && /^[\u4e00-\u9fa5·]+$/.test(x);
  });
  var out = [];
  for (var i = 0; i < arr.length; i++) {
    var tokens = splitNameRun(arr[i]) || [arr[i]];
    for (var t = 0; t < tokens.length; t++) { if (out.indexOf(tokens[t]) < 0) out.push(tokens[t]); }
  }
  return out.length ? out.join('、') : String(raw).trim();
}

// 跨周教师并集：同一门课不同周可能换老师，把其它周缓存里的教师也并进来
function teacherUnionAcrossWeeks(name, baseTeacher) {
  var out = [];
  function add(src) {
    if (!src) return;
    String(src).split(/[、,，;；\/\s.。]+/).forEach(function (x) {
      x = x.trim();
      if (x && /^[\u4e00-\u9fa5·]{2,4}$/.test(x) && out.indexOf(x) < 0) out.push(x);
    });
  }
  add(baseTeacher);
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k || k.indexOf(CK + 'self_') !== 0) continue;
      var obj = JSON.parse(localStorage.getItem(k) || 'null');
      var list = obj && obj.data && obj.data.courses;
      if (!Array.isArray(list)) continue;
      for (var j = 0; j < list.length; j++) {
        if (list[j] && list[j].name === name) add(list[j].teacher);
      }
    }
  } catch (e) {}
  return out.join('、');
}

// 个人课表
function parseSelfSchedule(html, weekday, week) {
  const doc = parseHTML(html);
  const table = firstTable(doc);
  if (!table) return {courses: [], error: '未找到课表'};
  const rows = table.querySelectorAll('tr');
  const courses = [];
  for (const row of rows) {
    const cells = row.querySelectorAll('td');
    if (!cells.length) continue;
    const label = cells[0].textContent.trim();
    if (label.includes('备注') || label.includes('说明')) continue;
    for (let ci = 1; ci < cells.length && ci <= 7; ci++) {
      const items = cells[ci].querySelectorAll('div.item-box');
      for (const item of items) {
        const p = item.querySelector('p');
        if (!p) continue;
        const c = {
          name: txtOf(p), weekday: ci, weekdayName: WEEKDAYS[ci-1],
          teacher: '', classroom: '', week: week ? '第'+week+'周' : '', periodLabel: label,
        };
        (function(){
          var ts = [];
          item.querySelectorAll('p').forEach(function(pp){
            var t = txtOf(pp);
            if (t.indexOf('教师') === 0) {
              var v = t.replace(/^教师\s*[:：]\s*/,'').replace(/[.,，。]$/,'').trim();
              if (v) ts.push(v);
            }
          });
          c.teacher = normTeachers(ts.join('、'));
        })();
        // 节次提取：优先 .tch-name span（含"节"文本，如 "01~02~03节"）；其次 span.text；否则回退行label
        let nums = [];
        item.querySelectorAll('.tch-name span').forEach(s => {
          const t = s.textContent.trim();
          if (t.indexOf('节') >= 0) nums = t.match(/\d{2}/g) || [];
        });
        if (!nums.length) {
          const sp = item.querySelector('span.text');
          if (sp) nums = sp.textContent.trim().match(/\d{2}/g) || [];
        }
        if (nums.length >= 2) {
          const s = parseInt(nums[0], 10), e = parseInt(nums[nums.length - 1], 10);
          c.period = (s < 10 ? '0' + s : '' + s) + (e < 10 ? '0' + e : '' + e);
          c.periodLabel = '第' + s + '-' + e + '节';
        }
        const img1 = item.querySelector('img[src*="item1"]');
        if (img1 && img1.parentElement) c.classroom = img1.parentElement.textContent.trim();
        // 周次：详情中 img[item3] 所在 span 的 "第X周"（课程实际授课周次，非查询参数）
        const img3 = item.querySelector('img[src*="item3"]');
        if (img3 && img3.parentElement) {
          const m = img3.parentElement.textContent.match(/第\s*(\d+)\s*周/);
          if (m) c.week = '第' + m[1] + '周';
        }
        // 教师：item-box 未取到时，从前置 span.box 短名视图取
        if (!c.teacher) {
          const box = item.previousElementSibling;
          if (box) {
            var ts2 = [];
            box.querySelectorAll('p').forEach(function(pp){
              var t = txtOf(pp);
              if (t.indexOf('教师') >= 0) {
                var v = t.replace(/^教师\s*[:：]\s*/, '').replace(/[.,，。]+$/, '').trim();
                if (v) ts2.push(v);
              }
            });
            c.teacher = normTeachers(ts2.join('、'));
          }
        }
        courses.push(c);
      }
    }
  }
  const seen = new Set();
  const uniq = courses.filter(c => {
    const k = c.weekday + '|' + c.name + '|' + c.teacher + '|' + c.classroom + '|' + (c.period || c.periodLabel || '');
    if (seen.has(k)) return false; seen.add(k); return true;
  });
  const mergedSelf = mergeSameCourse(uniq);
  mergedSelf.forEach(function (c) { if (c.name) c.teacherAll = teacherUnionAcrossWeeks(c.name, unionTeachers(c.teacher, c.teacherAll)); });
  const wd = parseInt(weekday);
  const outSelf = wd ? mergedSelf.filter(c => c.weekday === wd) : mergedSelf;
  return {courses: outSelf, count: outSelf.length};
}

// 成绩
function parseScore(html) {
  const doc = parseHTML(html);
  const table = firstTable(doc);
  if (!table) return {courses: [], error: '未找到成绩'};
  const rows = table.querySelectorAll('tr');
  if (rows.length < 2) return {courses: [], error: '无成绩数据'};
  const headers = [];
  rows[0].querySelectorAll('th, td').forEach(h => headers.push(h.textContent.trim()));
  const courses = [];
  for (let ri = 1; ri < rows.length; ri++) {
    const cells = rows[ri].querySelectorAll('td');
    if (!cells.length || !cells[0].textContent.trim()) continue;
    const row = {};
    headers.forEach((h, i) => { if (cells[i]) row[h] = cells[i].textContent.trim(); });
    if (row['序号'] === '未查询到数据') continue;
    var gpaRaw = row['绩点'];
    courses.push({
      semester: row['开课学期']||'', name: row['课程名称']||'', grade: row['成绩']||'',
      credit: parseFloat(row['学分'])||0, gpa: (gpaRaw !== undefined && gpaRaw !== '' && !isNaN(parseFloat(gpaRaw))) ? parseFloat(gpaRaw) : null,
      examType: row['考核方式'] || row['考核性质'] || '', courseNature: row['课程性质']||'',
      code: row['课程编号'] || row['课程代码'] || '',
      hours: row['总学时'] || row['学时'] || '',
      examNature: row['考试性质'] || '', retakeSemester: row['补重学期'] || '',
      gradeFlag: row['成绩标识'] || '', courseAttr: row['课程属性'] || ''
    });
  }
  return {courses, count: courses.length};
}

// GPA
const GP = {'优秀':4.5,'优':4.5,'良好':3.5,'良':3.5,'中等':2.5,'中':2.5,'及格':1.5,'合格':1.5,'通过':1.5,'不及格':0,'不合格':0,'未通过':0};
function grade2pt(g) {
  if (!g) return 0; g = String(g).trim();
  if (g in GP) return GP[g];
  const s = parseFloat(g); if (isNaN(s)) return 0;
  if (s>=90) return 4.0; if (s>=85) return 3.7; if (s>=82) return 3.3;
  if (s>=78) return 3.0; if (s>=75) return 2.7; if (s>=72) return 2.3;
  if (s>=68) return 2.0; if (s>=64) return 1.5; if (s>=60) return 1.0;
  return 0;
}
function isPass(g) {
  g = String(g).trim();
  if (g in {'不及格':1,'不合格':1,'未通过':1}) return false;
  const s = parseFloat(g); return isNaN(s) ? true : s >= 60;
}
/* 缓考/缺考/免修这些行留档展示，但不参与成绩认定：成绩栏常是 0，不能拿来当"最后一次成绩" */
function scoreSkipRow(c) {
  var f = String((c && c.gradeFlag) || '').trim();
  return /缓考|缺考|免修|作弊|违纪/.test(f);
}
function scoreRankVal(g) { var n = parseFloat(String(g == null ? '' : g).trim()); return isNaN(n) ? -1 : n; }
/* 两次成绩谁更"好"：先比绩点档，再比分数（41 与 45 同为 0 绩点，取 45），同分取靠后录入的那次 */
function scoreBetter(cur, cand) {
  if (!cur) return cand;
  if (!cand) return cur;
  var pa = grade2pt(cur.grade), pb = grade2pt(cand.grade);
  if (pb !== pa) return pb > pa ? cand : cur;
  var na = scoreRankVal(cur.grade), nb = scoreRankVal(cand.grade);
  if (nb !== na) return nb > na ? cand : cur;
  return cand;
}
/* 同一门课多次考试（正常考 / 补考 / 重修）算一门：
   final = 最后一次及格；都不过就是最后一次有效成绩（跳过缓考/缺考留档行） */
function scoreUniqueCourses(courses) {
  var map = {}, out = [];
  (courses || []).forEach(function (c, i) {
    var code = String(c.code || '').trim();
    var key = code ? ('c:' + code) : ('n:' + String(c.name || '').replace(/\s+/g, ''));
    if (!map[key]) { map[key] = { key: key, name: c.name || '', code: code, attempts: [] }; out.push(map[key]); }
    map[key].attempts.push({ c: c, i: i });
  });
  out.forEach(function (g) {
    var valid = g.attempts.filter(function (a) { return !scoreSkipRow(a.c); });
    var pool = valid.length ? valid : g.attempts;
    /* 认定成绩取最高一次（同分取靠后那行）——与教务 xsfs=max 的显示口径一致，
       否则 45→41（补考更低）这种会把页面上的成绩改成 41 */
    var best = null;
    pool.forEach(function (a) { best = scoreBetter(best, a) || best; });
    g.final = (best || pool[0] || {}).c || {};
    g.fail = !isPass(g.final.grade);
    g.count = g.attempts.length;
  });
  return out;
}
function calcGPA(scoreData) {
  let tc=0, tp=0, ts=0, sc=0, pc=0, failed=[];
  /* 多次考试的课只算一门，否则学分和绩点会被重复计 */
  for (const g of scoreUniqueCourses(scoreData.courses)) {
    const c = g.final;
    const cr = c.credit||0, pt = grade2pt(c.grade);
    tc += cr; tp += pt*cr;
    if (isPass(c.grade)) pc += cr;
    const s = parseFloat(c.grade);
    if (!isNaN(s)) { ts += s*cr; sc += cr; }
    if (!isPass(c.grade)) failed.push(c);
  }
  return {
    gpa: tc ? Math.round(tp/tc*100)/100 : 0,
    weightedAvg: sc ? Math.round(ts/sc*10)/10 : null,
    totalCredits: Math.round(tc*10)/10, passedCredits: Math.round(pc*10)/10,
    failedCount: failed.length, failedCourses: failed,
  };
}

// 列表
/* ===== 闪电：名录快路径 =====
   全校名录只要每行第一个 <td> 里的名字，而 3MB 页面里 99% 的字节是课表格子。
   实测（Chromium CPU×4）DOMParser 建整棵 DOM 要 190ms，行循环只要 0.5~5ms。
   所以这里不建 DOM，直接按标签扫名字；结构一旦不规整就退回 DOM 路径。
   必须保持同步函数：parseList 改 async 会产生「教师+教室被当成课名」的脏数据（已两次验证）。 */
/* 中文排序器：Intl 首次构造要 ~50ms（Chromium CPU×4 实测），
   以前这笔钱正好花在用户点开名录的那一下。这里缓存实例，并在空闲时先预热。 */
var _ZH_COLLATOR = null;
function zhCompare(a, b) {
  if (!_ZH_COLLATOR) { try { _ZH_COLLATOR = new Intl.Collator('zh-CN'); } catch (e) { return a.localeCompare(b, 'zh-CN'); } }
  return _ZH_COLLATOR.compare(a, b);
}
function warmZhCollator() { try { zhCompare('张', '李'); zhCompare('安', '白'); } catch (e) {} }

/* ==== 班级名自然排序 ====
   原来按拼音排，「侦察一班」的一 = yi，会排到「侦察五班」的五 = wu 后面，
   真机看到的顺序就是 二、三、四、五、一。这里把中文数字和阿拉伯数字都按数值比，
   其余文字仍按拼音。 */
var _CN_NUM = { '零':0, '〇':0, '一':1, '二':2, '两':2, '三':3, '四':4, '五':5, '六':6, '七':7, '八':8, '九':9 };
function _cnIsNum(ch) { return _CN_NUM[ch] !== undefined || ch === '十' || ch === '百'; }
function _cnRunValue(run) {
  if (!/[十百]/.test(run)) {
    if (run.length === 1) return _CN_NUM[run];
    var v = 0;                      /* 连写（少见）：按位拼 */
    for (var i = 0; i < run.length; i++) { var d = _CN_NUM[run[i]]; if (d === undefined) return null; v = v * 10 + d; }
    return v;
  }
  var total = 0, cur = 0;
  for (var k = 0; k < run.length; k++) {
    var ch = run[k];
    if (ch === '十') { total += (cur || 1) * 10; cur = 0; }
    else if (ch === '百') { total += (cur || 1) * 100; cur = 0; }
    else { var dd = _CN_NUM[ch]; if (dd === undefined) return null; cur = dd; }
  }
  return total + cur;
}
function nameTokens(name) {
  var out = [], i = 0, n = String(name || '').length, s = String(name || '');
  while (i < n) {
    var ch = s[i], j;
    if (/[0-9]/.test(ch)) {
      for (j = i; j < n && /[0-9]/.test(s[j]); j++) {}
      out.push({ n: parseInt(s.slice(i, j), 10) });
    } else if (_cnIsNum(ch)) {
      for (j = i; j < n && _cnIsNum(s[j]); j++) {}
      var v = _cnRunValue(s.slice(i, j));
      out.push(v === null ? { s: s.slice(i, j) } : { n: v });
    } else {
      for (j = i; j < n && !/[0-9]/.test(s[j]) && !_cnIsNum(s[j]); j++) {}
      out.push({ s: s.slice(i, j) });
    }
    i = j;
  }
  return out;
}
/* 班级年级口径：
   1) 「2026级法学班（…）」这种写法取四位年份的后两位 → 26，不能取前两位（会变成 20，和 2020 级混淆）；
   2) 「法学一班23」这种写法取结尾的两位数字；
   3) 都没有（如「法律硕士（非法学）一班」）归到「其他」。 */
function classGradeOf(n) {
  var s = String(n || '').trim();
  var y = /(20\d{2})级/.exec(s);
  if (y) return y[1].slice(2);
  var t = /(\d{2})\s*$/.exec(s);
  if (t) return t[1];
  return '';
}

function naturalCompare(a, b) {
  var ta = nameTokens(a), tb = nameTokens(b);
  var len = Math.min(ta.length, tb.length);
  for (var i = 0; i < len; i++) {
    var x = ta[i], y = tb[i];
    if (x.n !== undefined && y.n !== undefined) { if (x.n !== y.n) return x.n - y.n; }
    else if (x.n !== undefined) return -1;
    else if (y.n !== undefined) return 1;
    else { var c = zhCompare(x.s, y.s); if (c) return c; }
  }
  return ta.length - tb.length;
}

function decodeEntities(t) {
  if (t.indexOf('&') < 0) return t;
  return t.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, function (m, g) {
    if (g.charAt(0) === '#') {
      var code = (g.charAt(1) === 'x' || g.charAt(1) === 'X')
        ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return (isFinite(code) && code > 0 && code <= 0x10ffff) ? String.fromCodePoint(code) : m;
    }
    var map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
    return Object.prototype.hasOwnProperty.call(map, g) ? map[g] : m;
  });
}
/* 单元格文本 = 去掉标签 + 解实体，等价于 DOM 的 textContent */
function cellText(frag) {
  return decodeEntities(frag.replace(/<[^>]*>/g, '')).trim();
}
/* 机械扫描：只找出「每行第一个 <td> 的原始内容」和「第二行的各格原始内容」。
   不做任何语义判断——过滤、去重、排序、结构组装全在 listFromScan 里，
   这样后台线程（Java / Worker）只需要复刻这一段找标签的动作，语义永远只有一份。
   返回 null = 结构不规整，调用方退回 DOMParser 全量解析。 */
function scanRows(html) {
  if (typeof html !== 'string' || !html) return null;
  var m = /<table[\s>]/i.exec(html);
  if (!m) return null;
  var bodyStart = html.indexOf('>', m.index) + 1;
  if (bodyStart <= 0) return null;
  var close = html.indexOf('</table', bodyStart);
  if (close < 0) return null;
  if (/<table[\s>]/i.test(html.slice(bodyStart, close))) return null;
  var region = html.slice(bodyStart, close);
  if (region.indexOf('<!--') >= 0) return null;

  var rowRe = /<tr[\s>]/gi, starts = [], mm;
  while ((mm = rowRe.exec(region)) !== null) {
    var gt = region.indexOf('>', mm.index);
    if (gt < 0) return null;
    starts.push(gt + 1); rowRe.lastIndex = gt + 1;
  }
  if (starts.length < 2) return null;

  var rows = [];
  for (var i = 0; i < starts.length; i++) {
    var end2 = (i + 1 < starts.length) ? starts[i + 1] : region.length;
    var seg = region.slice(starts[i], end2);
    var o = /<td[\s>]/i.exec(seg);
    if (!o) { rows.push(null); continue; }
    var from = seg.indexOf('>', o.index) + 1;
    if (from <= 0) return null;
    var c = seg.indexOf('</td', from);
    if (c < 0) { rows.push(null); continue; }
    rows.push(seg.slice(from, c));
  }
  var seg1 = region.slice(starts[1], (2 < starts.length) ? starts[2] : region.length);
  var cellRe = /<(td|th)[\s>]/gi, header = [], cm;
  while ((cm = cellRe.exec(seg1)) !== null) {
    var f = seg1.indexOf('>', cm.index) + 1;
    if (f <= 0) { header = null; break; }
    var cl = seg1.indexOf('</' + cm[1].toLowerCase(), f);
    if (cl < 0) { header = null; break; }
    header.push(seg1.slice(f, cl));
    cellRe.lastIndex = cl;
  }
  return { rows: rows, header: header };
}

/* 语义判定：与原 DOM 版 parseList 一字不差的那套规则 */
function listFromScan(scan, type) {
  if (!scan || !scan.rows || scan.rows.length < 2) return null;
  var start = 1;
  if (scan.header) {
    var cells = scan.header.map(cellText);
    var allP = true;
    for (var i = 1; i < cells.length; i++) { if (!/^\d{2,4}$/.test(cells[i])) { allP = false; break; } }
    if (allP) start = 2;
  }
  var names = new Set();
  for (var ri = start; ri < scan.rows.length; ri++) {
    if (scan.rows[ri] === null) continue;
    var n = cellText(scan.rows[ri]);
    if (!n || n === '\u00a0') continue;
    if (type === 'teacher') {
      if (n.length >= 2 && n.length <= 15 && /^[\u4e00-\u9fa5·\s]+$/.test(n)) names.add(n);
    } else if (type === 'class') {
      if (n.length >= 2 && n.length <= 40 && n.indexOf('班') >= 0) names.add(n);
    } else if (type === 'course') {
      if (n.length >= 2 && n.length <= 40 && !/^\d+$/.test(n)) names.add(n);
    } else {
      if (n.length >= 2 && n.length <= 30 && /[\d楼馆室教\-]/.test(n)) names.add(n);
    }
  }
  var arr = Array.from(names).sort(type === 'class' ? naturalCompare : zhCompare);
  if (type === 'teacher') return { teachers: arr };
  if (type === 'class') return { classes: arr.map(function (n) { return { name: n, grade: classGradeOf(n) }; }) };
  if (type === 'course') return { courses: arr };
  return { classrooms: arr };
}

function scanListNames(html, type) {
  return listFromScan(scanRows(html), type);
}

/* 后台线程已经把标签扫完，这里只补语义 */
function parseListFromScan(payload, type) {
  var scan = payload;
  if (typeof payload === 'string') { try { scan = JSON.parse(payload); } catch (e) { return null; } }
  return listFromScan(scan, type);
}

function parseList(html, type) {
  var fast = scanListNames(html, type);
  if (fast) return fast;
  const doc = parseHTML(html);
  const table = firstTable(doc);
  if (!table) return {error: '未找到表格'};
  const rows = table.querySelectorAll('tr');
  if (rows.length < 2) return {error: '数据为空'};
  let start = 1;
  if (rows.length > 1) {
    const c2 = rows[1].querySelectorAll('td, th');
    let allP = true;
    for (let i = 1; i < c2.length; i++) { if (!/^\d{2,4}$/.test(c2[i].textContent.trim())) { allP = false; break; } }
    if (allP) start = 2;
  }
  const names = new Set();
  for (let ri = start; ri < rows.length; ri++) {
    const cell = rows[ri].querySelector('td');
    if (!cell) continue;
    const n = cell.textContent.trim();
    if (!n || n === '\u00a0') continue;
    if (type === 'teacher') {
      if (n.length>=2 && n.length<=15 && /^[\u4e00-\u9fa5·\s]+$/.test(n)) names.add(n);
    } else if (type === 'class') {
      if (n.length>=2 && n.length<=40 && n.includes('班')) names.add(n);
    } else if (type === 'course') {
      if (n.length>=2 && n.length<=40 && !/^\d+$/.test(n)) names.add(n);
    } else {
      if (n.length>=2 && n.length<=30 && /[\d楼馆室教\-]/.test(n)) names.add(n);
    }
  }
  const arr = Array.from(names).sort(type === 'class' ? naturalCompare : function (a, b) { return a.localeCompare(b, 'zh-CN'); });
  if (type === 'teacher') return {teachers: arr};
  if (type === 'class') return {classes: arr.map(n => ({name: n, grade: classGradeOf(n)}))};
  if (type === 'course') return {courses: arr};
  return {classrooms: arr};
}

// 教室名归一：「一教-1-107(矫正教育系机动教室1）」与「1-107(矫正教育系机动教室1）」视为同一间
function roomKey(s) {
  if (!s) return '';
  var t = String(s).replace(/\s+/g, '');
  var m = t.match(/(\d+-\d+[^（(]*)/);
  return m ? m[1] : t;
}

// 「课程课表」接口能列出某门课所有班级/教师/周次；用它补全被服务器截断的教师名

/* ===== 失配检测（#6）=====
   教务改一次 HTML 结构，解析会静默出错——画出一张看着正常实际错位的课表。
   这里对解析产物算空列比例，越阈值就返回原因，渲染层挂「请与教务系统核对」。
   只警告，不自动修。阈值按黄金基线校准（5384 条：teacher 空 0%、week 空 0.15%、
   classroom 空 1.4%、name/period 空 0%），留了一个数量级余量，正常样本零误报。 */
function parseSanity(courses, lowConf) {
  var reasons = [];
  var n = (courses || []).length;
  if (!n) { reasons.push('课表页有表格但一条都没解析出来'); return { ok: false, reasons: reasons }; }
  var noName = 0, noTime = 0, noTeacher = 0, noWeek = 0, noRoom = 0;
  for (var i = 0; i < n; i++) {
    var c = courses[i];
    if (!c.name) noName++;
    if (!(c.weekday > 0) || !(c.period || c.periodLabel)) noTime++;
    if (!c.teacher) noTeacher++;
    if (!c.week) noWeek++;
    if (!c.classroom) noRoom++;
  }
  if (noName / n > 0.02) reasons.push('课程名缺失 ' + noName + '/' + n);
  if (noTime / n > 0.10) reasons.push('星期/节次缺失 ' + noTime + '/' + n);
  if (noTeacher / n > 0.25) reasons.push('教师名缺失 ' + noTeacher + '/' + n);
  if (noWeek / n > 0.25) reasons.push('周次缺失 ' + noWeek + '/' + n);
  if (noRoom / n > 0.40) reasons.push('教室缺失 ' + noRoom + '/' + n);
  if (lowConf && lowConf / n > 0.30) reasons.push('低置信拆名 ' + lowConf + '/' + n + '（教师名靠百家姓兜底拆出，名录匹配不上）');
  return { ok: !reasons.length, reasons: reasons };
}

/* ===== 学习进度：多源课程合并 =====
   教务把课程信息拆在四个页面：
   - xxwcqkOnkctx.do 学习完成情况(体系)：已选课程（含成绩/修读情况）
   - topyfamx 培养方案及完成情况：方案内全部课程（体系/学分/学时/开设学期/完成情况）
   - pyfa_query 执行计划：逐学期开课安排（考核方式/开课单位/开课学期）
   - jhcjdy_add_right 计划成绩对应申请：逐学期计划成绩课程
   统一以「课程编号」为键合并，各自多出来的字段只补缺，不覆盖已有值。 */
function progCells(tr) {
  var out = [], cs = tr ? tr.querySelectorAll('td, th') : [];
  for (var i = 0; i < cs.length; i++) out.push(String(cs[i].textContent || '').replace(/\s+/g, ' ').trim());
  return out;
}
function progLeafRows(root) {
  var all = root.querySelectorAll('tr'), out = [];
  for (var i = 0; i < all.length; i++) {
    if (!all[i].querySelector('tr')) out.push(all[i]);
  }
  return out;
}
function progDone(raw) {
  raw = String(raw || '');
  if (raw.indexOf('已修') === 0) {
    // 原文形如「已修(( 良 )」，两层括号是教务模板拼出来的，直接剥掉括号取成绩
    return { status: '已修', score: raw.replace(/^已修/, '').replace(/[（()）\s]/g, '') };
  }
  if (raw.indexOf('不及格') === 0) return { status: '不及格', score: '' };
  if (raw.indexOf('修读中') >= 0) return { status: '修读中', score: '' };
  if (raw.indexOf('未修读') >= 0) return { status: '未修读', score: '' };
  return { status: '', score: '' };
}
/* 学习完成情况(体系) 的课程明细表（表头含 修读学期/课程编号/修读情况） */
function parseLearnCourses(doc) {
  var tables = doc.querySelectorAll('table'), target = null, t, i;
  for (i = 0; i < tables.length && !target; i++) {
    var trs = progLeafRows(tables[i]);
    for (var j = 0; j < trs.length; j++) {
      var cells = progCells(trs[j]);
      if (cells.indexOf('课程编号') >= 0 && cells.indexOf('修读情况') >= 0) { target = tables[i]; break; }
    }
  }
  if (!target) return [];
  var out = [], group = '', header = null, col = {};
  var rows = progLeafRows(target);
  for (i = 0; i < rows.length; i++) {
    var cs = progCells(rows[i]);
    if (!cs.length) continue;
    if (!header && cs.indexOf('课程编号') >= 0) {
      header = cs;
      for (var k = 0; k < cs.length; k++) col[cs[k]] = k;
      continue;
    }
    if (cs.length === 1) { group = cs[0]; continue; }
    if (!header || cs.length !== header.length) continue;
    var code = cs[col['课程编号']];
    if (!code || !/^[0-9A-Za-z]{4,}$/.test(code)) continue;
    var rawCredit = cs[col['学分']] || '';
    var dm = progDone(cs[col['修读情况']]);
    var scoreVal = (cs[col['课程成绩']] || '').trim();
    // 学习完成情况把挂科也记成「已修读」，这里按分数 <60 还原成不及格
    if (dm.status === '已修' && /^\d+(\.\d+)?$/.test(scoreVal) && parseFloat(scoreVal) < 60) dm.status = '不及格';
    out.push({
      code: code, name: cs[col['课程名称']] || '', group: group,
      term: cs[col['修读学期']] || '',
      credit: rawCredit.replace(/[（(].*$/, '').trim(),
      creditNote: (rawCredit.match(/[（(]([^）)]*)[）)]/) || [])[1] || '',
      attr: cs[col['课程属性']] || '', nature: cs[col['课程性质']] || '',
      status: dm.status, score: scoreVal,
      degree: cs[col['是否学位课']] || ''
    });
  }
  return out;
}
/* 培养方案及完成情况：课程设置总表（行 13/14 列，首列可能带「(应修 x / 已修 y)」分组头） */
function parseTopyCourses(doc) {
  var out = [], group = '', trs = progLeafRows(doc);
  for (var i = 0; i < trs.length; i++) {
    var cs = progCells(trs[i]);
    if (!cs.length) continue;
    var joined = cs.join(' ');
    if (joined.indexOf('应修') >= 0) {
      var g = cs[0].split(/[（(]/)[0].trim();
      if (g) group = g;
    }
    var ci = -1;
    for (var j = 0; j < cs.length; j++) {
      if (/^[0-9A-Za-z]{6,12}$/.test(cs[j]) && /\d/.test(cs[j])) { ci = j; break; }
    }
    if (ci < 1 || cs.length < ci + 12) continue;
    var name = cs[ci + 1];
    if (!name || /^[\d\-\.,]+$/.test(name)) continue;
    var r = cs.slice(ci + 2);
    if (r.length < 10) continue;
    var dm = progDone(r[0]);
    out.push({
      code: cs[ci], name: name, group: group, status: dm.status, score: dm.score,
      nature: r[1], attr: r[2], credit: r[3],
      hours: { lecture: r[4], practice: r[5], lecture2: r[6], lab: r[7], total: r[8] },
      totalHours: r[8], terms: r[9]
    });
  }
  return out;
}
/* 执行计划：每行一条开课安排（序号/开课学期/课程编号/课程名称/开课单位/学分/总学时/考核方式/课程性质/课程属性/是否考试） */
function parsePyfaCourses(doc) {
  var out = [], trs = progLeafRows(doc), header = null, col = {};
  for (var i = 0; i < trs.length; i++) {
    var cs = progCells(trs[i]);
    if (!cs.length) continue;
    if (!header) {
      if (cs.indexOf('课程编号') >= 0 && cs.indexOf('考核方式') >= 0) {
        header = cs;
        for (var k = 0; k < cs.length; k++) col[cs[k]] = k;
      }
      continue;
    }
    if (cs.length < 8 || !/^\d+$/.test(cs[0] || '')) continue;
    var code = cs[col['课程编号']];
    if (!code) continue;
    out.push({
      code: code, name: cs[col['课程名称']] || '', term: cs[col['开课学期']] || '',
      dept: cs[col['开课单位']] || '', credit: cs[col['学分']] || '',
      totalHours: cs[col['总学时']] || '', exam: cs[col['考核方式']] || '',
      nature: cs[col['课程性质']] || '', attr: cs[col['课程属性']] || '',
      isExam: cs[col['是否考试']] || ''
    });
  }
  return out;
}
/* 计划成绩对应申请 right frame（序号/学年学期/课程编号/课程名称/考核方式/学分/总学时/课程性质 + 隐藏列） */
function parseJhcjCourses(doc) {
  var out = [], trs = progLeafRows(doc), header = null, col = {};
  for (var i = 0; i < trs.length; i++) {
    var cs = progCells(trs[i]);
    if (!cs.length) continue;
    if (!header) {
      if (cs.indexOf('课程编号') >= 0 && cs.indexOf('学年学期') >= 0) {
        header = cs;
        for (var k = 0; k < cs.length; k++) col[cs[k]] = k;
      }
      continue;
    }
    if (cs.length < 8 || !/^\d+$/.test(cs[0] || '')) continue;
    var code = cs[col['课程编号']];
    if (!code) continue;
    out.push({
      code: code, name: cs[col['课程名称']] || '', term: cs[col['学年学期']] || '',
      exam: cs[col['考核方式']] || '', credit: cs[col['学分']] || '',
      totalHours: cs[col['总学时']] || '', nature: cs[col['课程性质']] || ''
    });
  }
  return out;
}
/* ===== 学习进度：重判「修读中」 =====
   教务页的「修读中」不是按本学期选没选判断的，只要计划学期落在当前学年、或者历史上
   选过一直没出分，就一直挂着：社会实践（修读学期 2026-春季）、专业实习（2027-春季）
   都被算成在读，虚报 19 学分；反过来本学期重修的大英三、毛概，它只显示「已修读 45/57」。
   判定改用两样现成的东西，都不需要额外接口：
   ① 每门课的「修读学期」（学习完成情况明细自带）：等于当前学期 → 在修；早于当前 → 待出分；晚于 → 未修读。
   ② 本学期课表原文：课表里还出现的课（不管有没有成绩）就是本学期在修，重修据此认出。
   两样都没有的课保持原样，不猜。 */
function progNormKey(n) {
  /* 只剥掉班级名这种括号（含数字且含字母，如「(25政工三A)」）；「(三)」「(四)」这类
     中文序号括号必须留着，否则 形势与政策(三) 会把 (四) 一起认成本学期在读 */
  return String(n || '').replace(/[\s\u00a0]+/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')')
    .replace(/\([^)]*\d[^)]*[A-Za-z][^)]*\)/g, '');
}
function progGradeKind(g) {
  g = String(g || '').trim();
  if (!g) return '';
  if (/不及格|不合格|未通过/.test(g)) return 'fail';
  if (/^[0-9]+(\.[0-9]+)?$/.test(g)) return parseFloat(g) >= 60 ? 'pass' : 'fail';
  return 'pass';
}
function progTermRank(t) {
  var code = (typeof termToSemester === 'function') ? termToSemester(t) : '';
  var m = String(code || '').match(/^(\d{4})-(\d{4})-([12])$/);
  return m ? parseInt(m[1], 10) * 2 + (m[3] === '2' ? 1 : 0) : null;
}
/* 课表原文压成一串可比文本：去标签外的空白、统一全角括号，供按课程名找课 */
function progKbText(text) {
  return String(text || '').replace(/[\s\u00a0]+/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')');
}
function fixProgressStatus(courses, opts) {
  opts = opts || {};
  var sem = opts.semester || '';
  var cur = progTermRank(sem);
  var kb = progKbText(opts.kbText || '');
  var scName = {}, scCode = {};
  /* 同一门课可能考过多次：只认同一条（最后一次及格，否则最后一次有效成绩） */
  scoreUniqueCourses(opts.scores || []).forEach(function (g) {
    var fin = g.final || {};
    var n = progNormKey(fin.name);
    if (n && n.length >= 4 && !scName[n]) scName[n] = { grade: fin.grade };
    if (fin.code && !scCode[fin.code]) scCode[fin.code] = { grade: fin.grade };
  });
  var stat = { ready: false, reading: 0, pending: 0, unread: 0, retake: 0, studying: 0, kb: kb.length > 0 };
  (courses || []).forEach(function (c) {
    c.retake = '';
    var nn = progNormKey(c.name);
    var inKb = kb.length > 0 && nn.length >= 4 && kb.indexOf(nn) >= 0;
    var r = c.learnTerm ? progTermRank(c.learnTerm) : null;
    if (c.status === '修读中') {
      if (r != null && cur != null) {
        stat.ready = true;
        if (r === cur) stat.reading++;
        else if (r < cur) { c.status = '待出分'; c.statusFixed1 = true; stat.pending++; }
        else { c.status = '未修读'; c.statusFixed1 = true; stat.unread++; }
      } else if (inKb) {
        stat.ready = true; stat.reading++;
      }
      /* 既没修读学期又不在课表里：无从判断，保持原样 */
      return;
    }
    if ((c.status === '已修' || c.status === '不及格') && inKb) {
      /* 已有成绩、本学期课表里还有 → 重修在读 */
      stat.ready = true;
      var sc = scCode[String(c.code || '').trim()] || scName[nn];
      c.retake = String(c.score || (sc && sc.grade) || '');
      if (c.retake) stat.retake++;
      c.status = '修读中';
      c.statusFixed1 = true;
      stat.reading++;
    }
  });
  if (stat.ready) {
    (courses || []).forEach(function (c) {
      if (c.status === '修读中') stat.studying += (parseFloat(c.credit) || 0);
    });
  }
  return stat;
}

/* 学习进度课程清单的展示口径：
   只显示必修课程 + 已经选过的选修（已修/修读中/不及格，或在学习完成情况里有记录），
   培养方案里没选过的公选课、专业任选课整门隐藏。 */
function progIsElective(c) {
  if (!c) return false;
  var attr = (c.attr || '').trim(), nature = (c.nature || '').trim();
  return attr === '公选' || attr === '限选' || nature.indexOf('任选') >= 0;
}
function progCourseTaken(c) {
  if (!c) return false;
  return !!c.inLearn || c.status === '已修' || c.status === '修读中' || c.status === '不及格';
}
function filterProgressCourses(list) {
  var out = [];
  (list || []).forEach(function (c) { if (!progIsElective(c) || progCourseTaken(c)) out.push(c); });
  return out;
}
function mergeProgressCourses(src) {
  src = src || {};
  var map = {}, order = [], learnGroupSeq = {}, learnGroupCount = 0;
  function get(code) {
    if (!map[code]) {
      map[code] = { code: code, name: '', group: '', nature: '', attr: '', credit: '', totalHours: '',
        hours: null, terms: '', status: '', score: '', exam: '', dept: '', groupSeq: null,
        offerTerms: [], applyTerms: [], inPlan: false, inLearn: false, learnTerm: '' };
      order.push(code);
    }
    return map[code];
  }
  (src.topy || []).forEach(function (r) {
    var c = get(r.code);
    c.inPlan = true;
    if (r.name) c.name = c.name || r.name;
    if (r.group) c.group = c.group || r.group;
    if (r.nature) c.nature = c.nature || r.nature;
    if (r.attr) c.attr = c.attr || r.attr;
    if (r.credit) c.credit = c.credit || r.credit;
    if (r.totalHours) c.totalHours = c.totalHours || r.totalHours;
    if (r.hours) c.hours = c.hours || r.hours;
    if (r.terms) c.terms = c.terms || r.terms;
    if (r.status) c.status = r.status;
    if (r.score) c.score = r.score;
  });
  (src.detail || []).forEach(function (r) {
    var c = get(r.code);
    c.inLearn = true;
    if (r.name) c.name = r.name || c.name;
    if (r.attr) c.attr = r.attr || c.attr;
    if (r.nature) c.nature = c.nature || c.nature;
    if (r.credit) c.credit = r.credit || c.credit;
    /* 分类以「学习完成情况」为准：同一门课两页分组不一致时，覆盖培养方案的分组 */
    if (r.group) {
      c.group = r.group;
      if (learnGroupSeq[r.group] == null) learnGroupSeq[r.group] = learnGroupCount++;
      c.groupSeq = learnGroupSeq[r.group];
    }
    if (r.term) c.learnTerm = r.term;
    if (r.status) c.status = r.status;
    if (r.score && r.score !== '0') c.score = r.score;
  });
  (src.pyfa || []).forEach(function (r) {
    var c = get(r.code);
    if (r.name && !c.name) c.name = r.name;
    if (r.dept && !c.dept) c.dept = r.dept;
    if (r.exam && !c.exam) c.exam = r.exam;
    if (r.totalHours && !c.totalHours) c.totalHours = r.totalHours;
    if (r.credit && !c.credit) c.credit = r.credit;
    if (r.nature && !c.nature) c.nature = r.nature;
    if (r.term && c.offerTerms.indexOf(r.term) < 0) c.offerTerms.push(r.term);
  });
  (src.jhcj || []).forEach(function (r) {
    var c = get(r.code);
    if (r.name && !c.name) c.name = r.name;
    if (r.exam && !c.exam) c.exam = r.exam;
    if (r.term && c.applyTerms.indexOf(r.term) < 0) c.applyTerms.push(r.term);
  });
  var list = [];
  for (var i = 0; i < order.length; i++) {
    var c = map[order[i]];
    if (!c.group) c.group = c.inPlan ? '未分组' : (c.inLearn ? '计划外课程' : '未分组');
    list.push(c);
  }
  return list;
}
