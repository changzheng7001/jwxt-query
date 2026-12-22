/* ===== 04-query ===== 原 index.html 内联脚本第 1624-2329 行（顺序分片，逻辑未改） */
function parseKcBlocks(html) {
  var out = [], re = /<div id='' class="kbcontent1">([\s\S]*?)<\/div>/g, m;
  html = html || '';
  while ((m = re.exec(html)) !== null) {
    var t = m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
    var lines = t.split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
    for (var i = 1; i < lines.length; i++) {
      var mm = /^[（(]([\d,\-，]+)周[）)]$/.exec(lines[i]);
      if (mm) {
        out.push({ cls: lines.slice(1, i - 1).join(' / '), teacher: lines[i - 1], weeks: mm[1], room: lines[i + 1] || '' });
        break;
      }
    }
  }
  return out;
}
async function userClass() {
  try { var v = localStorage.getItem('jwxt_class'); if (v) return v; } catch (e) {}
  try {
    var h = await netGet('/jsxsd/grxx/xsxx');
    var m = String(h).match(/班级\s*[：:]\s*([^\s<|]{2,20})/);
    if (m) { try { localStorage.setItem('jwxt_class', m[1]); } catch (e) {} return m[1]; }
  } catch (e) {}
  return '';
}
function teacherCacheGet() {
  try { return JSON.parse(localStorage.getItem('jwxt_tfull3') || '{}') || {}; } catch (e) { return {}; }
}
function teacherCacheSet(m) {
  try { localStorage.setItem('jwxt_tfull3', JSON.stringify(m || {})); } catch (e) {}
}
// 补全「教师：杜丙立,..」这类被服务器截断的名字：最多 4 门，结果长期缓存
async function completeTruncatedTeachers(res, html, sem) {
  try {
    var str = typeof html === 'string' ? html : '';
    var re = /<span[^>]*class='box'[^>]*>\s*<p>([^<]*)<\/p>\s*<p>教师[：:]([^<]*)<\/p>[\s\S]{0,900}?<div class='item-box'\s*>\s*<p>([^<]*)<\/p>/g;
    var m, need = [];
    while ((m = re.exec(str)) !== null) {
      var tch = (m[2] || '').trim();
      var full = (m[3] || '').trim();
      if (full && /[,，]|\.\./.test(tch) && need.indexOf(full) < 0) need.push(full);
    }
    if (!need.length) return;
    var cache = teacherCacheGet(), dirty = false, budget = 4, cls = '';
    for (var ni = 0; ni < need.length; ni++) {
      var nm = need[ni];
      var k = (sem || '') + '|' + nm;
      var old = cache[k];
      if (old && typeof old === 'object' && old.plan && old.plan.length) continue;
      if (budget <= 0) continue;
      budget--;
      try {
        if (!cls) cls = await userClass();
        var body = 'xnxqh=' + sem + '&kbjcmsid=' + KBJCMSID + '&skyx=&zzdKcSX=&kcid=&kcmc=' + encodeURIComponent(nm) + '&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
        var h2 = await netPost('/jsxsd/kbcx/kbxx_kc_ifr', body);
        var blocks = parseKcBlocks(typeof h2 === 'string' ? h2 : '');
        var mine = blocks.filter(function (b) { return cls && b.cls.indexOf(cls) >= 0; });
        var pick = mine.length ? mine : blocks;
        var names = [], plan = [];
        pick.forEach(function (b) {
          var t = normTeachers(b.teacher);
          if (!t) return;
          t.split('、').forEach(function (x) { if (x && names.indexOf(x) < 0) names.push(x); });
          plan.push({ weeks: b.weeks, teacher: t, room: b.room || '' });
        });
        if (names.length) { cache[k] = { all: names.join('、'), plan: plan }; dirty = true; }
      } catch (e) {}
    }
    if (dirty) teacherCacheSet(cache);
    (res && res.courses || []).forEach(function (c) {
      var rec = cache[(sem || '') + '|' + c.name];
      if (!rec) return;
      /* 不再把这门课「所有班级/所有时段」的教师并进 teacherAll——那会让详情页
         把别的时段、别的教室的老师错误显示成共同授课。教师补全只走下面的分段 plan，
         按当前周次+教室挑出真正同时段的那几位。 */
      if (rec.plan && rec.plan.length) {
        c.teacherPlan = rec.plan;
        var wk = (String(c.week || '').match(/\d+/) || [])[0];
        if (wk) {
          var hit = rec.plan.filter(function (pl) {
            return weekInRange('第' + pl.weeks + '周', parseInt(wk, 10));
          });
          if (!hit.length) hit = rec.plan;
          if (hit.length === 1) c.teacher = hit[0].teacher;
          else if (hit.length > 1) {
            var myRoom = roomKey(c.classroom);
            var same = hit.filter(function (pl) { return myRoom && roomKey(pl.room) === myRoom; });
            c.teacher = (same.length ? same : hit).map(function (pl) { return pl.teacher; })
              .filter(function (v, i, a) { return a.indexOf(v) === i; }).join('、');
          }
        }
      }
    });
  } catch (e) {}
}

// ============ 查询执行 ============
/* 课表类结果统一打标记：数据覆盖整学期，渲染时按 c.week 自行过滤周次。
   week 只用来让结果页记住“用户当时看的是第几周”。 */
function markFullSemester(res, sem, week) {
  if (res && !res.error) {
    res.semester = sem; res.allWeeks = true; if (week) res.week = week;
    /* #5：本次解析的低置信拆名数随结果入缓存，渲染层按比例告警 */
    try { res.lowConf = takeLowConf(); } catch (e) {}
  }
  return res;
}
const scoreRequests = new Map();
/* V361：成绩只存一份「全部学期 + xsfs=all」。
   实测（12-21）：kksj 带单个学期时教务不回补考/重修那几行——2025-2026-1 只给 12 行，
   全量 60 行里大英三 41 / 毛概 50 / 大英二 60 / 法理 44 四行全丢；xsfs 传 max 还要再砍一半。
   所以单学期不再单独发请求，由 scoreForSemester() 从全量里筛，既不丢多次成绩，
   也不会「全部学期抓一遍、单学期再抓一遍」重复拉重复存。 */
function fetchScores() {
  const key = cacheKey('score');
  if (scoreRequests.has(key)) return scoreRequests.get(key);
  const body = 'kksj=&kcxz=&kcsx=&kcmc=&xsfs=all&zylx=0&pageIndex=1';
  const request = netPost('/jsxsd/kscj/cjcx_list', body).then(html => {
    const data = parseScore(html);
    if (!data.error) setCache(key, data);
    return data;
  }).finally(() => scoreRequests.delete(key));
  scoreRequests.set(key, request);
  return request;
}
/* 从全量成绩里筛出一个学期（'2025-2026-1' 或 '2025-秋季' 都认）。
   补考/重修行的 semester 仍是原开课学期，所以筛完同一门课的两次成绩还在同一组里。 */
function scoreForSemester(data, sem) {
  if (!data || !Array.isArray(data.courses) || !sem) return data;
  const toCode = function (x) { return (typeof termToSemester === 'function' && termToSemester(x)) || x; };
  const code = toCode(sem);
  const courses = data.courses.filter(function (c) { return toCode(c.semester) === code; });
  return Object.assign({}, data, { courses: courses, count: courses.length, semester: sem });
}

async function doQuery(type, params, forceRefresh) {
  const sem = params.semester || selectedSemester();
  /* kbxx_* 系列要靠全校教师名单才能把「课程名+教师」拆干净，必须先等名录。
     但 self 走的学期理论课表（parseTheorySchedule）教师名直接来自 title="教师"，
     根本不读名录 —— 以前也一起等，等于白等一次 2.7MB 下载（弱网 20~30 秒）。 */
  if (type === 'teacher' || type === 'classroom' || type === 'class' || type === 'course' || type === 'courselist') {
    try { setQueryStage('正在取全校教师名录…'); } catch (e) {}
    try { await ensureTeacherSet(); } catch (e) {}
    try { setQueryStage('正在取课表…'); } catch (e) {}
  }
  switch(type) {
    case 'self': {
      /* 数据源统一改为「学期理论课表」：任意学期都能取到全量表，
         不再依赖上一份按周接口（它对非当前学期返回空表）。 */
      try { setQueryStage('正在取你的课表…'); } catch (e) {}
      const html = await netGet('/jsxsd/xskb/xskb_list.do?xnxq01id=' + encodeURIComponent(sem));
      const options = parseSemesterOptions(html);
      if (options.length && S.loggedIn) {
        try { localStorage.setItem('jwxt_semesters_v4', JSON.stringify({src:'xskb', list:options})); } catch (e) {}
      }
      var res = parseTheorySchedule(html);
      if (res.error) {
        /* 只有退回按周接口这条路才需要名录（它要拆教师名），这里再等 */
        try { setQueryStage('理论课表没取到，正在改用按周接口…'); } catch (e) {}
        try { await ensureTeacherSet(); } catch (e) {}
        /* 兜底：理论课表取不到时退回按周的旧接口，至少当前学期还能看 */
        const rq = weekMonday(params.week || '1');
        const h2 = await netGet('/jsxsd/framework/mainV_index_loadkb.htmlx?rq=' + rq + '&sjmsValue=' + KBJCMSID + '&xnxqid=' + sem + '&xswk=false');
        var r2 = parseSelfSchedule(h2, params.weekday, params.week);
        r2.week = params.week || currentWeek();
        r2.semester = sem;
        try { await completeTruncatedTeachers(r2, h2, sem); } catch (e) {}
        return r2;
      }
      res.semester = sem;
      res.allWeeks = true;
      res.week = params.week || currentWeek();
      return res;
    }
    /* 所有课表类查询一律按整学期（第1-20周）拉取：
       以前 zc1=zc2=所选周，等于只买一周的数据，看第 6 周还得再发一次请求；
       现在一次拿全学期，切周只在本地按 c.week 过滤，不再逐周下载。 */
    case 'teacher': {
      const body = 'xnxqh='+sem+'&kbjcmsid='+KBJCMSID+'&skyx=&jszc=&skjsid=&skjs='+encodeURIComponent(params.name||'')+'&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      const th = await netPost('/jsxsd/kbcx/kbxx_teacher_ifr', body);
      return markFullSemester(await parseSchedule(th, 'teacher'), sem, params.week);
    }
    case 'classroom': {
      const body = 'xnxqh='+sem+'&kbjcmsid='+KBJCMSID+'&skyx=&xqid=1&jzwid=&jxlvalue=&skjsid=&skjs='+encodeURIComponent(params.name||'')+'&jsid=&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      const rh = await netPost('/jsxsd/kbcx/kbxx_classroom_ifr', body);
      return markFullSemester(await parseSchedule(rh, 'classroom'), sem, params.week);
    }
    case 'class': {
      const body = 'xnxqh='+sem+'&kbjcmsid='+KBJCMSID+'&skyx=&sknj=&skzy=&skbjid=&skbj='+encodeURIComponent(params.name||'')+'&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      const xh = await netPost('/jsxsd/kbcx/kbxx_xzb_ifr', body);
      const res = await parseSchedule(xh, 'class');
      /* skbj 是前缀匹配：输入「2026级」会返回多个班，同格会叠几十门课。
         这里按所选班级名再精筛一次，命中才替换，避免把真实数据过滤没 */
      const q = String(params.name || '').trim();
      if (q) {
        const before = (res.courses || []).length;
        const hit = (res.courses || []).filter(function (c) { return String(c.classes || '').indexOf(q) >= 0; });
        if (hit.length && hit.length < before) { res.courses = hit; res.count = hit.length; res.filteredFrom = before; }
      }
      return markFullSemester(res, sem, params.week);
    }
    case 'courselist':
    case 'course': {
      const requested = params.name || '';
      const candidates = courseQueryNames(requested, sem);
      const qualified = courseNameParts(requested).length > 1;
      for (const name of candidates) {
        const body = 'xnxqh='+sem+'&kbjcmsid='+KBJCMSID+'&skyx=&zzdKcSX=&kcid=&kcmc='+encodeURIComponent(name)+'&zc1=1&zc2='+semesterWeekCount(sem)+'&jc1=&jc2=';
        const html = await netPost('/jsxsd/kbcx/kbxx_kc_ifr', body);
        const result = await parseSchedule(html, 'course');
        if (result.error && !/^(未找到课表|课表为空)$/.test(result.error)) return result;
        // A broader search may return several numbered versions of the course.
        const courses = qualified ? matchCourseRows({name:requested}, result.courses || []) : result.courses;
        if (courses?.length) {
          const found = {...result, courses, count:courses.length, queryName:name};
          return type === 'course' ? markFullSemester(found, sem, params.week) : found;
        }
      }
      return {courses:[], error:'未找到这门课的课表'};
    }
    case 'score':
      return fetchScores();
    case 'gpa': {
      const scores = forceRefresh ? null : getCache(cacheKey('score'));
      const result = scores ? scores.data : await fetchScores();
      return result.error ? result : calcGPA(result);
    }
    case 'progress': {
      // 学习进度 - 两步查询（对齐 Python 脚本）
      // 第一步：获取 ndzydm
      var idxHtml = await netGet('/jsxsd/xxwcqk/xxwcqk_idxOntx.do');
      var idxDoc = parseHTML(idxHtml);
      var ndzydmInput = idxDoc.querySelector('input[name="ndzydm"]');
      var ndzydm = ndzydmInput ? ndzydmInput.getAttribute('value') : '';
      var debug = 'ndzydm: ' + ndzydm + '<br>';
      if (!ndzydm) return {error: '未找到培养方案ID', debug: debug + 'idx页长度: ' + idxHtml.length, raw: idxHtml.substring(0, 1000), rows: []};
      // 第二步：查询进度
      var html = await netGet('/jsxsd/xxwcqk/xxwcqkOnkctx.do?ndzydm=' + encodeURIComponent(ndzydm));
      var doc = parseHTML(html);
      debug += '返回长度: ' + html.length + ' 字符<br>表格数: ' + doc.querySelectorAll('table').length;
      // 找包含"课程体系"和"要求学分"的表格
      var tables = doc.querySelectorAll('table');
      var targetTable = null;
      for (var ti = 0; ti < tables.length; ti++) {
        var text = tables[ti].textContent;
        if (text.indexOf('课程体系') >= 0 && text.indexOf('要求学分') >= 0) {
          targetTable = tables[ti];
          break;
        }
      }
      if (!targetTable) return {error: '未找到进度表', debug: debug, raw: html.substring(0, 1000), rows: []};
      var rows = progLeafRows(targetTable);
      debug += '<br>表格行数: ' + rows.length;
      var data = [];
      rows.forEach(function(row) {
        var cells = row.querySelectorAll('td, th');
        var c0text = cells[0].textContent.trim();
        if (cells.length >= 5 && c0text && c0text.indexOf('课程体系') !== 0 && cells[1].textContent.indexOf('要求学分') < 0) {
          var systemText = c0text;
          var system = systemText;
          var attr = '';
          var m = systemText.match(/^(.*?)\(([^)]*)\)$/);
          if (m) { system = m[1]; attr = m[2]; }
          data.push({
            system: system,
            attr: attr,
            required: cells[1].textContent.trim(),
            done: cells[2].textContent.trim(),
            studying: cells[3].textContent.trim(),
            remaining: cells[4].textContent.trim()
          });
        }
      });
      debug += '<br>有效数据行: ' + data.length;
      if (data.length === 0) return {error: '没有有效数据', debug: debug, raw: html.substring(0, 1000), rows: []};
      // 课程并入：学习完成情况明细 + 培养方案及完成情况 + 执行计划 + 计划成绩对应申请（按课程编号合并）
      var detailCourses = [];
      try { detailCourses = parseLearnCourses(doc); } catch (e) {}
      var topyCourses = [], pyfaCourses = [], jhcjCourses = [];
      try { var topyHtml = await netGet('/jsxsd/pyfa/topyfamx'); topyCourses = parseTopyCourses(parseHTML(topyHtml)); } catch (e) {}
      try { var pyfaHtml = await netGet('/jsxsd/pyfa/pyfa_query'); pyfaCourses = parsePyfaCourses(parseHTML(pyfaHtml)); } catch (e) {}
      try { var jcHtml = await netGet('/jsxsd/kscj/jhcjdy_add_right'); jhcjCourses = parseJhcjCourses(parseHTML(jcHtml)); } catch (e) {}
      var courses = mergeProgressCourses({detail: detailCourses, topy: topyCourses, pyfa: pyfaCourses, jhcj: jhcjCourses});
      var srcDebug = '明细 ' + detailCourses.length + ' · 方案 ' + topyCourses.length + ' · 执行计划 ' + pyfaCourses.length + ' · 计划成绩 ' + jhcjCourses.length + ' → 合并 ' + courses.length;
      debug += '<br>' + srcDebug;
      /* 重判「修读中」：靠每门课的修读学期 + 本学期课表原文，两样都是现成的。
         教务自己的「修读中」会误标社会实践/专业实习，也会漏掉本学期重修的大英三/毛概。 */
      var kbText = '';
      try {
        var kbHtml = await netGet('/jsxsd/xskb/xskb_list.do?xnxq01id=' + encodeURIComponent(sem));
        var kbDoc = parseHTML(kbHtml);
        kbText = (kbDoc.body ? kbDoc.body.textContent : kbDoc.textContent) || '';
      } catch (e) {}
      var scoreRows = [];
      try { var scData = await fetchScores(); scoreRows = (scData && scData.courses) || []; } catch (e) {}
      var status = fixProgressStatus(courses, { semester: sem, kbText: kbText, scores: scoreRows });
      debug += '<br>校正：课表 ' + (status.kb ? '有' : '无') + ' · 成绩 ' + scoreRows.length + ' 条 · 在修 ' + status.reading + ' · 重修 ' + status.retake + ' · 待出分 ' + status.pending + ' · 判未修读 ' + status.unread;
      return {rows: data, courses: courses, srcDebug: srcDebug, count: data.length, debug: debug,
        statusFixed: status.ready, semester: sem, retakeCount: status.retake, pendingCount: status.pending};
    }
    case 'exam': {
      /* 考试列表页不用 kksj：它是「考试批次 xqlbmc + 学期 xnxqid」两段筛选，
         只传 kksj 时教务会返回一行「未查询到数据」，看着就像没有考试。
         批次还分两个页面：期末/期初/期中在 xsksap_list，提前期末/平时考察在 xsstk_list。 */
      const sem = params.semester || (typeof selectedSemester === 'function' ? selectedSemester() : '');
      const batches = [
        ['期末', '/jsxsd/xsks/xsksap_list'],
        ['期初', '/jsxsd/xsks/xsksap_list'],
        ['期中', '/jsxsd/xsks/xsksap_list'],
        ['提前期末', '/jsxsd/xsks/xsstk_list'],
        ['平时考察', '/jsxsd/xsks/xsstk_list']
      ];
      const collectExamRows = (html) => {
        const doc = parseHTML(html);
        const table = firstTable(doc);
        if (!table) return [];
        const rows = table.querySelectorAll('tr');
        const headers = [];
        if (rows[0]) rows[0].querySelectorAll('th,td').forEach(h => headers.push(h.textContent.trim()));
        const list = [];
        for (let ri = 1; ri < rows.length; ri++) {
          const cells = rows[ri].querySelectorAll('td');
          if (!cells.length || !cells[0].textContent.trim()) continue;
          const row = {};
          headers.forEach((h,i) => { if (cells[i]) row[h] = cells[i].textContent.trim(); });
          /* 空结果页会把「未查询到数据」写成一行表格数据，别把它当考试 */
          if (/未查询到|没有.*数据/.test(Object.keys(row).map(k => row[k]).join(' '))) continue;
          delete row['操作'];   // 表格最后一列是页面上的“备注”按钮，不是数据
          list.push(row);
        }
        return list;
      };
      const fetchBatch = async (batch, path) => {
        let list = [];
        /* 教务这套列表默认一页全出；只有页面真的出现下一页链接时才继续翻，最多 3 页 */
        for (let page = 1; page <= 3; page++) {
          const paged = 'xqlbmc=' + encodeURIComponent(batch) + '&xnxqid=' + encodeURIComponent(sem) +
            '&xs0101id=&pageIndex=' + page;
          let html = '';
          try { html = await netPost(path, paged); } catch (e) { break; }
          list = list.concat(collectExamRows(html));
          if (!new RegExp('pageIndex=' + (page + 1) + '(?!\\d)').test(html)) break;
        }
        return list;
      };
      /* 五个批次并发拉，老机型同步桥下串行要好几秒；任何一个失败都当空 */
      const groups = [];
      const all = await Promise.all(batches.map(b => fetchBatch(b[0], b[1]).catch(() => [])));
      all.forEach((list, i) => { if (list.length) groups.push([batches[i][0], list]); });
      /* 五个批次全部查完再合并：期末有数据也照样补查提前期末/平时考察，
         否则随堂考、提前考会整块消失。教务偶尔把同一条考试同时挂在多个批次里，
         按 课程编号+时间+考场 去重，保留先出现的那一批（期末优先）。 */
      const seen = Object.create(null);
      const merged = [];
      groups.forEach(gp => {
        const batch = gp[0], list = gp[1];
        list.forEach(row => {
          const code = row['课程编号'] || row['课程代码'] || row['课程名称'] || '';
          const when = row['考试时间'] || row['考试日期'] || '';
          const room = row['考场'] || row['考试教室'] || row['考试地点'] || row['地点'] || '';
          /* 时间、教室都空时（随堂考只给周次/节次的情况）不能只按课程号合并，
             否则同一门课的两场考试会被吞成一条。 */
          const sig = (when || room) ? [code, when, room].join('|') : [code, '#', row['序号'] || row['考试周次'] || ''].join('|');
          if (seen[sig]) return;
          seen[sig] = 1;
          merged.push(Object.assign({批次: batch}, row));
        });
      });
      /* 只有一批有数据时，“批次”这一列没有信息量，去掉 */
      const kinds = [];
      merged.forEach(r => { if (kinds.indexOf(r['批次']) < 0) kinds.push(r['批次']); });
      const exams = kinds.length <= 1 ? merged.map(r => { const c = Object.assign({}, r); delete c['批次']; return c; }) : merged;
      return {exams, count: exams.length, semester: sem};
    }
    case 'profile': {
      // 学籍卡片 - 两种解析方式结合
      var html = await netGet('/jsxsd/grxx/xsxx');
      var doc = parseHTML(html);
      var info = {};
      var allTds = [];
      doc.querySelectorAll('td').forEach(function(td) {
        var txt = td.textContent.trim();
        if (txt && txt !== '\u00a0') allTds.push(txt);
      });
      // 方式1：匹配 "key：value" 格式的单个 td
      allTds.forEach(function(txt) {
        var m = txt.match(/^([^：:]{2,15})[：:]\s*(.+)$/);
        if (m) {
          var k = m[1].trim();
          var v = m[2].trim();
          if (v && v !== '\u00a0') {
            if (!info[k]) info[k] = v;
          }
        }
      });
      // 方式2：两两配对（跳过已经是 "key：value" 的）
      var pending = [];
      allTds.forEach(function(txt) {
        // 如果已经是 key：value 格式，跳过
        if (/^[^：:]{2,15}[：:]/.test(txt)) return;
        pending.push(txt);
      });
      for (var i = 0; i < pending.length - 1; i += 2) {
        var k = pending[i];
        var v = pending[i+1];
        // key 是短文本（2-6字），v 不是 key
        if (k.length >= 2 && k.length <= 6 && v.length > 0 && v !== k) {
          // 排除明显不是 key 的（纯数字太长、包含"信息"等）
          if (!/^\d{6,}$/.test(k) && k.indexOf('信息') < 0 && k.indexOf('情况') < 0) {
            if (!info[k]) info[k] = v;
          }
        }
      }
      return info;
    }
    case 'electives': {
      // 选课结果 - 带学期参数（对齐 Python 脚本）
      var semVal = params.semester || '';
      var postData = 'pageIndex=1&pageSize=500';
      if (semVal) postData += '&xnxqid=' + encodeURIComponent(semVal);
      var html = await netPost('/jsxsd/xkgl/loadXsxkjgList', postData);
      var doc = parseHTML(html);
      var debug = '返回长度: ' + html.length + ' 字符<br>表格数: ' + doc.querySelectorAll('table').length;
      // 找第一个表格
      var table = doc.querySelector('table');
      if (!table) return {electives: [], error: '未找到选课结果表格', debug: debug, raw: html.substring(0, 1000)};
      var rows = table.querySelectorAll('tr');
      debug += '<br>表格行数: ' + rows.length;
      if (rows.length < 2) return {electives: [], error: '未查询到选课结果', debug: debug, raw: html.substring(0, 1000)};
      var headers = [];
      rows[0].querySelectorAll('th,td').forEach(function(h) { headers.push(h.textContent.trim()); });
      debug += '<br>列名: ' + headers.join(', ');
      var list = [];
      for (var ri = 1; ri < rows.length; ri++) {
        var cells = rows[ri].querySelectorAll('td');
        if (!cells.length || !cells[0].textContent.trim()) continue;
        var row = {};
        headers.forEach(function(h, i) { if (cells[i]) row[h] = cells[i].textContent.trim(); });
        list.push(row);
      }
      debug += '<br>有效数据行: ' + list.length;
      return {electives: list, count: list.length, debug: debug};
    }
    case 'empty': {
      // 空教室：一次拉全校教室该周课表矩阵，直接读格子有无内容判断占用
      const sem = params.semester || currentSemester();
      const wk = params.week || currentWeek();
      const body = 'xnxqh='+sem+'&kbjcmsid='+KBJCMSID+'&skyx=&xqid=1&jzwid=&jxlvalue=&skjsid=&skjs=&jsid=&zc1='+wk+'&zc2='+wk+'&jc1=&jc2=';
      const html = await netPost('/jsxsd/kbcx/kbxx_classroom_ifr', body);
      const matrix = parseEmptyMatrix(html);
      if (matrix.error) return {error: matrix.error};
      // 教室全集：优先用缓存的全校教室名单
      const directory = getCache('browse_classroom_' + sem) || getCache('browse_classroom');
      const allRooms = new Set(directory && Array.isArray(directory.data.classrooms) ? directory.data.classrooms : []);
      matrix.rooms.forEach(room => allRooms.add(room.name));
      return {...buildEmptyRooms(matrix.rooms||[], allRooms, wk), semester:sem};
    }
    default: throw new Error('未知查询类型');
  }
}

// 直接读全校教室课表矩阵：行=教室名，列=星期×节次，格子有内容=有课
function parseEmptyMatrix(html) {
  const doc = parseHTML(html);
  const table = firstTable(doc);
  if (!table) return {rooms: [], error: '未找到课表矩阵'};
  const rows = table.querySelectorAll('tr');
  if (rows.length < 2) return {rooms: [], error: '课表为空'};
  // 检测表头行数：第二行全是节次编号(0102/0304...)则跳过
  let dataStart = 1;
  if (rows.length > 1) {
    const c2 = rows[1].querySelectorAll('td, th');
    let allNum = true;
    for (let i = 1; i < c2.length; i++) { if (!/^\d{2,4}$/.test(c2[i].textContent.trim())) { allNum = false; break; } }
    if (allNum) dataStart = 2;
  }
  const rooms = [];
  for (let ri = dataStart; ri < rows.length; ri++) {
    const cells = rows[ri].querySelectorAll('td');
    if (!cells.length) continue;
    const roomName = cells[0].textContent.trim();
    if (!roomName || roomName === '\u00a0') continue;
    const occupied = {}; // occupied[dayIdx0based][perIdx0based] = true
    for (let ci = 1; ci < cells.length; ci++) {
      const txt = cells[ci].textContent.trim();
      const dayIdx = Math.floor((ci-1)/7);
      const perIdx = (ci-1)%7;
      if (dayIdx >= 7) continue;
      if (txt && txt !== '\u00a0') {
        if (!occupied[dayIdx]) occupied[dayIdx] = {};
        occupied[dayIdx][perIdx] = true;
      }
    }
    rooms.push({name: roomName, occupied: occupied});
  }
  return {rooms: rooms};
}

// 空教室计算：rooms=矩阵直接读取的占用信息；allRooms=全校教室全集；week=当前周次
function buildEmptyRooms(rooms, allRooms, week) {
  var w = parseInt(week, 10) || currentWeek();
  function buildingOf(room) { var m = (room||'').match(/^\s*(\d+)/); return m ? m[1] : '其他'; }
  function shortName(room) { return (room||'').split(/[(（]/)[0].trim(); }
  // perIdx(0-6) → 大节(1-6)：0102→1, 0304→2, 0506→3, 0708→4, 0910→5, 11/12→6
  function perToSlot(perIdx) { return perIdx < 5 ? perIdx+1 : 6; }
  // 全集按楼分组（只保留数字开头的教学楼，过滤"其他"）
  var byBuilding = {};
  allRooms.forEach(function(r) {
    var b = buildingOf(r), sn = shortName(r);
    if (b === '其他') return;
    if (!byBuilding[b]) byBuilding[b] = {};
    byBuilding[b][sn] = true;
  });
  // 从矩阵占用构建 occ[building][day1based][slot1based] = {shortRoom:true}
  var occ = {};
  rooms.forEach(function(rm) {
    var b = buildingOf(rm.name), sn = shortName(rm.name);
    if (b === '其他') return;
    Object.keys(rm.occupied).forEach(function(dayIdx) {
      Object.keys(rm.occupied[dayIdx]).forEach(function(perIdx) {
        var day = parseInt(dayIdx,10)+1;
        var slot = perToSlot(parseInt(perIdx,10));
        if (!occ[b]) occ[b] = {};
        if (!occ[b][day]) occ[b][day] = {};
        if (!occ[b][day][slot]) occ[b][day][slot] = {};
        occ[b][day][slot][sn] = true;
      });
    });
  });
  var buildings = [];
  Object.keys(byBuilding).sort(function(a,b){
    return parseInt(a,10)-parseInt(b,10);
  }).forEach(function(b) {
    var all = Object.keys(byBuilding[b]).sort();
    var grid = [];
    for (var sl=1; sl<=6; sl++) {
      var row = [];
      for (var day=1; day<=5; day++) {
        var busy = (occ[b] && occ[b][day] && occ[b][day][sl]) ? occ[b][day][sl] : {};
        row.push(all.filter(function(sn){ return !busy[sn]; }));
      }
      grid.push(row);
    }
    buildings.push({building: b, label: b+'教', rooms: all, grid: grid});
  });
  return {buildings: buildings, week: w};
}

// ============ 缓存 ============
const CK = 'jwxt_cache_';
function activePersonalCachePrefix() { return CK + 'self_u' + (activeAccountScope() || 'guest') + '_' + selectedSemester() + '_'; }
function isActivePersonalCacheKey(key, semesterPrefix = activePersonalCachePrefix()) {
  if (!key || !key.startsWith(CK + 'self_u')) return false;
  if (key.startsWith(semesterPrefix)) return true;
  var prefix=CK+'self_u'+(activeAccountScope()||'guest')+'_';
  if(key.indexOf(prefix)!==0||!/^w\d+(?:_d[1-7])?$/.test(key.slice(prefix.length)))return false;
  try{var item=JSON.parse(localStorage.getItem(key)||'null');
    if(!item||!item.t)return false;
    /* 缓存里已经显式带了学期，不必再用“写入日期落在哪个学期”去卡它，
       否则查看过去学期时每一份缓存都会被判成过期；
       但必须确认缓存本身属于当前所选学期，不能拿别的学期的课表来充数。 */
    var sem = selectedSemester();
    var d = item.data || null;
    if (d && d.semester && String(d.semester) !== sem) return false;
    if (!d && !item.t) return false;
    if (d && !d.semester && String(key).indexOf(sem) < 0) return false;
    return true;}catch(e){return false;}
}
function personalCacheKeys(semester = selectedSemester()) {
  const prefix = CK + 'self_u' + (activeAccountScope() || 'guest') + '_' + semester + '_';
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (isActivePersonalCacheKey(key, prefix)) keys.push(key);
  }
  return keys;
}
function hasCachePrefix(prefix) {
  for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) return true; }
  return false;
}
function cacheKey(type, params) {
  params=Object.assign({},params||{});
  // The same normalization applies to query, reload, week swipe and day view.
  if(type==='self'&&!params.semester&&typeof currentSemester==='function')params.semester=currentSemester();
  if(params.week)params.week=String(parseInt(params.week,10)||params.week);
  var k = type;
  if (['self','score','gpa','progress','exam','electives'].indexOf(type) >= 0 && typeof activeAccountScope === 'function') k += '_u' + (activeAccountScope() || 'guest');
  if (params && params.name) k += '_' + params.name;
  if (params && params.semester) k += '_' + params.semester;
  if (params && params.week) k += '_w' + params.week;
  if (params && params.weekday) k += '_d' + params.weekday;
  return k;
}
/* 整学期课表一条就是几百 KB 到 1MB，localStorage 里存的是 JSON 字符串。
   同一份缓存在一次会话里会被反复读（切周、切星期、渲染、缓存面板统计），
   每次都 JSON.parse 一遍会把主线程卡住——这正是“内存高时点不动”的体感来源之一。
   这里加一层内存缓存：同一进程内只解析一次，写入时同步更新。 */
var _CACHE_MEM = Object.create(null);
var cacheRevision = 0;
function _cacheMemClear() { _CACHE_MEM = Object.create(null); cacheRevision++; }

// 精确读一条。磁盘上的旧记录在首次使用时迁移，枚举时不会误读星期回退项。
function readStoredCache(key) {
  if (_CACHE_MEM[key] !== undefined) return _CACHE_MEM[key];
  try {
    var item=JSON.parse(localStorage.getItem(CK+key)||'null');
    // 保留没有解析器版本号的旧缓存，只有显式不兼容的记录才移除。
    if (item && item.data != null && item.pv == null) {
      item.pv = PARSER_VER;
      try { localStorage.setItem(CK + key, JSON.stringify(item)); cacheRevision++; } catch (e) {}
    }
    if (item && item.pv !== PARSER_VER) {
      localStorage.removeItem(CK + key);
      cacheRevision++;
      return null;
    }
    if (!item || item.data == null || item.data.error) return null;
    _CACHE_MEM[key] = item;
    return item;
  } catch (e) { return null; }
}
function getCache(k) {
  var cached = readStoredCache(k);
  if (cached) return cached;
  // Whole-week caches can satisfy a day filter without a new network request.
  var day=k.match(/_d([1-7])$/);
  if(day){cached=getCache(k.replace(/_d[1-7]$/,''));if(cached&&Array.isArray(cached.data.courses))return Object.assign({},cached,{data:Object.assign({},cached.data,{courses:cached.data.courses.filter(function(c){return Number(c.weekday)===Number(day[1]);})})});}
  // Recover only account-scoped, current-semester caches from the old key format.
  var old=k.match(/^self_u([^_]+)_(\d{4}-\d{4}-[12])(_w\d+(?:_d\d)?)$/);
  if(old&&old[1]===(activeAccountScope()||'guest')&&old[2]===selectedSemester()){
    cached=readStoredCache('self_u'+old[1]+old[3]);
    if(cached&&cached.t)return cached;
  }
  return null;
}
function semesterForDate(date){var y=date.getMonth()>=7?date.getFullYear():date.getFullYear()-1;return y+'-'+(y+1)+'-'+(date.getMonth()>=7?'1':'2');}
function setCache(k, v) {
  if (v == null || v.error) return false;
  var item = {data:v, t:Date.now(), pv:PARSER_VER};
  var payload = JSON.stringify(item);
  try {
    localStorage.setItem(CK + k, payload);
  } catch (e) {
    if (!isQuotaError(e) || !writeCacheWithEviction(CK + k, payload)) {
      scheduleTip('查询成功，但离线缓存保存失败。请检查存储空间或清理不需要的缓存。');
      return false;
    }
  }
  _CACHE_MEM[k] = item;
  cacheRevision++;
  try { if (typeof rememberRecentCache === 'function') rememberRecentCache(k); } catch (e) {}
  return true;
}
/* V361：旧版按学期存的成绩缓存（每门只有一条、缺补考/重修那几行）作废，开机清掉 */
function dropLegacySemesterScoreCaches() {
  try {
    var kill = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && /^jwxt_cache_score_(?:u[^_]+_)?\d{4}-\d{4}-[12]$/.test(k)) kill.push(k);
    }
    kill.forEach(function (k) { localStorage.removeItem(k); });
    if (kill.length) cacheRevision++;
  } catch (e) {}
}
function isQuotaError(error) {
  return error && (error.name === 'QuotaExceededError' || error.code === 22);
}
function writeCacheWithEviction(key, payload) {
  const candidates = [];
  const removed = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k === key || !k.startsWith(CK)) continue;
      const raw = localStorage.getItem(k);
      if (raw === null) continue;
      let time = 0;
      try { time = (_CACHE_MEM[k.slice(CK.length)] || JSON.parse(raw)).t || 0; } catch (e) {}
      candidates.push({k, raw, time});
    }
    candidates.sort((a,b) => a.time - b.time);
    for (const entry of candidates) {
      if (localStorage.getItem(entry.k) !== entry.raw) continue;
      localStorage.removeItem(entry.k);
      removed.push(entry);
      delete _CACHE_MEM[entry.k.slice(CK.length)];
      cacheRevision++;
      try {
        localStorage.setItem(key, payload);
        return true;
      } catch (e) {
        if (!isQuotaError(e)) break;
      }
    }
  } catch (e) {}
  // 单条结果超过配额时尽量恢复原数据；其他窗口新写入的键优先保留。
  for (const entry of removed) {
    try { if (localStorage.getItem(entry.k) === null) localStorage.setItem(entry.k, entry.raw); } catch (e) {}
  }
  return false;
}
// ============ 页面切换 ============
function showView(v, pushHistory) {
  if (v === 'main') v = 'result'; /* 主视图即课表 */
  try { if (typeof clearLocateRing === 'function') clearLocateRing(); } catch (e) {}
  var prevView = S.view;
  transition(v);   /* #9：非法状态/转移在这里抛错，不再静默进入半空白 */
  // 结果页时查询/浏览面板变成浮窗，不隐藏
  document.getElementById('querySection').style.display = v === 'result' ? '' : (v === 'main' ? '' : 'none');
  document.getElementById('browseNav').style.display = v === 'result' ? '' : (v === 'main' ? '' : 'none');
  document.getElementById('resultSection').classList.toggle('hidden', v !== 'result');
  var bb = document.getElementById('backBtn');
  if (bb) bb.classList.toggle('show', v !== 'main');
  document.body.classList.toggle('in-result', v === 'result');
  if (v !== 'result') { document.body.classList.remove('schedule-result'); document.getElementById('backCurrentWeek').hidden = true; }
  // 结果页计算过的内联高度与坐标必须返回课表时清除。
  if (v !== 'result' && prevView === 'result') resetFloatLayout();
  // 进结果页时收起所有浮窗
  if (v === 'result') {
    collapseFloats();
    // 强制隐藏查询/浏览的卡片内容
    var qs = document.getElementById('querySection');
    var bn = document.getElementById('browseNav');
    if (qs) { qs.classList.remove('open'); }
    if (bn) { bn.classList.remove('open'); }
  }
  window.scrollTo(0, 0);
  /* 页面历史改由 JwxtNav 返回栈管理（V347），不再往 WebView history 里压零散记录 */
}
function closeBrowse() {
  if (window.JwxtNav) JwxtNav.removeOverlay('browse');
  browseRequest++;
  if (_browsePaint) {
    _browsePaint.cancel();
    _browsePaint = null;
  }
  var input = document.getElementById('browseSearch');
  if (document.activeElement === input) input.blur();
  sheetClose(document.getElementById('browseSection'), document.getElementById('browseOverlay'));
}
function goBack() {
  /* 统一走返回栈：先关最上层弹层/浮窗，再回到上一个页面 */
  if (typeof window.__jwxtBack === 'function') return window.__jwxtBack();
  if (!document.getElementById('browseSection').classList.contains('hidden')) { closeBrowse(); return; }
}
// 浏览器/系统返回事件也并入同一套返回栈
window.addEventListener('popstate', function() {
  try { if (typeof window.__jwxtBack === 'function') window.__jwxtBack(); } catch (e) {}
});

// ============ 初始化 ============
function init() {
  try { dropLegacySemesterScoreCaches(); } catch (e) {}
  try {
    // 沉浸式状态栏：读取状态栏高度(物理px)，除以density换算为CSS px(dp)，给顶部topbar预留padding
    if (window.Android && Android.getStatusBarHeight) {
      const sbPx = parseInt(Android.getStatusBarHeight(), 10) || 0;
      const dpr = window.devicePixelRatio || 1;
      let sbDp = Math.round(sbPx / dpr);
      // 安卓 15 上 getStatusBarHeight 可能取到 0，取不到时按常见状态栏高度兜底，避免顶部被压
      if (!(sbDp > 0)) sbDp = 28;
      document.documentElement.style.setProperty('--sb', sbDp + 'px');
    }
  } catch (e) {}

  try {
    // 底部手势条：WebView 里 env(safe-area-inset-bottom) 常为 0，用视口差值兜底
    var sab = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0;
    if (!sab && window.Android) {
      var gap = (window.screen.height || 0) - (window.innerHeight || 0) - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb')) || 0);
      sab = gap > 0 && gap < 80 ? gap : 24;
      document.documentElement.style.setProperty('--sab', sab + 'px');
    }
  } catch (e) {}
  /* 账号只记在本地用于区分缓存目录，页面上没有输入框可回填 */

  // 启动时不再做网络校验：只读本地会话标记，首屏不等任何 HTTPS 往返
  // （原来的 silentSessionCheck() 走原生同步请求，会把首帧卡住数秒；会话失效由查询路径兜底提示）
  try { if (localStorage.getItem('jwxt_login') === '1') S.loggedIn = true; } catch (e) {}
  try { setSessionFlagNative(S.loggedIn); } catch (e) {}

  /* 登录状态统一同步到「设置 → 账号」，顶栏与结果页不再有登录按钮 */
  try { refreshAccountUI(); } catch (e) {}

  restoreTheme();

  // 查询类型：卡片式按钮组
  const typeGrid = document.getElementById('typeGrid');
  TYPES.forEach(t => {
    const btn = document.createElement('button');
    btn.type='button';
    btn.className = 'type-btn' + (t.v === 'self' ? ' active' : '');
    btn.dataset.v = t.v;
    btn.textContent = t.l;
    if (t.v === 'self') {
      /* 「我的课表」右侧的 ↗：点它直接打开本周课表，不用再点“查询” */
      var go = document.createElement('span');
      go.className = 'type-go';
      go.textContent = '↗';
      go.title = '直接打开本周课表';
      go.onclick = function (e) {
        e.stopPropagation();
        selectType('self');
        /* 直接落到「表格课表」而不是列表：用户点 ↗ 的预期就是看到这一周的格子课表 */
        S.scheduleForm = 'grid';
        /* ↗ 的语义永远是“本学期、本周”：正看着过去学期时也要先切回当前学期，
           否则 currentWeek() 会返回 1（非当前学期按第 1 周算），跳到别的学年去 */
        var curSem = currentSemester();
        if (selectedSemester() !== curSem) {
          S.semester = curSem;
          try { localStorage.setItem('jwxt_sem_sel', curSem); } catch (err) {}
          var semSel = document.getElementById('querySemester');
          if (semSel) semSel.value = curSem;
          try { SEMESTER_START = new Date(semesterStartDate() + 'T00:00:00'); } catch (err) {}
        }
        var w = currentWeek();
        var wk = document.getElementById('queryWeek');
        if (wk) wk.value = String(w);
        /* 点击反馈：按钮闪一下描边 + 顶部提示，和随后的页面跳转连起来 */
        btn.classList.remove('jump');
        void btn.offsetWidth;
        btn.classList.add('jump');
        setTimeout(function () { btn.classList.remove('jump'); }, 600);
        /* 跳转前把查询参数浮层收回去，否则跳完还挡在课表上 */
        var qs = document.getElementById('querySection');
        if (qs) {
          qs.classList.remove('open');
          var qcard = qs.querySelector('.card'); if (qcard) qcard.style.display = '';
          var qtab = qs.querySelector('.fd-tab'); if (qtab) qtab.style.display = '';
        }
        scheduleTip('正在打开第 ' + w + ' 周课表');
        runQuery(false);
      };
      btn.appendChild(go);
    }
    btn.onclick = function() { selectType(t.v); };
    typeGrid.appendChild(btn);
  });

  /* 查询面板不填周次时默认当前周：输入框直接显示当前周，语义更明确 */
  try {
    var wkDefault = document.getElementById('queryWeek');
    if (wkDefault && !wkDefault.value) wkDefault.value = String(currentWeek());
  } catch (e) {}
  /* 恢复上次选中的学期 */
  try { S.semester = selectedSemester(); } catch (e) {}
  var _semEl = document.getElementById('tbSemText');
  if (_semEl) _semEl.textContent = semesterLongLabel(selectedSemester());

  const semSel = document.getElementById('querySemester');
  /* 与「选择学期」面板共用同一份官网学期列表（jxzl 页下拉），
     不再按学年自己拼出官网没有的“未来学期”，两处口径保持一致。 */
  function fillSemesterSelect(list) {
    if (!semSel) return;
    var items = (list && list.length) ? list.slice() : [];
    var cur = selectedSemester();
    if (!items.some(function (it) { return it.v === cur; }) && /^\d{4}-\d{4}-\d{1,2}$/.test(cur)) {
      items.unshift({ v: cur, label: semesterLabel(cur) });
    }
    semSel.innerHTML = '';
    items.forEach(function (it) {
      var o = document.createElement('option');
      o.value = it.v;
      o.textContent = it.label + '（' + it.v + '）';
      semSel.appendChild(o);
    });
    semSel.value = cur;
    syncScoreSemesterOption();
  }
  fetchSemesterList(fillSemesterSelect);
  semSel.onchange = function () {
    if (S.queryType === 'score') setScoreAll(semSel.value === '');
    if (semSel.value) applyQuerySemester(semSel.value);
  };

  // 检查缓存
  checkCacheStatus();

  // 设置面板初始化
  document.getElementById('semesterStartInput').value = semesterStartDate();
  document.getElementById('semesterWeeksInput').value = semesterWeekCount();
  syncOpenModeUI();
  const nsw = document.getElementById('notifySwitch');
  if (nsw) nsw.classList.toggle('on', (localStorage.getItem('jwxt_notify_on') || '1') !== '0');
  try { syncRememberPwdUI(); } catch (e) {}
  /* 设置页的缓存清单改为“打开设置时才算”（showTab('settings') 已经会算），
     否则每次开机都要把全部离线缓存 JSON 解析一遍，缓存越多启动越慢 */
  showTab('main');

  // 今日课程：延后到空闲时段算，别和首屏抢时间
  var _deferBoot = function(){
    try { refreshToday(); } catch (e) {}
    /* 名录排序要用的中文排序器在这里先热起来，别让用户点开名录时才付这 50ms */
    try { warmZhCollator(); } catch (e) {}
  };
  if (window.requestIdleCallback) requestIdleCallback(_deferBoot, {timeout: 900});
  else setTimeout(_deferBoot, 200);
  initFloatDrag();
  initWeekSwipe();
  try { initEmptySwipe(); } catch (e) {}
  try {
    /* 启动落点固定是「我的课表」，不管登录没登录：
       - 已登录 → 有网就拉最新，没网用缓存
       - 未登录 → 直接看已缓存的那份；没缓存就是一张“未登录”空态卡，
         登录入口在 设置 → 账号（顶部不再有登录按钮，也不再弹网页登录框） */
    var _st = takeReturnState();
    if (!(_st && restoreReturnState(_st)) && window.__gotoSchedule) window.__gotoSchedule();
  } catch (e) {}
  /* 冷启动兜底：WebView 若把上次的 #settings 带回来，直接清掉并落回课表，
     不让用户一打开就卡在设置页 */
  try {
    if (location.hash === '#settings') history.replaceState({ view: 'result' }, '', location.pathname + location.search);
  } catch (e) {}
  try {
    if (document.body.classList.contains('show-settings')) showTab('main', true);
  } catch (e) {}
  document.body.classList.remove('booting');
  try { bootDiag(); } catch (e) {}
}

// 每次打开 App 刷新"今日课程"常驻通知（ongoing，一直显示在通知栏，点击跳本周课表）
// 校历第1周周一（用于计算当前教学周）；新学期开学需更新此日期
var SEMESTER_START = new Date(semesterStartDate() + 'T00:00:00');
function currentWeek() {
  /* 非当前学期：“本周”没有意义，统一从第 1 周看起 */
  try { if (selectedSemester() !== currentSemester()) return 1; } catch (e) {}
  var diff = Math.floor((new Date() - SEMESTER_START) / 86400000);
  return Math.min(semesterWeekCount(), Math.max(1, Math.floor(diff / 7) + 1));
}
// 支持范围、列表、多段范围以及单/双周标记。
function weekInRange(expr, cw) {
  if (!expr) return true;
  var s = String(expr).replace(/[，、；;]/g, ',').replace(/第/g, '');
  var both = /单双/.test(s), odd = !both && /单周?|奇数周?/.test(s), even = !both && /双周?|偶数周?/.test(s);
  if (odd && cw % 2 === 0 || even && cw % 2 === 1) return false;
  var ranges = [], re = /(\d+)\s*(?:-|~|至|到)\s*(\d+)/g, m;
  while ((m = re.exec(s))) ranges.push([parseInt(m[1],10), parseInt(m[2],10)]);
  var remainder = s.replace(re, ' ').replace(/单周?|双周?|奇数周?|偶数周?|周/g, ' ');
  var nums = (remainder.match(/\d+/g) || []).map(function(n){return parseInt(n,10);});
  if (ranges.length) return ranges.some(function(r){return cw >= Math.min(r[0],r[1]) && cw <= Math.max(r[0],r[1]);}) || nums.indexOf(cw) >= 0;
  if (nums.length) return nums.indexOf(cw) >= 0;
  return true;
}
function todayPersonalCourses(week = currentWeek()) {
  const weekday = new Date().getDay() || 7;
  const courses = [];
  for (const k of personalCacheKeys()) {
    const item = readStoredCache(k.slice(CK.length));
    if (!item || !Array.isArray(item.data.courses)) continue;
    item.data.courses.forEach(c => {
      if (c.weekday === weekday && (!c.week || weekInRange(c.week, week))) courses.push(c);
    });
  }
  return courses;
}
function refreshToday() {
  const courses = todayPersonalCourses();
  renderTodayCourses(courses);
  refreshOngoing(courses);
}
function refreshOngoing(courses) {
  try {
    if (!(window.Android && Android.showNotification)) return;
    if ((localStorage.getItem('jwxt_notify_on') || '1') === '0') return;
    const cw = currentWeek();
    const items = [];
    const seen = new Set();
    (courses || todayPersonalCourses(cw)).forEach(c => {
      if (!c.name) return;
      const key = [c.name, c.period || c.periodLabel || '', c.teacher || '', c.classroom || ''].join('|');
      if (seen.has(key)) return;
      seen.add(key);
      items.push(c.name + (c.teacher ? ' ' + c.teacher : '') + (c.classroom ? '·' + c.classroom : ''));
    });
    const uniq = items.slice(0, 3);
    let text;
    if (items.length) text = '今日(第' + cw + '周) ' + items.length + '门课：' + uniq.join('、');
    else text = '今日(第' + cw + '周)无课';
    Android.showNotification('今日课程', text, true);
  } catch (e) {}
}

// 通知权限授予后补发常驻通知
window.__retryNotif = function() { refreshOngoing(); };

// 通知点击跳转：进入本人课表本周表格
/* 去官网/系统页面前记住“当前在哪个页面、什么条件、滚到哪”，回来原样恢复 */
function saveReturnState(){
  try{
    var inRes = document.body.classList.contains('schedule-result') || document.body.classList.contains('in-result');
    var qwEl = document.getElementById('queryWeek');
    var qwdEl = document.getElementById('queryWeekday');
    var nmEl = document.getElementById('queryName');
    localStorage.setItem('jwxt_return_state', JSON.stringify({
      page: document.body.classList.contains('show-settings') ? 'settings' : (inRes ? 'result' : 'main'),
      type: (S.lastPerformedType || S.queryType || ''),
      semester: (typeof selectedSemester === 'function' ? selectedSemester() : ''),
      /* 空值代表“本周”，必须固化成具体周次，否则返回时无法判断回哪一周 */
      week: (qwEl && qwEl.value) || (S.emptyWeek ? String(S.emptyWeek) : '') || String(currentWeek()),
      weekday: (qwdEl && qwdEl.value) || '',
      name: (nmEl && nmEl.value) || (S.lastParams && S.lastParams.name) || '',
      scoreAll: S.lastPerformedType === 'score' && S.scoreAll,
      form: S.scheduleForm || 'grid',
      view: S.scheduleView || 'week',
      scroll: window.pageYOffset || document.documentElement.scrollTop || 0,
      ts: Date.now()
    }));
  }catch(e){}
}
/* 页面隐藏/被回收前也记录一次：不只“打开官网”这一条路径，任何重载都能回到原位 */
try{
  if (typeof window !== 'undefined' && !window.__retStateHook){
    window.__retStateHook = true;
    var _saveOnHide = function(){ try{ if (typeof saveReturnState === 'function') saveReturnState(); }catch(e){} };
    window.addEventListener('pagehide', _saveOnHide);
    document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'hidden') _saveOnHide(); });
  }
}catch(e){}

function takeReturnState(){
  try{
    var raw = localStorage.getItem('jwxt_return_state'); if(!raw) return null;
    localStorage.removeItem('jwxt_return_state');
    var st = JSON.parse(raw);
    if(!st || !st.ts || Date.now() - st.ts > 4*3600*1000) return null;  // 超过 4 小时当冷启动
    return st;
  }catch(e){ return null; }
}
function restoreReturnState(st){
  try{
    if(st.semester){
      S.semester = st.semester;
      localStorage.setItem('jwxt_sem_sel', st.semester);
      try{
        var semSel = document.getElementById('querySemester'); if(semSel) semSel.value = st.semester;
        var tb = document.getElementById('tbSemText');
        if(tb && typeof semesterLongLabel === 'function') tb.textContent = semesterLongLabel(st.semester);
      }catch(e){}
    }
    if(st.form) S.scheduleForm = st.form;
    if(st.type) selectType(st.type);
    var qw = document.getElementById('queryWeek'); if(qw && st.week) qw.value = st.week;
    var qwd = document.getElementById('queryWeekday'); if(qwd && st.weekday) qwd.value = st.weekday;
    var nm = document.getElementById('queryName'); if(nm && st.name) nm.value = st.name;

    /* 设置页：原样回到设置 */
    if(st.page === 'settings'){ showTab('settings', true); return true; }
    /* 主页面：停在这一页，不再强跳课表 */
    if(st.page === 'main' && !st.type){ showTab('main', true); return true; }

    var SCHEDULE_TYPES = ['self','teacher','classroom','class','course'];
    if(st.page === 'result' && st.type){
      if(SCHEDULE_TYPES.indexOf(st.type) >= 0){
        var wk = st.week ? parseInt(st.week,10) : 0;
        if(st.type === 'self' && window.__gotoSchedule){
          window.__gotoSchedule({week: wk, type: 'self', form: st.form || 'grid', view: st.view || 'week'});
          return document.body.classList.contains('schedule-result');
        }
        /* 教师/教室/班级/课程课表：按离开时的类型和条件重跑，命中缓存即还原，
           不能像以前那样一律塞进“我的课表”，否则会跳到默认课表界面 */
        if(typeof runQuery === 'function'){
          selectType(st.type);
          if(st.form) S.scheduleForm = st.form;
          var qw2 = document.getElementById('queryWeek'); if(qw2 && wk) qw2.value = String(wk);
          var qwd2 = document.getElementById('queryWeekday'); if(qwd2) qwd2.value = st.weekday || '';
          var nm2 = document.getElementById('queryName'); if(nm2 && st.name) nm2.value = st.name;
          document.body.classList.toggle('sched-list', (st.form || 'grid') === 'list');
          showTab('main', true);
          setTimeout(function(){ try{ runQuery(false); }catch(e){} }, 0);
          return true;
        }
      } else if(typeof runQuery === 'function'){
        /* 成绩/空教室/考试等结果页：按离开前的条件重跑，命中缓存会瞬间还原 */
        if (st.type === 'score') setScoreAll(!!st.scoreAll);
        if(st.type === 'empty' && st.week) S.emptyWeek = parseInt(st.week,10) || 0;
        showTab('main', true);
        setTimeout(function(){ try{ runQuery(false); }catch(e){} }, 0);
        return true;
      }
    }
    /* 离开时在主页面/设置：就停在主页面，不再因为“上次查过课表”把人拽进课表页 */
    if(st.page === 'main'){ showTab('main', true); return true; }
  }catch(e){}
  return false;
}

window.__gotoSchedule = function(opt) {
  /* 未登录也允许进课表：有缓存就显示缓存，没有就显示未登录空态 */
  try {
    if (window.JwxtNav) JwxtNav.beginHome();
    var wantWeek = (opt && opt.week) ? opt.week : 0;
    let best = null, bestT = -1, bestWeek = 0;
    for (const k of personalCacheKeys()) {
      const obj = readStoredCache(k.slice(CK.length));
      /* 指定周次时优先命中该周的缓存（从官网返回要回到原周，而不是拿最新周充数） */
      if (obj && obj.data) {
        const km = String(k).match(/_w(\d+)(?:_d[1-7])?$/);
        if (wantWeek && km && parseInt(km[1], 10) === wantWeek && !(best && bestWeek === wantWeek)) {
          best = obj.data; bestT = obj.t; bestWeek = wantWeek; continue;
        }
      }
      if (obj && obj.data && !(wantWeek && bestWeek === wantWeek) && obj.t > bestT) {
        bestT = obj.t; best = obj.data;
        const m = String(k).match(/_w(\d+)(?:_d[1-7])?$/);
        bestWeek = m ? parseInt(m[1], 10) : 0;
      }
    }
    if (!best) {
      selectType('self'); S.scheduleForm = 'grid';
      const qw0 = document.getElementById('queryWeek'); if (qw0) qw0.value = wantWeek ? String(wantWeek) : String(currentWeek());
      const qwd = document.getElementById('queryWeekday'); if (qwd) qwd.value = '';
      /* 先把课表骨架画出来，页面立刻是「我的课表」（body.schedule-result 到位，横滑手势才接得上），
         再去拉数据；否则首帧停在“查询中”，横滑是死的，要等一次手动切周才恢复 */
      showView('result', true);
      renderResult('self', { courses: [] });
      if (window.JwxtNav) JwxtNav.expectHomeQuery();
      runQuery();
      return;
    }
    selectType('self'); S.scheduleForm = (opt && opt.form) ? opt.form : 'grid';
    S.scheduleView = (opt && opt.view) ? opt.view : 'week';
    /* 形态（周/日）要跟着离开时的那一屏走，不能一律按周课表重画 */
    document.body.classList.toggle('sched-list', S.scheduleForm === 'list');
    /* 缓存是哪一周的就落到哪一周，否则会拿“第1周”去筛第12周的缓存，看着就像没加载 */
    const qw = document.getElementById('queryWeek');
    /* 启动一律落在“当前周”；只有缓存本身是某一周的旧格式时才跟着那一周 */
    if (qw) qw.value = String(wantWeek || bestWeek || currentWeek());
    const qwd = document.getElementById('queryWeekday'); if (qwd) qwd.value = '';
    document.getElementById('cacheNotice').classList.remove('hidden');
    showView('result', true);
    document.getElementById('resultLabel').textContent = '我的课表' + ((wantWeek || bestWeek) ? '' : ' (本周)');
    renderResult('self', best);
  } catch (e) {}
};

function setRefreshBusy(on) {
  document.querySelectorAll('.js-refresh').forEach(function (b) {
    b.classList.toggle('busy', on);
    if (b.tagName === 'BUTTON') b.disabled = on;
  });
}

// 今日课程横向滚动（读本人课表各周缓存中今天(weekday)的课）
function todaySpan(c) {
  let n = (c.period || '').match(/\d{2}/g); if (!n) n = (c.periodLabel || '').match(/\d+/g);
  if (n && n.length) return parseInt(n[0], 10); return 99;
}
