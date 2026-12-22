function courseNameKey(name) {
  return String(name || '').trim().replace(/（/g, '(').replace(/）/g, ')')
    .replace(/\s*\(\s*/g, '(').replace(/\s*\)\s*/g, ')').replace(/\s+/g, ' ');
}
function courseNameParts(name) {
  let base = courseNameKey(name);
  const names = [base];
  while (base.endsWith(')')) {
    let depth = 0, index = base.length - 1;
    for (; index >= 0; index--) {
      if (base[index] === ')') depth++;
      else if (base[index] === '(' && --depth === 0) break;
    }
    if (index <= 0) break;
    base = base.slice(0, index).trim();
    names.push(base);
  }
  return names;
}
function courseCodeKey(code) { return String(code ?? '').trim(); }

// Match a known course number first, then a full name, then an unambiguous suffix variant.
function matchCourseRows(course, rows) {
  const targetCode = courseCodeKey(course.code);
  if (targetCode) {
    const byCode = rows.filter(row => courseCodeKey(row.code) === targetCode);
    if (byCode.length) return byCode;
  }
  const targetNames = courseNameParts(course.name);
  const compatible = rows.filter(row => !targetCode || !courseCodeKey(row.code) || courseCodeKey(row.code) === targetCode);
  let distance = Infinity, candidates = [];
  for (const row of compatible) {
    if (!row.name) continue;
    const names = courseNameParts(row.name);
    // Courses such as 形势与政策(二) and 形势与政策(三) are distinct.
    const steps = Math.max(targetNames.indexOf(names[0]), names.indexOf(targetNames[0]));
    if (steps < 0 || steps > distance) continue;
    if (steps < distance) { distance = steps; candidates = []; }
    candidates.push(row);
  }
  const codes = new Set(candidates.map(row => courseCodeKey(row.code)).filter(Boolean));
  if (codes.size > 1) return [];
  const names = new Set(candidates.map(row => courseNameKey(row.name)));
  if (names.size > 1 && !(codes.size === 1 && candidates.every(row => courseCodeKey(row.code)))) return [];
  if (targetNames.length > 1 && names.has(lastOf(targetNames)) && compatible.some(row => {
    const parts = courseNameParts(row.name);
    return lastOf(parts) === lastOf(targetNames) && !names.has(parts[0]);
  })) return [];
  return candidates;
}

// Course metadata comes from responses already available for this account and semester.
let courseMetadataIndex;
function courseMetadata(semester) {
  const scope = activeAccountScope();
  if (!courseMetadataIndex || courseMetadataIndex.revision !== cacheRevision || courseMetadataIndex.scope !== scope) {
    courseMetadataIndex = {revision:cacheRevision, scope, terms:new Map()};
  }
  const terms = courseMetadataIndex.terms;
  if (terms.has(semester)) return terms.get(semester);
  const names = new Map(), codes = new Map();
  function index(map, key, row) {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  function add(row) {
    if (!row.name) return;
    index(names, lastOf(courseNameParts(row.name)), row);
    index(codes, courseCodeKey(row.code), row);
  }
  const electives = getCache(cacheKey('electives', {semester}));
  (electives?.data.electives || []).forEach(row => add(electiveCourse(row)));
  const scores = getCache(cacheKey('score'));
  (scores?.data.courses || []).forEach(row => { if (((typeof termToSemester === 'function' && termToSemester(row.semester)) || row.semester) === semester) add(row); });
  const metadata = {names,codes};
  terms.set(semester, metadata);
  return metadata;
}
function electiveCourse(row) {
  return {
    name:row['课程名称'] || row['课程名'], code:row['课程编号'] || row['课程代码'] || row['课程号'],
    teacher:row['上课教师'] || row['任课教师'] || row['教师姓名'] || row['授课教师'] || row['教师'],
    credit:row['学分'], hours:row['总学时'] || row['学时'],
    examType:row['考核方式'] || row['考核性质']
  };
}
function courseMetadataMatches(course, semester) {
  const {names,codes} = courseMetadata(semester);
  return matchCourseRows(course, codes.get(courseCodeKey(course.code)) ||
    names.get(lastOf(courseNameParts(course.name))) || []);
}
function studyFields(course, semester) {
  const matches = courseMetadataMatches(course, semester);
  const fields = {};
  for (const key of ['code','credit','hours','examType','teacher']) {
    const values = new Set(matches.map(row => row[key]).filter(value => value != null && value !== '').map(String));
    fields[key] = course[key] ?? '';
    if (fields[key] === '' && values.size === 1) fields[key] = [...values][0];
  }
  return fields;
}
const studyMetadataFields = ['code','credit','hours','examType'];
async function loadStudyMetadata(course, semester, status) {
  const missing = () => studyMetadataFields.some(key => studyFields(course, semester)[key] === '');
  if (!status || !missing()) return;
  const key = cacheKey('electives', {semester});
  if (getCache(key)?.data.electives?.length) {
    status.textContent = '部分课程资料未在本学期选课结果中提供。';
    return;
  }
  if (!S.loggedIn) {
    status.textContent = '缺少本学期选课结果，登录后可自动补充课程资料。';
    return;
  }
  const scope = activeAccountScope();
  const container = status.parentElement;
  status.textContent = '正在加载本学期选课结果…';
  try {
    const data = await fetchQuery(key, 'electives', {semester}, false);
    if (scope !== activeAccountScope()) return;
    if (data.error) throw new Error(data.error);
    if (!getCache(key)) setCache(key, data);
    if (S.lastType === 'self' && (S.lastData?.semester || S.lastParams?.semester) === semester) {
      updateStudyExamBadges(semester);
    }
    if (!status.isConnected) return;
    const fields = studyFields(course, semester);
    for (const node of container.querySelectorAll('[data-study-field]')) {
      node.textContent = fields[node.dataset.studyField] || '暂无数据';
    }
    status.textContent = missing() ? '部分课程资料未在本学期选课结果中提供。' : '';
  } catch (error) {
    if (status.isConnected && scope === activeAccountScope()) {
      status.textContent = '课程资料加载失败：' + error.message + '。可重新打开课程详情再试。';
    }
  }
}
function courseQueryNames(name, semester) {
  const names = courseNameParts(name);
  const directory = getCache('browse_course_' + semester)?.data;
  const listed = Array.isArray(directory) ? directory : directory?.courses || [];
  const catalog = matchCourseRows({name}, listed.map(name => ({name})));
  const known = catalog.length ? catalog : courseMetadataMatches({name}, semester);
  // Prefer a local official spelling. Clearly labeled teaching groups can be omitted up front.
  // If the original name is still the best option, try the base name only on a miss.
  const spelling = known[0]?.name;
  if (spelling && (names.length > 1 || courseNameKey(spelling) === names[0])) {
    const fallback = courseNameKey(spelling) === names[0] ? lastOf(names) : name;
    return [...new Set([spelling, fallback])];
  }
  const preferred = splitCourseGroup(name)?.name || name;
  return [...new Set([preferred, lastOf(names)].filter(Boolean))];
}
function hasStudyDetails(type) {
  return type === 'self' || type === 'electives';
}
function isExamCourse(course, semester, type = 'self') {
  if (type !== 'self') return false;
  return /^(考试|考试课|闭卷(?:考试)?|开卷(?:考试)?)(?:[\s（(].*)?$/.test(String(studyFields(course, semester).examType).trim());
}

function openElectiveCourse(index) {
  const row = S.lastData?.electives?.[index];
  if (row) openCoursePage(electiveCourse(row), {semester:S.lastParams?.semester || selectedSemester(), type:'electives'});
}
function openCoursePage(course, context) {
  if (!course?.name || !context?.semester || !hasStudyDetails(context.type)) return;
  closeDetail();
  var _under = window.JwxtNav ? JwxtNav.beforeOpenCourse() : null;
  S.coursePage = {course, semester:context.semester, type:context.type, scope:activeAccountScope()};
  renderCoursePage();
  if (window.JwxtNav) JwxtNav.afterOpenCourse(_under, S.coursePage);
  const section = document.getElementById('coursePage');
  section.scrollTop = 0;
  loadStudyMetadata(course, context.semester, section.querySelector('.study-data-status'));

}
function closeCoursePage() {
  closeDetail();
  document.getElementById('coursePage').hidden = true;
  document.getElementById('main').inert = document.body.classList.contains('show-settings');
  document.getElementById('mainTopbar').inert = document.body.classList.contains('show-settings');
  if (window.JwxtNav) JwxtNav.onCourseClosedByCode();
}
function coursePageData(page) {
  const {course, semester, type} = page;
  const personal = getCache(cacheKey('self', {semester}) + '_all');
  const matching = data => matchCourseRows(course, data?.courses || []);
  const full = matching(personal?.data);
  if (full.length) return {courses:full, complete:true};
  const courses = [];
  const scope = activeAccountScope();
  for (const key of personalCacheKeys(semester)) {
    const entry = cacheEntry(key, scope);
    if (entry?.semester !== semester || !entry.week) continue;
    const cached = readStoredCache(entry.key)?.data;
    (cached?.courses || []).forEach(c => courses.push({...c, week:String(entry.week)}));
  }
  const partial = matchCourseRows(course, courses);
  if (partial.length) return {courses:partial, complete:false};
  const known = type === 'self' ? [course] : [];
  return {courses:known, complete:false};
}
function courseOccurrences(courses, semester) {
  const lessons = new Map();
  const weeks = Math.max(semesterWeekCount(semester), ...courses.map(c => {
    const tokens = String(c.week || '').match(/\d+/g) || [];
    return Math.max(0, ...tokens.map(Number).filter(n => n <= 30));
  }));
  for (const course of courses) {
    if (!course.weekday || !course.week || !/\d/.test(course.week)) continue;
    for (let week = 1; week <= weeks; week++) {
      if (!weekInRange(course.week, week)) continue;
      const span = courseSpan(course);
      const plan = (course.teacherPlan || []).filter(part => weekInRange(part.weeks, week));
      const teacher = plan.reduce((names, part) => unionTeachers(names, part.teacher), '') || course.teacher;
      const classroom = plan.reduce((rooms, part) => joinUnique(rooms, part.room, '，'), '') || course.classroom;
      const key = JSON.stringify([week,course.weekday,span?.s,span?.e,classroom,course.classes]);
      const old = lessons.get(key);
      if (old) old.teacher = unionTeachers(old.teacher, teacher);
      else lessons.set(key, {...course, teacher, classroom, occurrenceWeek:week, week:'第'+week+'周'});
    }
  }
  return [...lessons.values()].sort((a,b) => a.occurrenceWeek-b.occurrenceWeek ||
    Number(a.weekday)-Number(b.weekday) || (courseSpan(a)?.s || 0)-(courseSpan(b)?.s || 0));
}

/* ===== V349：课程页点标题 → 跳回该课所在学期的第一个上课周并圈出格子 ===== */
function findCourseCellNode(course, occ) {
  var nodes = document.querySelectorAll('#resultContent .demo-course[data-grid-index]');
  var list = S.gridCourses || [];
  var cName = courseNameKey(course && course.name);
  var cCode = courseCodeKey(course && course.code);
  var sp = occ ? courseSpan(occ) : null;
  var day = occ ? Number(occ.weekday) : 0;
  var fallbackName = null, fallbackCell = null;
  for (var i = 0; i < nodes.length; i++) {
    var c = list[Number(nodes[i].getAttribute('data-grid-index'))];
    if (!c) continue;
    var nameOk = !!((cCode && courseCodeKey(c.code) && courseCodeKey(c.code) === cCode) ||
                    (cName && courseNameKey(c.name) === cName));
    if (!nameOk && course && course.name) {
      try { nameOk = matchCourseRows(course, [c]).length > 0; } catch (e) {}
    }
    var csp = courseSpan(c);
    var sameCell = !!(sp && day && Number(c.weekday) === day && csp && csp.s === sp.s && csp.e === sp.e);
    if (nameOk && sameCell) return nodes[i];
    if (nameOk && !fallbackName) fallbackName = nodes[i];
    if (sameCell && !fallbackCell) fallbackCell = nodes[i];
  }
  return fallbackName || fallbackCell || null;
}
async function locateGotoSchedule(semester, week, targetOcc, course, notice) {
  /* 先给课程页压一份返回快照再关：定位后按返回，先回到刚才的课程页，再按才回到更早的页面 */
  if (!document.getElementById('coursePage').hidden) {
    if (window.JwxtNav && JwxtNav.leaveCourseForJump) { try { JwxtNav.leaveCourseForJump(); } catch (e) {} }
    try { closeCoursePage(); } catch (e) {}
  }
  try {
    applyQuerySemester(semester);
    selectType('self');
    var wInput = document.getElementById('queryWeek');
    if (wInput) wInput.value = String(week || 1);
    var dInput = document.getElementById('queryWeekday');
    if (dInput) dInput.value = '';
    S.scheduleForm = 'grid';
    S.scheduleView = 'week';
    document.body.classList.remove('sched-list');
    await runQuery(false);
  } catch (e) {
    if (typeof scheduleTip === 'function') scheduleTip('定位失败：' + (e && e.message ? e.message : '课表加载出错'));
    return false;
  }
  if (notice) { if (typeof scheduleTip === 'function') scheduleTip(notice); return false; }
  await new Promise(function (r) { setTimeout(r, 50); });
  var node = null;
  for (var attempt = 0; attempt < 4 && !node; attempt++) {
    node = findCourseCellNode(course, targetOcc);
    if (!node) await new Promise(function (r) { setTimeout(r, 110); });
  }
  if (node) {
    if (typeof scheduleTip === 'function') {
      var wd = targetOcc && targetOcc.weekday ? ' · 星期' + ('一二三四五六日'[Number(targetOcc.weekday) - 1] || '') : '';
      scheduleTip('已定位到 ' + semesterLabel(semester) + ' 第 ' + week + ' 周' + wd);
    }
    setTimeout(function () { drawLocateRing(node); }, 160);
    return true;
  }
  if (typeof scheduleTip === 'function') scheduleTip('已切到 ' + semesterLabel(semester) + ' 第 ' + week + ' 周课表');
  return true;
}
async function locateCourseInSchedule() {
  if (S._locatingCourse) return;
  S._locatingCourse = true;
  try { await locateCourseInScheduleRun(); }
  finally { S._locatingCourse = false; }
}
async function locateCourseInScheduleRun() {
  var page = S.coursePage;
  if (!page || !page.course) return;
  var sem = page.semester, course = page.course;
  if (!sem) { if (typeof scheduleTip === 'function') scheduleTip('缺少学期信息，无法定位'); return; }
  var key = cacheKey('self', {semester: sem}) + '_all';
  var cached = getCache(key);
  var rows = (cached && cached.data && cached.data.courses) || [];
  var hit = rows.length ? matchCourseRows(course, rows) : [];
  /* 分类 1：整学期课表还没缓存过，且已登录 → 联网补拉一次 */
  if (!hit.length && S.loggedIn) {
    try {
      if (typeof scheduleTip === 'function') scheduleTip('正在加载 ' + semesterLabel(sem) + ' 的课表…');
      var fetched = await fetchQuery(key, 'self', {semester: sem, week: '1'}, false);
      if (fetched && !fetched.error && fetched.courses && fetched.courses.length) {
        setCache(fetched.allWeeks ? key : cacheKey('self', {semester: sem, week: '1'}), fetched);
        rows = fetched.courses;
        hit = matchCourseRows(course, rows);
      }
    } catch (e) {}
  }
  var occs = [];
  if (hit.length) {
    occs = courseOccurrences(hit, sem).filter(function (l) { return l && l.occurrenceWeek; });
  } else if (!rows.length && S.loggedIn) {
    /* 只缓存了零散周次时，用课程页已经解析出来的课次兜底 */
    occs = (S.coursePageLessons || []).filter(function (l) { return l && l.occurrenceWeek; });
  }
  /* 分类 2：没登录也没整学期缓存 → 不跳转，直接提示 */
  if (!occs.length && !hit.length && !rows.length) {
    if (!S.loggedIn) { if (typeof scheduleTip === 'function') scheduleTip('这学期课表还没有缓存，登录后再点课程名定位'); }
    else if (typeof scheduleTip === 'function') scheduleTip('课表加载失败，暂时无法定位');
    return;
  }
  /* 分类 3：有课表但没这门课，或这门课没有固定周次 → 仍切到该学期课表并说明 */
  if (!occs.length) {
    var wk = sem === currentSemester() ? currentWeek() : 1;
    var notice = hit.length
      ? ('「' + course.name + '」没有固定周次，可切到列表查看全部课次')
      : ('「' + course.name + '」没有出现在 ' + semesterLabel(sem) + ' 的我的课表里');
    await locateGotoSchedule(sem, wk, null, course, notice);
    return;
  }
  /* 分类 4：取最早出现的那一周（同周多天则取最早的那天/节次） */
  occs.sort(function (a, b) {
    var sa = courseSpan(a), sb = courseSpan(b);
    return (Number(a.occurrenceWeek) - Number(b.occurrenceWeek)) ||
      (Number(a.weekday) - Number(b.weekday)) ||
      ((sa ? sa.s : 0) - (sb ? sb.s : 0));
  });
  var target = occs[0];
  await locateGotoSchedule(sem, Number(target.occurrenceWeek), target, course, '');
}

/* ---------- 毛笔涂鸦圈（V352）----------
   笔触素材是真实的毛笔手绘圈（assets/locate-ring.png，透明底），不再用几何线模拟：
   一笔绕圈、起笔饱满、收笔飞白、边缘毛糙。播放时用锥形遮罩（conic-gradient mask）
   按顺时针把圈逐段露出来，看起来就是一笔一笔画出来的；停一下再淡出。 */
var locateRingState = { raf: 0, timers: [] };
function clearLocateRing() {
  if (locateRingState.raf) { try { cancelAnimationFrame(locateRingState.raf); } catch (e) {} locateRingState.raf = 0; }
  locateRingState.timers.forEach(function (t) { clearTimeout(t); });
  locateRingState.timers = [];
  var old = document.querySelector('.locate-ring');
  if (old && old.parentNode) old.parentNode.removeChild(old);
}
window.__clearLocateRing = clearLocateRing;
function drawLocateRing(node) {
  if (!node || !node.getBoundingClientRect) return;
  clearLocateRing();
  /* 只滚课表自己的纵向滚动区（.demo-scroll）。以前用 scrollIntoView，
     它会把外层 #resultContent 一起滚 10px，把 62px 的表头往上顶掉一截，
     之后每次切周表头就在「贴顶」和「被顶掉」之间来回跳。 */
  var sc = node.closest ? node.closest('.demo-scroll') : null;
  if (sc) {
    var nr = node.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    var target = sc.scrollTop + (nr.top - sr.top) - Math.max(0, (sc.clientHeight - nr.height) / 2);
    var maxTop = Math.max(0, sc.scrollHeight - sc.clientHeight);
    sc.scrollTop = Math.max(0, Math.min(target, maxTop));
  } else {
    try { node.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { try { node.scrollIntoView(); } catch (e2) {} }
  }
  var r = node.getBoundingClientRect();
  if (!r || r.width < 2 || r.height < 2) return;
  /* 素材内圈约占宽 84% / 高 88%：把圈撑成贴合格子的竖椭圆，内圈刚好包住课程格子 */
  var vw = 393;
  try { vw = window.innerWidth || document.documentElement.clientWidth || 393; } catch (e) {}
  var W = Math.max(Math.round(r.width + 36), 64);
  var H = Math.max(Math.round(r.height + 36), 72);
  if (W > vw - 4) { var k = (vw - 4) / W; W = vw - 4; H = Math.round(H * k); }
  var x = r.left + r.width / 2 - W / 2;
  if (x < 2) x = 2;
  if (x + W > vw - 2) x = Math.max(2, vw - 2 - W);
  var y = r.top + r.height / 2 - H / 2;
  var box = document.createElement('div');
  box.className = 'locate-ring';
  box.style.left = Math.round(x) + 'px';
  box.style.top = Math.round(y) + 'px';
  box.style.width = W + 'px';
  box.style.height = H + 'px';
  box.innerHTML = '<img class="ring-img" src="assets/locate-ring.png" alt="" aria-hidden="true">';
  document.body.appendChild(box);
  var img = box.querySelector('.ring-img');
  var START_DEG = -18;   /* 从起笔那团墨附近开始露出来 */
  function setReveal(deg) {
    var g = 'conic-gradient(from ' + START_DEG + 'deg at 50% 50%, #000 0deg, #000 ' + deg.toFixed(1) + 'deg, transparent ' + (deg + 1.2).toFixed(1) + 'deg)';
    img.style.webkitMaskImage = g;
    img.style.maskImage = g;
  }
  setReveal(0);
  var S_DRAW = 90, D_DRAW = 880, HOLD = 1300, FADE = 560, SWEEP = 368;
  var t0 = null;
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function frame(ts) {
    if (t0 === null) t0 = (typeof ts === 'number' ? ts : Date.now());
    var el = (typeof ts === 'number' ? ts : Date.now()) - t0;
    var tp = ease(clamp01((el - S_DRAW) / D_DRAW));
    setReveal(SWEEP * tp);
    if (el < HOLD + FADE) { locateRingState.raf = requestAnimationFrame(frame); return; }
    locateRingState.raf = 0;
    box.classList.add('out');
    locateRingState.timers.push(setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, FADE + 60));
  }
  locateRingState.raf = requestAnimationFrame(frame);
}
function renderCoursePage() {
  const page = S.coursePage;
  if (!page || page.scope !== activeAccountScope()) { closeCoursePage(); return; }
  const {course, semester} = page;
  const data = coursePageData(page);
  const fields = studyFields(course, semester);
  const lessons = S.coursePageLessons = courseOccurrences(data.courses, semester);
  const start = new Date(semesterStartDate(semester) + 'T00:00:00');
  const today = new Date();
  const completed = lessons.filter(lesson => {
    const day = new Date(start);
    day.setDate(day.getDate() + (lesson.occurrenceWeek-1)*7 + Number(lesson.weekday)-1);
    const end = SCHEDULE_TIMES[(courseSpan(lesson)?.e || 0)-1]?.[1];
    if (end) day.setHours(...end.split(':').map(Number));
    else day.setDate(day.getDate()+1);
    return day <= today;
  }).length;
  const teachers = lessons.reduce((names, lesson) => unionTeachers(names, lesson.teacher), '') || fields.teacher;
  const details = [['课程编号',fields.code],['学分',fields.credit],['学时',fields.hours],['考核方式',fields.examType],['教师',teachers]];
  let html = '<button type="button" class="study-title-btn" onclick="locateCourseInSchedule()" aria-label="在课表中定位这门课"><span class="study-title-name">'+esc(course.name)+'</span><i>定位课表</i></button><p>'+esc(semesterLongLabel(semester))+'</p><dl class="study-facts">';
  for (const [i,[label,value]] of details.entries()) html += '<div><dt>'+label+'</dt><dd'+
    (i < 4 ? ' data-study-field="'+studyMetadataFields[i]+'"' : '')+'>'+esc(value === '' ? '暂无数据' : value)+'</dd></div>';
  html += '</dl><p class="study-data-status" role="status"></p><h2>课程进度</h2>';
  html += lessons.length ? '<p>按课表推算，已过 '+completed+' / '+lessons.length+' 次课</p><progress max="'+lessons.length+'" value="'+completed+'"></progress>' :
    '<p>当前没有带周次的课表记录。</p>';
  if (!data.complete) {
    html += '<p>目前显示已缓存的课次。</p>';
    if (page.type === 'electives' || page.type === 'self') html += '<button type="button" class="app-action" onclick="loadStudySchedule(this)">加载本学期我的课表</button>';
  }
  html += studyToolsHtml(course, page, 'course') + '<h2>全部课次</h2><div class="study-lessons">';
  let lastWeek;
  lessons.forEach((lesson, i) => {
    if (lastWeek !== lesson.occurrenceWeek) {
      lastWeek = lesson.occurrenceWeek;
      html += '<h3>第 '+lastWeek+' 周</h3>';
    }
    const span = courseSpan(lesson);
    const time = '星期' + ('一二三四五六日'[Number(lesson.weekday)-1] || '') +
      (span ? ' · 第 '+span.s+(span.e !== span.s ? '–'+span.e : '')+' 节' : '');
    html += '<button type="button" onclick="showCourseByIndex('+i+',\'coursePage\')"><strong>'+esc(time)+'</strong><span>'+
      esc([lesson.teacher, lesson.classroom, lesson.classes].filter(Boolean).join(' · '))+'</span></button>';
  });
  const section = document.getElementById('coursePage');
  section.querySelector('.study-content').innerHTML = html + '</div>';
  document.getElementById('main').inert = true;
  document.getElementById('mainTopbar').inert = true;
  section.hidden = false;
}
async function loadStudySchedule(button) {
  if (!S.loggedIn) { scheduleTip('暂无整学期课表缓存，请登录后加载'); showLogin(); return; }
  const page = S.coursePage;
  const params = {semester:page.semester, week:'1'};
  const key = cacheKey('self', {semester:page.semester})+'_all';
  if (getCache(key)) { scheduleTip('已保存的整学期课表没有这门课程'); return; }
  button.disabled = true;
  try {
    const data = await fetchQuery(key, 'self', params, false);
    if (page.scope !== activeAccountScope()) return;
    if (data.error) throw new Error(data.error);
    setCache(data.allWeeks ? key : cacheKey('self', params), data);
    if (S.coursePage === page && !document.getElementById('coursePage').hidden) {
      renderCoursePage();
      loadStudyMetadata(page.course, page.semester, document.querySelector('#coursePage .study-data-status'));
    }
  } catch(e) { scheduleTip('课表加载失败：'+e.message); }
  finally { button.disabled = false; }
}

function studyRecordKey(course, context, level) {
  const span = courseSpan(course);
  const lesson = level === 'lesson' ? [Number(context.week),Number(course.weekday),span?.s,span?.e,course.classes || ''] : [];
  return 'jwxt_study_' + JSON.stringify([activeAccountScope() || 'guest',context.semester,course.name,...lesson]);
}
function studyToolsHtml(course, context, level) {
  const key = studyRecordKey(course, context, level);
  let record = {};
  try { record = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch(e) {}
  const sharedKey = studyRecordKey(course, context, 'course');
  let shared = {};
  if (level === 'lesson') {
    try { shared = JSON.parse(localStorage.getItem(sharedKey) || '{}') || {}; } catch(e) {}
  }
  return '<form class="study-tools" data-record="'+esc(key)+'" onsubmit="saveStudyRecord(event)">' +
    '<label>笔记<textarea name="note" rows="3" maxlength="30000">'+esc(record.note || '')+'</textarea></label>' +
    '<label>跳转链接 <span>每行一个，可填写「名称 | 链接」</span><textarea name="links" rows="2" maxlength="6000" placeholder="得到笔记、录音或豆包会话链接">'+esc(record.links || '')+'</textarea></label>' +
    '<div class="study-tools-actions"><button type="submit" class="app-action primary">保存</button>' +
    '<span class="study-status" role="status"></span></div>' +
    '<div class="study-links">'+studyLinksHtml(record.links || shared.links || '')+'</div></form>';
}
function studyLinksHtml(text) {
  return text.split(/\r?\n/).map(line => {
    const parts = line.split('|');
    const url = parts.pop().trim();
    const title = parts.join('|').trim() || url;
    if (!validStudyLink(url)) return '';
    return '<a href="'+esc(url)+'" class="study-link" onclick="openStudyLink(event,this)">'+esc(title)+'</a>';
  }).join('');
}
function validStudyLink(url) {
  if (!/^[a-z][a-z\d+.-]*:\/\/[^\s]+$/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return !!parsed.host && !/^(file|content|intent|javascript|data|blob|about|chrome|android-app):$/i.test(parsed.protocol);
  } catch(e) { return false; }
}
function saveStudyRecord(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const note = form.elements.note.value;
  const links = form.elements.links.value;
  const status = form.querySelector('.study-status');
  for (const line of links.split(/\r?\n/)) {
    if (line.trim() && !validStudyLink(line.split('|').pop().trim())) {
      status.textContent = '链接格式无效，请粘贴完整的网页或 App 链接';
      return;
    }
  }
  try {
    localStorage.setItem(form.dataset.record, JSON.stringify({note,links}));
    form.querySelector('.study-links').innerHTML = studyLinksHtml(links);
    status.textContent = '已保存到本机';
  } catch(e) { status.textContent = '保存失败，请检查设备存储空间'; }
}
function openStudyLink(event, anchor) {
  const url = anchor.getAttribute('href');
  if (!validStudyLink(url)) { event.preventDefault(); return; }
  if (window.Android?.openStudyLink) {
    event.preventDefault();
    if (!Android.openStudyLink(url)) scheduleTip('设备上没有能打开此链接的应用');
  } else if (/^https?:/i.test(url)) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
}

const DATA_SOURCES = {
  self:[['学期理论课表','/jsxsd/xskb/xskb_list.do']],
  teacher:[['教师课表','/jsxsd/kbcx/kbxx_teacher']],
  classroom:[['教室课表','/jsxsd/kbcx/kbxx_classroom']],
  class:[['班级课表','/jsxsd/kbcx/kbxx_xzb']],
  course:[['课程课表','/jsxsd/kbcx/kbxx_kc']],
  score:[['成绩查询','/jsxsd/kscj/cjcx_list']],
  gpa:[['成绩查询','/jsxsd/kscj/cjcx_list']],
  progress:[['学习进度','/jsxsd/xxwcqk/xxwcqk_idxOntx.do']],
  exam:[['考试安排','/jsxsd/xsks/xsksap_list']],
  profile:[['学籍信息','/jsxsd/grxx/xsxx']],
  electives:[['选课结果','/jsxsd/xkgl/xsxkjgcx']],
  empty:[['教室课表','/jsxsd/kbcx/kbxx_classroom']],
  calendar:[['教学周历','/jsxsd/jxzl/jxzl_query']]
};
function closeSourceSheet() {
  if (window.JwxtNav) JwxtNav.removeOverlay('sourceSheet');
  sheetClose(document.getElementById('sourceSheet'), document.getElementById('sourceOverlay'));
}
function showSourceSheet() {
  const visible = id => document.getElementById(id)?.classList.contains('sheet-visible');
  const study = !document.getElementById('coursePage').hidden;
  let type = visible('browseSection') ? S.browseType : S.lastType || S.queryType;
  if (visible('detailSection')) {
    type = document.getElementById('detailBody').querySelector('[data-empty-room]') ? 'empty' : S.detailContext?.type || type;
  }
  let sources = DATA_SOURCES[type] || DATA_SOURCES.self;
  if (visible('semesterPicker')) sources = DATA_SOURCES.self;
  else if (visible('weekPicker')) sources = DATA_SOURCES.calendar;
  else if (study) {
    sources = [DATA_SOURCES[S.coursePage.type]?.[0] || DATA_SOURCES.self[0], DATA_SOURCES.self[0],
      DATA_SOURCES.electives[0], DATA_SOURCES.score[0]];
  }
  const settings = document.body.classList.contains('show-settings') && !visible('browseSection');
  const intro = settings ? '应用设置与离线缓存保存在本机。' : study ? '课次来自教务课表，课程资料会合并成绩和选课结果中的可用信息。笔记与跳转链接保存在本机。' :
    type === 'gpa' ? '根据教务成绩在本机计算。' : type === 'empty' ? '由教室课表中的占用记录计算空闲教室。' :
    '数据来自中央司法警官学院教务系统，已经缓存的数据可离线查看。';
  const links = settings ? '' : [...new Map(sources.map(([label,path]) => [path, [label,path]])).values()].map(([label, path]) =>
    '<a class="app-action" href="'+esc(BASE+path)+'" onclick="event.preventDefault();openOfficialPage(this.href)">'+esc(label)+'<span aria-hidden="true">↗</span></a>').join('');
  document.getElementById('sourceBody').innerHTML = '<p>'+intro+'</p>' + (links ? '<div class="source-links">'+links+'</div>' : '');
  var _src = document.getElementById('sourceSheet');
  var _wasOpen = _src.classList.contains('sheet-visible');
  sheetOpen(_src, document.getElementById('sourceOverlay'), 'block');
  if (!_wasOpen && window.JwxtNav) JwxtNav.pushOverlay('sourceSheet', closeSourceSheet);
}
function initSourceButton() {
  const button = document.getElementById('sourceButton');
  let drag = null, dragged = false;
  let position;
  try { position = JSON.parse(localStorage.getItem('jwxt_source_pos') || 'null'); } catch(e) {}
  function place(left, top) {
    const viewport = window.visualViewport;
    const x = viewport?.offsetLeft || 0, y = viewport?.offsetTop || 0;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    const edge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb')) || 0;
    const safeTop = Math.max(y + 4, edge + 4);
    const px = Math.max(x + 4, Math.min(x + width - button.offsetWidth - 4, left));
    const py = Math.max(safeTop, Math.min(y + height - button.offsetHeight - 10, top));
    Object.assign(button.style, {left:px+'px',top:py+'px',bottom:'auto'});
  }
  function fit() { if (position && Number.isFinite(position.left) && Number.isFinite(position.top)) place(position.left, position.top); }
  fit();
  window.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  button.onpointerdown = event => {
    if (event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    const rect = button.getBoundingClientRect();
    drag = {x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
    dragged = false;
  };
  button.onpointermove = event => {
    if (!drag) return;
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!dragged && Math.hypot(dx,dy) < 5) return;
    dragged = true;
    place(drag.left+dx,drag.top+dy);
  };
  button.onpointerup = button.onpointercancel = () => {
    drag = null;
    if (!dragged) return;
    const rect = button.getBoundingClientRect();
    position = {left:rect.left,top:rect.top};
    try { localStorage.setItem('jwxt_source_pos', JSON.stringify(position)); } catch(e) {}
  };
  button.onclick = event => { if (!dragged || event.detail === 0) showSourceSheet(); dragged = false; };
}
