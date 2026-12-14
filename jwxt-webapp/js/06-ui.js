// Keep the refresh indicator active while an explicit refresh is running.
const queryWithCache = runQuery;
let refreshes = 0;
runQuery = async function (forceRefresh, offlineKey, semesterChanged) {
  if (!forceRefresh) return queryWithCache(false, offlineKey, semesterChanged);
  refreshes++;
  setRefreshBusy(true);
  try {
    return await queryWithCache(true, offlineKey, semesterChanged);
  } finally {
    if (--refreshes === 0) setRefreshBusy(false);
  }
};

/* ===== 06-ui ===== 原 index.html 内联脚本第 3104-3580 行（顺序分片，逻辑未改） */
function copyCourseInfo(all) {
  var c = S.detailCourse || (S.lastCourses || [])[S.detailIdx];
  if (!c) return;
  var parts = [];
  if (c.name) parts.push(c.name);
  if (c.periodLabel) parts.push(c.periodLabel);
  /* 复制全部以前漏了「星期几」，粘出去只看得见节次、不知道是哪天 */
  var wd = c.weekdayName || c.weekday_name ||
           (c.weekday ? '星期' + ['一','二','三','四','五','六','日'][Number(c.weekday) - 1] : '');
  if (wd) parts.push('星期: ' + wd);
  if (c.teacher) parts.push('教师: ' + c.teacher);
  if (c.classroom) parts.push('教室: ' + c.classroom);
  if (c.classes) parts.push('班级: ' + c.classes);
  if (c.week) parts.push('周次: ' + c.week);
  var text = all ? parts.join('\n') : (c.classroom || (c.name || ''));
  var ok = doCopy(text);
  alert(ok ? ('已复制：' + text) : '复制失败');
}

function doCopy(text) {
  try {
    if (window.Android && typeof Android.copy === 'function') {
      Android.copy(text); return true;
    }
  } catch(e) {}
  try {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0';
    ta.style.width = '1px'; ta.style.height = '1px'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
    var ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch(e2) { return false; }
}

/* ============ 课程详情面板：拖动调高度 / 长按复制 / 单击跳转 ============ */
var DETAIL_H_KEY = 'jwxt_detail_h';
function openDetailSheet(title, html) {
  var sec = document.getElementById('detailSection');
  if (!sec.classList.contains('sheet-visible')) {
    var saved = 0;
    try { saved = parseInt(localStorage.getItem(DETAIL_H_KEY), 10); } catch (e) {}
    sec.style.height = saved > 0 ? saved + 'px' : '';
  }
  hideDetailPicker();
  document.getElementById('detailTitle').textContent = title;
  var body = document.getElementById('detailBody');
  body.innerHTML = html;
  body.scrollTop = 0;
  ensureDetailResize(sec);
  sheetOpen(sec, document.getElementById('detailOverlay'), 'flex');
}

function ensureDetailResize(sec) {
  var grab = document.getElementById('dtGrab');
  if (grab._inited) return;
  grab._inited = true;
  var pointer = null, startY, startHeight, startStyle, desiredHeight, minHeight, maxHeight;

  grab.addEventListener('pointerdown', function (event) {
    if (!event.isPrimary || event.button !== 0 || !sec.classList.contains('sheet-visible')) return;
    pointer = event.pointerId;
    grab.setPointerCapture(pointer);
    startY = event.clientY;
    startStyle = sec.style.height;
    startHeight = desiredHeight = sec.offsetHeight;
    maxHeight = Math.floor(window.innerHeight * .92);
    minHeight = Math.min(200, startHeight, maxHeight);
  });
  grab.addEventListener('pointermove', function (event) {
    if (event.pointerId !== pointer) return;
    desiredHeight = startHeight + startY - event.clientY;
    sec.style.height = Math.max(minHeight, Math.min(maxHeight, desiredHeight)) + 'px';
  });
  grab.addEventListener('pointerup', function (event) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    if (desiredHeight < minHeight - 64) {
      closeDetail();
    } else if (Math.abs(desiredHeight - startHeight) > 3) {
      try { localStorage.setItem(DETAIL_H_KEY, String(sec.offsetHeight)); } catch (e) {}
    } else {
      sec.style.height = startStyle;
    }
  });
  grab.addEventListener('lostpointercapture', function (event) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    sec.style.height = startStyle;
  });
}
/* 字段原始值：教师/班级可能不止一个，教室按官网名单原样保留（名单里就带括号说明） */
function detailValues(k) {
  var c = S.detailCourse; if (!c) return [];
  var raw = k === 'teacher' ? (typeof detailTeacherName === 'function' ? detailTeacherName(c, S.detailContext?.week) : (c.teacherAll || c.teacher || ''))
          : k === 'class' ? (c.classes || '')
          : k === 'course' ? (c.name || '')
          : k === 'classroom' ? (c.classroom || '') : '';
  /* 教室和课程名不拆：教室常带括号说明，课程名本身就是一整串 */
  if (k === 'classroom' || k === 'course') return raw ? [String(raw).trim()] : [];
  return String(raw).split(/[、,，;；\/\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
}
var DETAIL_LABEL = { teacher: '教师', classroom: '教室', class: '班级' };
function showDetailPicker(k, vals) {
  var box = document.getElementById('dtPick'); if (!box) return;
  box.innerHTML = '<div class="dt-pick-h">查哪位' + (DETAIL_LABEL[k] || '') + '的课表' +
    '<button type="button" onclick="hideDetailPicker()">取消</button></div>' +
    vals.map(function (v) {
      return '<button type="button" class="dt-pick-i" data-k="' + k + '" data-v="' + esc(v) + '">' + esc(v) + '</button>';
    }).join('');
  box.classList.add('show');
}
function hideDetailPicker() {
  var box = document.getElementById('dtPick'); if (box) box.classList.remove('show');
}
/* 跳到对应的查询结果页：教师课表 / 教室课表 / 班级课表 */
function openQueryResult(type, params, offlineKey) {
  if (document.body.classList.contains('show-settings')) showTab('main');
  selectType(type);
  if (type === 'score' && params.semester !== undefined) setScoreAll(!params.semester);
  if (params.semester) applyQuerySemester(params.semester);
  if (params.name !== undefined) document.getElementById('queryName').value = params.name;
  if (params.week !== undefined) document.getElementById('queryWeek').value = params.week;
  if (params.weekday !== undefined) document.getElementById('queryWeekday').value = params.weekday;
  return runQuery(false, offlineKey);
}
function jumpToQuery(type, name, params = {}) {
  if (!type || !name) return;
  hideDetailPicker();
  closeDetail();
  if (!document.getElementById('coursePage').hidden) {
    closeCoursePage();
    history.replaceState({view:'result'}, '');
  }
  try { if (typeof scheduleTip === 'function') scheduleTip('正在查「' + name + '」的课表'); } catch (e) {}
  openQueryResult(type, {...params, name:name});
}
function detailQueryParams() {
  return {semester:S.detailContext?.semester, week:S.detailContext?.week, weekday:''};
}
function detailFieldTap(k) {
  var vals = detailValues(k);
  if (!vals.length) return;
  if (vals.length === 1) { jumpToQuery(k, vals[0], detailQueryParams()); return; }
  showDetailPicker(k, vals);
}
function bindDetailFields() {
  var body = document.getElementById('detailBody');
  var pick = document.getElementById('dtPick');
  if (body && !body._dtBound) {
    body._dtBound = true;
    var timer = null, fired = false, startX = 0, startY = 0;
    function clear() { if (timer) { clearTimeout(timer); timer = null; } }
    function down(e) {
      var f = e.target && e.target.closest ? e.target.closest('.dt-field,.dt-name') : null;
      if (!f) return;
      var p = e.touches ? e.touches[0] : e;
      startX = p.clientX; startY = p.clientY; fired = false;
      clear();
      timer = setTimeout(function () {
        fired = true;
        var v = f.getAttribute('data-v') || '';
        var ok = doCopy(v);
        try { if (window.Android && Android.vibrate) Android.vibrate(18); } catch (e) {}
        try { if (typeof scheduleTip === 'function') scheduleTip(ok ? ('已复制：' + v) : '复制失败'); } catch (e) {}
        f.classList.add('copied');
        setTimeout(function () { f.classList.remove('copied'); }, 900);
      }, 450);
    }
    function move(e) {
      if (!timer) return;
      var p = e.touches ? e.touches[0] : e;
      if (Math.abs(p.clientX - startX) > 10 || Math.abs(p.clientY - startY) > 10) clear();
    }
    body.addEventListener('touchstart', down, { passive: true });
    body.addEventListener('touchmove', move, { passive: true });
    body.addEventListener('touchend', clear);
    body.addEventListener('touchcancel', clear);
    body.addEventListener('mousedown', down);
    body.addEventListener('mousemove', move);
    body.addEventListener('mouseup', clear);
    body.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('.dt-field,.dt-name')) e.preventDefault(); });
    body.addEventListener('click', function (e) {
      var room = e.target.closest('[data-empty-room]');
      if (room) {
        jumpToQuery('classroom', room.dataset.emptyRoom, {semester:S.emptySemester, week:emptyWeekOf(emptyData()), weekday:''});
        return;
      }
      var f = e.target && e.target.closest ? e.target.closest('.dt-field,.dt-name') : null;
      if (!f) return;
      if (fired) { fired = false; e.preventDefault(); e.stopPropagation(); return; }
      var k = f.getAttribute('data-k');
      if (k === 'teacher' || k === 'classroom' || k === 'class' || k === 'course') detailFieldTap(k);
    });
  }
  if (pick && !pick._dtBound) {
    pick._dtBound = true;
    pick.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.dt-pick-i') : null;
      if (!b) return;
      jumpToQuery(b.getAttribute('data-k'), b.getAttribute('data-v'), detailQueryParams());
    });
  }
}
// 先提交隐藏位置，再滑入。已打开的面板更换内容时保持原位。
function sheetOpen(sec, overlay, display) {
  if (!sec || sec.classList.contains('sheet-visible')) return;
  clearTimeout(sec._shTimer);
  var wasHidden = sec.classList.contains('hidden') || sec.style.display === 'none';
  sec.classList.add('sheet-motion');
  sec.classList.remove('hidden');
  sec.style.display = display;
  if (overlay) {
    overlay.classList.add('sheet-shade');
    overlay.style.display = 'block';
  }
  if (wasHidden) void sec.offsetWidth;
  sec.classList.add('sheet-visible');
  if (overlay) overlay.classList.add('sheet-visible');
}
function sheetClose(sec, overlay) {
  if (!sec || !sec.classList.contains('sheet-visible')) return;
  sec.classList.remove('sheet-visible');
  if (overlay) overlay.classList.remove('sheet-visible');

  function hide() {
    sec.classList.add('hidden');
    sec.style.display = 'none';
    if (overlay) overlay.style.display = 'none';
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) hide();
  else sec._shTimer = setTimeout(hide, 170);
}
function closeDetail() {
  sheetClose(document.getElementById('detailSection'), document.getElementById('detailOverlay'));
}
/* 同一时段多门课：点格子先列出这一格的全部课程，点哪门看哪门，
   不再只显示首门、把其余课程「漏」在面板外。 */
function showCellCourses(weekday, s) {
  var list = S.gridCourses || [], idxs = [];
  list.forEach(function (c, i) { var sp = courseSpan(c); if (sp && Number(c.weekday) === weekday && sp.s === s) idxs.push(i); });
  if (!idxs.length) return;
  if (idxs.length === 1) { showCourseByIndex(idxs[0], 'grid'); return; }
  var h = '<div class="cell-pick-h">这一时段有 ' + idxs.length + ' 门课 · 点一门查看详情</div>';
  idxs.forEach(function (i) {
    var c = list[i], sp = courseSpan(c), color = scheduleColor(c.name);
    h += '<button type="button" class="cell-pick-i" onclick="showCourseByIndex(' + i + ',\'grid\')" style="--course-accent:' + color + '">'
      + '<b>' + esc(c.name || '未命名课程') + '</b>'
      + '<span>' + esc(teacherWithTitle(c) || '教师待确认') + (c.classroom ? ' · ' + esc(c.classroom) : '') + '</span>'
      + '<em>第' + sp.s + '-' + sp.e + '节</em></button>';
  });
  openDetailSheet('同一时段的课程', h);
}

// ============ 浏览列表 ============
async function openPicker() {
  const map = {teacher: 'teacher', class: 'class', classroom: 'classroom', course: 'course'};
  const b = map[S.queryType];
  if (b) openBrowse(b);
}

var browseSearchDrafts = new Map();
var browseRequest = 0;

async function openBrowse(type, forceRefresh, offlineKey) {
  var titles = {teacher:'全校教师', class:'全校班级', classroom:'全校教室', course:'全校课程'};
  if (!hasOwn(titles, type)) return;
  var request = ++browseRequest;
  var semester = selectedSemester();
  if (S.browseType !== type) {
    var search = document.getElementById('browseSearch');
    search.value = browseSearchDrafts.get(type) || '';
    search.placeholder = '搜索' + QUERY_NAME_LABELS[type];
    search.setAttribute('aria-label', search.placeholder);
  }
  S.browseType = type;
  S.browseSemester = semester;
  S.browseData = S.browseFiltered = null;
  if (_browsePaint) {
    _browsePaint.cancel();
    _browsePaint = null;
  }
  sheetOpen(document.getElementById('browseSection'), document.getElementById('browseOverlay'), 'flex');
  document.getElementById('browseTitle').textContent = titles[type];
  try { ensureSheetResize(); } catch (e) {}

  // 先读缓存（仅当缓存里确有内容才直接用，空/失败缓存不拦截刷新）
  const browseCacheKey = 'browse_'+type+'_'+semester;
  const legacy = {teacher:'teachers',class:'classes',classroom:'classrooms',course:'courses'};
  const cached = (offlineKey && getCache(offlineKey)) || getCache(browseCacheKey) ||
    (semester === currentSemester() && (getCache('browse_'+type) || getCache(legacy[type])));
  const cacheList = cached && (Array.isArray(cached.data) ? cached.data :
    cached.data.teachers || cached.data.classes || cached.data.classrooms || cached.data.courses);
  if (cacheList && cacheList.length && (!forceRefresh || !S.loggedIn)) {
    S.browseData = cached.data;
    filterBrowse();
    return;
  }

  if (!S.loggedIn) {
    closeBrowse();
    showLogin();
    scheduleTip('登录后即可查看全校列表');
    return;
  }

  document.getElementById('browseContent').innerHTML = '<div class="loading"><span class="spinner"></span></div>';

  try {
    let data;
    if (type === 'teacher') {
      const body = 'xnxqh='+semester+'&kbjcmsid='+KBJCMSID+'&skyx=&jszc=&skjsid=&skjs=&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      data = await netList('POST', '/jsxsd/kbcx/kbxx_teacher_ifr', body, 'teacher');
    } else if (type === 'class') {
      const body = 'xnxqh='+semester+'&kbjcmsid='+KBJCMSID+'&skyx=&sknj=&skzy=&skbjid=&skbj=&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      data = await netList('POST', '/jsxsd/kbcx/kbxx_xzb_ifr', body, 'class');
    } else if (type === 'course') {
      const body = 'xnxqh='+semester+'&kbjcmsid='+KBJCMSID+'&skyx=&zzdKcSX=&kcid=&kcmc=&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      data = await netList('POST', '/jsxsd/kbcx/kbxx_kc_ifr', body, 'course');
    } else {
      const body = 'xnxqh='+semester+'&kbjcmsid='+KBJCMSID+'&skyx=&xqid=1&jzwid=&jxlvalue=&skjsid=&skjs=&jsid=&zc1=1&zc2='+semesterWeekCount()+'&jc1=&jc2=';
      data = await netList('POST', '/jsxsd/kbcx/kbxx_classroom_ifr', body, 'classroom');
    }
    // 只在实际解析到内容时才写入缓存，避免把空/失败结果污染缓存
    const list = data && (data.teachers || data.classes || data.classrooms || data.courses);
    if (list && list.length) {
      setCache(browseCacheKey, data);
      if (request !== browseRequest) return;
      S.browseData = data;
      filterBrowse();
      refreshCacheList();
    } else {
      if (request !== browseRequest) return;
      // 查询失败或未解析到内容
      throw new Error(data?.error || '未解析到目录数据，请稍后重试');
    }
  } catch(e) {
    if (request !== browseRequest) return;
    if (cacheList && cacheList.length) {
      S.browseData = cached.data;
      filterBrowse();
      scheduleTip('刷新失败，已保留全校列表缓存');
    } else {
      document.getElementById('browseContent').innerHTML = '<div class="error-box">'+esc(e.message)+'</div>';
    }
  }
}

/* ===== 闪电：名录渐进出表 =====
   实测（Chromium CPU×4）JS 只花 10ms，但 319 个格子一次性进 DOM 后，
   样式重算+布局在主线程上连排 80~90ms 一段，用户这时按什么都没反应。
   这里先画够第一屏，剩下的每帧补一点；搜索/字母跳转前会把没画完的部分补齐。 */
var _browsePaint = null;
function flushBrowsePaint() {
  if (_browsePaint && _browsePaint.flush) _browsePaint.flush();
}
function paintBrowse(el, parts, first, chunk, wrapHtml) {
  if (_browsePaint && _browsePaint.cancel) _browsePaint.cancel();
  _browsePaint = null;
  el.innerHTML = wrapHtml || '';
  var target = wrapHtml ? el.firstElementChild : el;
  if (!target) target = el;
  var i = 0, raf = 0, state = {};
  function put(n) {
    for (var k = 0; k < n && i < parts.length; k++, i++) {
      var p = parts[i];
      if (typeof p === 'string') { target.insertAdjacentHTML('beforeend', p); continue; }
      /* {into:'元素id', html:'...'}：往已经画出来的容器里续画，避免大分组一次性排版 */
      var box = p.into ? document.getElementById(p.into) : target;
      if (box) box.insertAdjacentHTML('beforeend', p.html);
    }
  }
  function step() {
    put(chunk);
    if (i >= parts.length) { if (_browsePaint === state) _browsePaint = null; return; }
    raf = requestAnimationFrame(step);
  }
  state.cancel = function () { try { cancelAnimationFrame(raf); } catch (e) {} };
  state.flush = function () {
    state.cancel();
    put(parts.length - i);
    if (_browsePaint === state) _browsePaint = null;
  };
  _browsePaint = state;
  put(first);
  if (i < parts.length) raf = requestAnimationFrame(step);
  else _browsePaint = null;
}

/* 全校列表（V317）：玻璃风格，与悬浮面板同一套材质。
   分组头统一为「标题 + 数量 + 右侧 chevron」，点标题行整行可折叠。 */
var BL_CHEV = '<svg class="bl-chev" viewBox="0 0 12 8"><path d="M1.6 1.8 L6 6.1 L10.4 1.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function blHead(title, count, open, id) {
  return '<div class="bl-gh' + (open ? ' open' : '') + '"' + (id ? ' id="' + id + '"' : '') +
    ' onclick="browseToggle(this)"><span class="bl-gt">' + esc(title) + '</span>' +
    '<span class="bl-gc">' + esc(count) + '</span>' + BL_CHEV + '</div>';
}
function browseToggle(head) {
  head.classList.toggle('open');
  var body = head.nextElementSibling;
  if (body) body.classList.toggle('open', head.classList.contains('open'));
}
/* 班级：拆出专业名，用来把同专业的班聚成一块；显示时仍然用完整班名。 */
function splitClassName(n) {
  var t = String(n || '').trim();
  var m = /^(.*?)((?:[一二三四五六七八九十百零]+)?班)(?:\d{2})?$/.exec(t);
  if (m && m[1]) return { major: m[1], no: m[2] };
  return { major: t, no: '' };
}
/* 教室：拆成房间号 + 括号里的说明 */
function splitRoomName(r) {
  var t = String(r || '').trim();
  var m = /^([^\s（(]+)\s*[（(]?([^)）]*)[)）]?/.exec(t);
  if (!m) return { main: t, sub: '' };
  return { main: m[1], sub: (m[2] || '').trim() };
}
function blChip(text) {
  return '<div class="bl-chip" data-browse-value="' + esc(text) + '">' + esc(text) + '</div>';
}

/* 列表数量：数字滚动交给动效层（07-motion.js），没有动效层时就是普通赋值 */
function setBrowseCount(n, unit) {
  try {
    if (window.FX && typeof FX.setCount === 'function') { FX.setCount(n, unit); return; }
  } catch (e) {}
  document.getElementById('browseCount').textContent = n + unit;
}
function renderBrowse() {
  try {
  var data = S.browseFiltered;
  if (!data) return;
  document.getElementById('letterNavContainer').innerHTML = '';
  // 兼容旧版本缓存：如果是数组，根据类型转成对象格式
  if (Array.isArray(data)) {
    if (S.browseType === 'teacher') data = {teachers: data};
    else if (S.browseType === 'class') data = {classes: data};
    else if (S.browseType === 'course') data = {courses: data};
    else data = {classrooms: data};
  }
  S.browseFiltered = data;
  var el = document.getElementById('browseContent');

  if (S.browseType === 'teacher') {
    const teachers = data.teachers || [];
    setBrowseCount(teachers.length, ' 人');
    const groups = {};
    teachers.forEach(function (t) {
      const py = pinyinFirst(t);
      (groups[py] = groups[py] || []).push(t);
    });
    const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    if (groups['#']) ALPHABET.push('#');
    var navH = '';
    ALPHABET.forEach(function (l) {
      const has = groups[l] !== undefined;
      navH += has
        ? '<span class="bl-ln on" onclick="scrollToGroup(\'' + l + '\')">' + l + '</span>'
        : '<span class="bl-ln">' + l + '</span>';
    });
    document.getElementById('letterNavContainer').innerHTML = '<div class="bl-lnav">' + navH + '</div>';
    let parts = [];
    const BATCH = 9;   /* 一帧最多排 9 个格子（3 列 × 3 行），实测大分组整块排要 50ms */
    ALPHABET.forEach(function (l) {
      if (!groups[l]) return;
      const item = function (t) {
        return '<div class="bl-tcell" data-browse-value="' + esc(t) + '">' + esc(t) + '</div>';
      };
      let h = '<div class="bl-grp">' + blHead(l, groups[l].length + ' 人', true, 'group_' + l) +
        '<div class="bl-gb open"><div class="bl-tgrid" id="grid_' + l + '">';
      h += groups[l].slice(0, BATCH).map(item).join('');
      h += '</div></div></div>';
      parts.push(h);
      for (var k = BATCH; k < groups[l].length; k += BATCH) {
        parts.push({ into: 'grid_' + l, html: groups[l].slice(k, k + BATCH).map(item).join('') });
      }
    });
    paintBrowse(el, parts, 3, 3);

  } else if (S.browseType === 'class') {
    const classes = (data.classes || []).map(function (item) {
      return typeof item === 'string' ? {name:item} : item;
    });
    setBrowseCount(classes.length, ' 个');
    const grades = {};
    classes.forEach(function (c) { const g = c.grade || '其他'; (grades[g] = grades[g] || []).push(c); });
    /* 年级降序，「其他」永远排最后 */
    const keys = Object.keys(grades).filter(function (k) { return k !== '其他'; })
      .sort(function (a, b) { return b.localeCompare(a); });
    if (grades['其他']) keys.push('其他');
    let parts = [];
    keys.forEach(function (g, gi) {
      /* 老缓存里的班级可能按拼音排（一班排到五班后面），渲染前按数值重排一次 */
      const list = grades[g].slice().sort(function (a, b) {
        return typeof naturalCompare === 'function' ? naturalCompare(a.name, b.name) : a.name.localeCompare(b.name, 'zh-CN');
      });
      /* 同专业的班聚成一块，块与块之间用发丝线隔开 */
      const blocks = [];
      let curMajor = null, cur = [];
      list.forEach(function (c) {
        const mj = splitClassName(c.name).major;
        if (mj !== curMajor) { if (cur.length) blocks.push(cur); curMajor = mj; cur = []; }
        cur.push(c);
      });
      if (cur.length) blocks.push(cur);
      let h = '<div class="bl-grp">' + blHead(g === '其他' ? '其他' : g + '级', list.length + ' 个', true);
      h += '<div class="bl-gb open">';
      blocks.forEach(function (blk) {
        h += '<div class="bl-block"><div class="bl-chips">' +
          blk.map(function (c) { return blChip(c.name); }).join('') +
          '</div></div>';
      });
      h += '</div></div>';
      parts.push(h);
    });
    paintBrowse(el, parts, 1, 1);

  } else if (S.browseType === 'course') {
    const courses = data.courses || [];
    setBrowseCount(courses.length, ' 门');
    let parts = [];
    courses.forEach(function (n) {
      parts.push(blChip(n));
    });
    paintBrowse(el, parts, 16, 16, '<div class="bl-chips" style="padding:6px 0 0;"></div>');

  } else {
    const rooms = data.classrooms || [];
    setBrowseCount(rooms.length, ' 间');
    const buildings = {};
    rooms.forEach(function (r) { const b = getBuilding(r); (buildings[b] = buildings[b] || []).push(r); });
    const order = ['一教','二教','三教','四教','五教','警体馆','射击馆','图书馆','实验楼','其他'];
    const keys = Object.keys(buildings).sort(function (a, b) {
      const ai = order.indexOf(a), bi = order.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1; if (bi === -1) return -1;
      return ai - bi;
    });
    /* 教室默认全部展开 */
    let parts = [];
    keys.forEach(function (b) {
      let h = '<div class="bl-grp">' + blHead(b, buildings[b].length + ' 间', true);
      h += '<div class="bl-gb open"><div class="bl-rgrid">';
      buildings[b].forEach(function (r) {
        const sp = splitRoomName(r);
        h += '<div class="bl-rcell" data-browse-value="' + esc(r) + '">' +
          '<span class="bl-rm">' + esc(sp.main) + '</span>' +
          (sp.sub ? '<span class="bl-rs">' + esc(sp.sub) + '</span>' : '') + '</div>';
      });
      h += '</div></div></div>';
      parts.push(h);
    });
    paintBrowse(el, parts, 1, 1);
  }
  } catch(e) {
    try { document.getElementById('browseContent').innerHTML = '<div class="error-box">列表渲染出错：'+esc(e.message||'未知错误')+'</div>'; } catch(e2) {}
  }
}

function filterBrowse() {
  var text = document.getElementById('browseSearch').value;
  browseSearchDrafts.set(S.browseType, text);
  var data = S.browseData;
  if (!data) return;
  const kw = text.trim().toLowerCase();
  if (!kw) { S.browseFiltered = data; renderBrowse(); return; }
  if (S.browseType === 'teacher') {
    var teachers = data.teachers || (Array.isArray(data) ? data : []);
    S.browseFiltered = {teachers: teachers.filter(function(t) { return t.toLowerCase().includes(kw); })};
  } else if (S.browseType === 'class') {
    var classes = data.classes || (Array.isArray(data) ? data : []);
    S.browseFiltered = {classes: classes.filter(function(c) { return String(c.name || c).toLowerCase().includes(kw); })};
  } else if (S.browseType === 'course') {
    var courses = data.courses || (Array.isArray(data) ? data : []);
    S.browseFiltered = {courses: courses.filter(function(n) { return String(n).toLowerCase().includes(kw); })};
  } else {
    var classrooms = data.classrooms || (Array.isArray(data) ? data : []);
    S.browseFiltered = {classrooms: classrooms.filter(function(r) { return r.toLowerCase().includes(kw); })};
  }
  renderBrowse();
}

function isSearchEditor(element) {
  return element && ['queryName','queryWeek','browseSearch'].includes(element.id);
}
function revealQueryInput(input) {
  var card = input.closest('#querySection > .card');
  if (!card || !card.clientHeight) return;
  var bounds = card.getBoundingClientRect();
  var field = input.getBoundingClientRect();
  var viewport = window.visualViewport;
  var top = Math.max(bounds.top, viewport ? viewport.offsetTop : 0) + 8;
  var bottom = Math.min(bounds.bottom, viewport ? viewport.offsetTop + viewport.height : window.innerHeight) - 8;
  if (field.top < top) card.scrollTop += field.top - top;
  else if (field.bottom > bottom) card.scrollTop += field.bottom - bottom;
}
function initSearchInputs() {
  var browse = document.getElementById('browseSection');
  var pageScroll = null;
  var frame = 0;
  function update() {
    if (frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      var input = document.activeElement;
      if (!isSearchEditor(input)) {
        pageScroll = null;
        browse.style.removeProperty('--browse-ime-inset');
        return;
      }
      var root = document.scrollingElement;
      if (root && pageScroll !== null && root.scrollTop !== pageScroll) root.scrollTop = pageScroll;
      var viewport = window.visualViewport;
      if (input.id === 'browseSearch') {
        var inset = viewport ? Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height) : 0;
        browse.style.setProperty('--browse-ime-inset', inset + 'px');
      } else {
        browse.style.removeProperty('--browse-ime-inset');
        revealQueryInput(input);
      }
    });
  }
  document.addEventListener('focusin', function (event) {
    if (!isSearchEditor(event.target)) return;
    if (document.scrollingElement && pageScroll === null) pageScroll = document.scrollingElement.scrollTop;
    update();
  });
  document.addEventListener('focusout', update);
  window.addEventListener('resize', update);
  window.addEventListener('scroll', function () { if (pageScroll !== null) update(); }, {passive:true});
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', update);
    window.visualViewport.addEventListener('scroll', update);
  }
  document.getElementById('queryForm').addEventListener('submit', function (event) {
    event.preventDefault();
    if (isSearchEditor(document.activeElement)) document.activeElement.blur();
    runQuery(false);
  });
  document.getElementById('browseSearchForm').addEventListener('submit', function (event) {
    event.preventDefault();
    filterBrowse();
    document.getElementById('browseSearch').blur();
  });
  document.getElementById('browseContent').addEventListener('click', function (event) {
    var row = event.target.closest('[data-browse-value]');
    if (row) pickValue(row.dataset.browseValue, row);
  });
  ['cacheList','settingsCacheSummary'].forEach(function (id) {
    document.getElementById(id).addEventListener('click', function (event) {
      var row = event.target.closest('[data-cache-key]');
      if (row) openCacheEntry(row.dataset.cacheKey);
    });
  });
}

function pickValue(value, source) {
  var section = document.getElementById('browseSection');
  if (!value || !section.classList.contains('sheet-visible')) return;
  var type = S.browseType;
  source.classList.add('bl-picked');
  try { if (window.Android && Android.vibrate) Android.vibrate(18); } catch (e) {}
  closeBrowse();
  openQueryResult(type, {name:value});
}

/* ============ 列表面板：顶部小白条拖动调高度 ============
   高度记在 localStorage，下次打开沿用；范围 200px ~ 92vh。
   拖动时关掉过渡、直接写 height，抬手再把过渡还回去。 */
var SHEET_H_KEY = 'jwxt_sheet_h';
function ensureSheetResize() {
  var sec = document.getElementById('browseSection');
  var grab = document.getElementById('blGrab');
  if (!sec || !grab || grab._inited) return;
  grab._inited = true;
  try {
    var saved = parseInt(localStorage.getItem(SHEET_H_KEY), 10);
    if (saved > 160) sec.style.height = Math.min(saved, window.innerHeight * .92) + 'px';
  } catch (e) {}
  var sy = 0, sh = 0, dragging = false;
  function down(e) {
    var p = e.touches ? e.touches[0] : e;
    sy = p.clientY; sh = sec.getBoundingClientRect().height;
    dragging = true;
    sec.style.transition = 'none';
    grab.style.cursor = 'grabbing';
    if (e.cancelable) e.preventDefault();
  }
  function move(e) {
    if (!dragging) return;
    var p = e.touches ? e.touches[0] : e;
    var h = sh + (sy - p.clientY);           // 往上拖变高
    var max = window.innerHeight * .92, min = 180;
    h = Math.max(min, Math.min(max, h));
    sec.style.height = h + 'px';
    if (e.cancelable) e.preventDefault();
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    grab.style.cursor = 'grab';
    sec.style.transition = '';
    try { localStorage.setItem(SHEET_H_KEY, String(Math.round(sec.getBoundingClientRect().height))); } catch (e) {}
    try { if (window.Android && Android.vibrate) Android.vibrate(12); } catch (e) {}
  }
  grab.addEventListener('touchstart', down, { passive: false });
  grab.addEventListener('touchmove', move, { passive: false });
  grab.addEventListener('touchend', up);
  grab.addEventListener('touchcancel', up);
  grab.addEventListener('mousedown', function (e) {
    down(e);
    function mv(ev) { move(ev); }
    function uu() { up(); document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', uu); }
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', uu);
  });
}
function scrollToGroup(l) {
  flushBrowsePaint();
  var el = document.getElementById('group_'+l);
  if (!el) return;
  var content = document.getElementById('browseContent');
  // 计算元素相对于 content 的位置
  var contentRect = content.getBoundingClientRect();
  var elRect = el.getBoundingClientRect();
  var y = content.scrollTop + (elRect.top - contentRect.top);
  content.scrollTo({top: y, behavior: 'smooth'});
}

function getBuilding(name) {
  if (!name) return '其他';
  var n = name.trim();
  // 先看括号里的内容
  var parenMatch = n.match(/[（(]([^)）]*)[)）]/);
  if (parenMatch) {
    var paren = parenMatch[1];
    // 括号里有 "一教/二教..." 关键词
    if (paren.indexOf('一教') >= 0 || paren.indexOf('1教') >= 0) return '一教';
    if (paren.indexOf('二教') >= 0 || paren.indexOf('2教') >= 0) return '二教';
    if (paren.indexOf('三教') >= 0 || paren.indexOf('3教') >= 0) return '三教';
    if (paren.indexOf('四教') >= 0 || paren.indexOf('4教') >= 0) return '四教';
    if (paren.indexOf('五教') >= 0 || paren.indexOf('5教') >= 0) return '五教';
    if (paren.indexOf('警体') >= 0 || paren.indexOf('体育馆') >= 0) return '警体馆';
    if (paren.indexOf('射击') >= 0 || paren.indexOf('靶场') >= 0) return '射击馆';
    if (paren.indexOf('图书') >= 0) return '图书馆';
    if (paren.indexOf('实验') >= 0 || paren.indexOf('实训') >= 0) return '实验楼';
    // 括号里是 "4-503"、"3C1"、"1-106" 这种格式
    var pm = paren.match(/^([1-9])[\-\－]/);
    if (pm) {
      var pnames = {1:'一教',2:'二教',3:'三教',4:'四教',5:'五教'};
      if (pnames[parseInt(pm[1])]) return pnames[parseInt(pm[1])];
    }
    var pm2 = paren.match(/^([1-9])[A-Za-z]/);
    if (pm2) {
      var pnames2 = {1:'一教',2:'二教',3:'三教',4:'四教',5:'五教'};
      if (pnames2[parseInt(pm2[1])]) return pnames2[parseInt(pm2[1])];
    }
  }
  if (n.indexOf('警体') >= 0 || n.indexOf('体育馆') >= 0) return '警体馆';
  if (n.indexOf('射击') >= 0 || n.indexOf('靶场') >= 0) return '射击馆';
  if (n.indexOf('图书') >= 0) return '图书馆';
  if (n.indexOf('实验') >= 0 || n.indexOf('实训') >= 0) return '实验楼';
  if (n.indexOf('一教') >= 0 || n.indexOf('1教') >= 0) return '一教';
  if (n.indexOf('二教') >= 0 || n.indexOf('2教') >= 0) return '二教';
  if (n.indexOf('三教') >= 0 || n.indexOf('3教') >= 0) return '三教';
  if (n.indexOf('四教') >= 0 || n.indexOf('4教') >= 0) return '四教';
  if (n.indexOf('五教') >= 0 || n.indexOf('5教') >= 0) return '五教';
  // 匹配 1-xxx, 2-xxx, 3-xxx, 3Cx, 4-xxx 等格式
  var m = n.match(/^([1-9])[\-\－]/);
  if (m) {
    var names = {1:'一教',2:'二教',3:'三教',4:'四教',5:'五教'};
    if (names[parseInt(m[1])]) return names[parseInt(m[1])];
  }
  var m2 = n.match(/^([1-9])[A-Za-z]/);
  if (m2) {
    var names2 = {1:'一教',2:'二教',3:'三教',4:'四教',5:'五教'};
    if (names2[parseInt(m2[1])]) return names2[parseInt(m2[1])];
  }
  // 匹配 "教学楼X" 格式
  var m3 = n.match(/^教学楼([一二三四五12345])/);
  if (m3) {
    var cn = m3[1];
    if (cn === '一' || cn === '1') return '一教';
    if (cn === '二' || cn === '2') return '二教';
    if (cn === '三' || cn === '3') return '三教';
    if (cn === '四' || cn === '4') return '四教';
    if (cn === '五' || cn === '5') return '五教';
  }
  return '其他';
}

// 常见姓氏首字母映射
function pinyinFirst(name) {
  if (name == null) return '#';
  const code = String(name).trim().charCodeAt(0);
  return code >= 0x4e00 ? PINYIN_INITIALS.charAt(code - 0x4e00) || '#' : '#';
}

// Shared by the visible week and its swipe preview; no demo courses enter query storage.
const SCHEDULE_COLORS = ['#D65642','#67CC29','#D17743','#36D6C3','#D6426A','#705ED6','#7DB51D','#AD7E2D','#25B0CC','#BD31BD'];
const SCHEDULE_TIMES = [
  ['08:00','08:45'],['08:55','09:40'],['10:00','10:45'],['10:55','11:40'],
  ['14:30','15:15'],['15:25','16:10'],['16:20','17:05'],['17:15','18:00'],
  ['19:00','19:45'],['19:55','20:40'],['21:00','21:35'],['21:55','22:40']
];
/* 整学期缓存（键尾 _all）的稳健查找。
   以前是「按周键去掉 _wN 再拼 _all」，一旦键尾还带星期后缀（_d3）就拼错，
   于是明明有整学期缓存，切周/切天却判成「暂无缓存」。这里先按写入时的拼法精确算一次，
   算不中再扫一遍 localStorage：只要类型、名称、学期对得上就认。 */
function findCourseScheduleCache(name, semester, filters = {}) {
  const entries = [];
  const baseName = lastOf(courseNameParts(name));
  const wantedWeek = Number(filters.week) || 0;
  const wantedDay = Number(filters.weekday) || 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(CK + 'course_')) continue;
    const entry = cacheEntry(key);
    if (entry.semester !== semester || lastOf(courseNameParts(entry.name)) !== baseName) continue;
    if (wantedWeek ? entry.week !== wantedWeek || entry.weekday !== wantedDay : !entry.all) continue;
    entries.push(entry);
  }
  const valid = entries.map(entry => ({...entry,cached:readStoredCache(entry.key)}))
    .filter(entry => Array.isArray(entry.cached?.data.courses) && entry.cached.data.courses.length);
  let best = null;
  for (const entry of matchCourseRows({name}, valid)) {
    const cached = entry.cached;
    const courses = courseNameKey(entry.name) === courseNameKey(name) ? cached.data.courses :
      matchCourseRows({name}, cached.data.courses);
    if (courses.length && (!best || cached.t > best.t)) {
      best = {...cached, data:{...cached.data,courses,count:courses.length}};
    }
  }
  if (!best && wantedDay) best = findCourseScheduleCache(name, semester, {week:wantedWeek});
  if (best && wantedDay) {
    const courses = best.data.courses.filter(course => Number(course.weekday) === wantedDay);
    best.data = {...best.data,courses,count:courses.length};
  }
  return best;
}
function findAllSemCache(type, name, semester) {
  var PFX = (typeof CK === 'string') ? CK : 'jwxt_cache_';
  try {
    var k = cacheKey(type, { name: name || '', semester: semester || '' }) + '_all';
    var hit = getCache(k);
    if (hit && hit.data && Array.isArray(hit.data.courses) && (type !== 'course' || hit.data.courses.length)) return hit;
  } catch (e) {}
  if (type === 'course') return findCourseScheduleCache(name, semester);
  try {
    var pre = PFX + type + '_';
    for (var i = 0; i < localStorage.length; i++) {
      var full = localStorage.key(i);
      if (!full || full.indexOf(pre) !== 0 || !/_all$/.test(full)) continue;
      const entry = cacheEntry(full, activeAccountScope());
      if (!entry || entry.semester !== semester || entry.name !== (name || '')) continue;
      var c = getCache(full.slice(PFX.length));
      if (c && c.data && Array.isArray(c.data.courses)) return c;
    }
  } catch (e) {}
  return null;
}
function latestScheduleWeek(type, params) {
  const scope = activeAccountScope();
  let best = null;
  for (let i = 0; i < localStorage.length; i++) {
    const entry = cacheEntry(localStorage.key(i), scope);
    if (!entry || entry.type !== type || entry.browse || !entry.week || entry.weekday ||
        entry.semester !== params.semester || entry.name !== (params.name || '')) continue;
    if (best && Math.abs(best.week - params.week) <= Math.abs(entry.week - params.week)) continue;
    const cached = readStoredCache(entry.key);
    if (cached && Array.isArray(cached.data.courses)) best = {week:entry.week, cached};
  }
  return best;
}
function scheduleWeek() {
  const w = parseInt(document.getElementById('queryWeek').value, 10);
  return w >= 1 ? w : currentWeek();
}
function scheduleCache(w) {
  const params = {week:String(w), weekday:document.getElementById('queryWeekday').value};
  if (NEEDS_NAME.indexOf(S.queryType) >= 0) params.name = document.getElementById('queryName').value.trim();
  if (NEEDS_SEM.indexOf(S.queryType) >= 0) params.semester = document.getElementById('querySemester').value;
  /* 课表类一律带学期：整学期缓存按「对象+学期」分开存，切学期不能串表 */
  if (['self','teacher','classroom','class','course'].indexOf(S.queryType) >= 0 || NEEDS_SEM.indexOf(S.queryType) >= 0) params.semester = (typeof selectedSemester === 'function' ? selectedSemester() : (typeof currentSemester === 'function' ? currentSemester() : ''));
  var selfSem = (typeof selectedSemester === 'function' ? selectedSemester() : (typeof currentSemester === 'function' ? currentSemester() : ''));
  /* 先找整学期那份（一份管所有周），找不到才退回老的按周缓存。
     整学期那份必须按「类型+名称+学期」精确算，不能从按周键反推——键尾带星期后缀时会拼错。 */
  var whole = (typeof findAllSemCache === 'function')
    ? findAllSemCache(S.queryType, params.name, params.semester || selfSem)
    : null;
  if (whole && whole.data && Array.isArray(whole.data.courses)) {
    return {t: whole.t, data: Object.assign({}, whole.data, {week: w, allWeeks: true})};
  }
  const weekly = getCache(cacheKey(S.queryType, params));
  if (S.queryType !== 'course' || weekly?.data.courses?.length) return weekly;
  return findCourseScheduleCache(params.name, params.semester, params);
}
function switchScheduleWeek(w) {
  if (!Number.isInteger(w) || w < 1) return false;
  document.getElementById('queryWeek').value = String(w);
  const cached = scheduleCache(w);
  if (!cached || !cached.data || !Array.isArray(cached.data.courses) || cached.data.error) {
    // 没有缓存也切过去，显示空的课表
    scheduleTip('第'+w+'周暂无缓存，可点查询拉取本周数据');
    renderResult(S.queryType, {courses:[], week:w, emptyWeek:true}, {preserveFloats: true});
    return true;
  }
  renderResult(S.queryType, cached.data, {preserveFloats: true});
  return true;
}
function closeWeekPicker() {
  sheetClose(document.getElementById('weekPicker'), document.getElementById('weekPickerMask'));
}
function scheduleTip(message) {
  let el = document.getElementById('scheduleToast');
  if (!el) { el = document.createElement('div'); el.id = 'scheduleToast'; el.setAttribute('role','status'); document.body.appendChild(el); }
  el.textContent = message; el.hidden = false;
  clearTimeout(scheduleTip.timer); scheduleTip.timer = setTimeout(() => { el.hidden = true; }, 3000);
}
function scheduleColor(name) {
  let h = 0; for (const c of (name || '')) h = (h * 31 + c.charCodeAt(0)) % 997;
  var color=SCHEDULE_COLORS[h % SCHEDULE_COLORS.length];
  if(document.documentElement&&document.documentElement.getAttribute('data-theme')==='dark'){
    var n=parseInt(color.slice(1),16);return '#'+[n>>16&255,n>>8&255,n&255].map(function(v){return Math.round(v+(255-v)*.38).toString(16).padStart(2,'0');}).join('');
  }return color;
}
function scheduleFill(hex) {
  const n = parseInt(hex.slice(1),16);
  if(document.documentElement&&document.documentElement.getAttribute('data-theme')==='dark')return 'rgb('+[n>>16&255,n>>8&255,n&255].map(function(v){return Math.round(24+(v-24)*.15);}).join(',')+')';
  return 'rgb('+[n >> 16 & 255,n >> 8 & 255,n & 255].map(v => Math.round(v+(255-v)*.86)).join(',')+')';
}
function gridTeacher(c) {
  var t = (c && (c.teacher || c.teacherAll || '')) + '';
  t = t.replace(/[,，]\s*\.{2,}/g, '').replace(/,\s*$/,'').trim();
  if (!t || t === '..') return '';
  var parts = t.split(/[,，、\s]+/).filter(Boolean);
  if (!parts.length) return '';
  /* 合上的课两名教师各占一行（.ct 是 pre-line）；三人及以上才用「等」收尾 */
  if (parts.length <= 2) return parts.join('\n');
  return parts.slice(0, 2).join('\n') + '等';
}
function formatGridCourseName(name) {
  var chars=Array.from(name||''),rows=[];for(var i=0;i<chars.length;i+=4)rows.push('<span>'+esc(chars.slice(i,i+4).join(''))+'</span>');return rows.join('');
}
// 单列模式当前查看的星期（1-7），默认今天
function listDay() {
  if (!S.listDay) { S.listDay = new Date().getDay() || 7; }
  return S.listDay;
}
function setListDay(d) {
  S.listDay = ((d - 1 + 7) % 7) + 1;
  renderResult(S.queryType, S.lastData, {preserveFloats: true});
}
function todayScheduleEntries(data,w,now,day) {
  var wd = day || listDay();
  /* 单列也要能看别的周：只按“这一天＋这一周”过滤，不再因为不是本周就清空 */
  const entries = [];
  (data.courses || []).forEach((c, i) => {
    if (Number(c.weekday) === wd && (!c.week || weekInRange(c.week,w))) entries.push({c,i,span:courseSpan(c)});
  });
  return entries.sort((a,b) => (a.span ? a.span.s : 99) - (b.span ? b.span.s : 99));
}
/* 上一次渲染时的 listDay：日期条上的黑色选中块要从它滑到当前这一天。
   同一周内只有「换天」才会让两者不同；切周、切学期时两者相等，指示块原地不动。
   记在 S 上而不是模块变量：单测会把函数单独抽出来跑，模块变量在那儿不存在。 */
function renderTodayScheduleList(data,w) {
  var now=new Date(), base=new Date(SEMESTER_START);
  base.setDate(base.getDate()+(w-1)*7+(listDay()-1));
  var isToday = listDay()===(new Date().getDay()||7)&&w===currentWeek();
  var entries=todayScheduleEntries(data,w,now),date=base.toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
  var wdName=['一','二','三','四','五','六','日'][listDay()-1];
  var prevDay=null;
  try { if (typeof S!=='undefined'&&S){ prevDay=(S._tlLastDay==null?null:S._tlLastDay); S._tlLastDay=listDay(); } } catch(e){}
  /* 顶部日期条：一行日期区间 + 七个日期块。这一块在横滑换天时固定不动，
     只有选中块（.tl-ind）在日期块之间滑动；左右滑动和点日期块都只是改 listDay。 */
  var mon=new Date(SEMESTER_START); mon.setDate(mon.getDate()+(w-1)*7);
  var sun=new Date(mon); sun.setDate(sun.getDate()+6);
  function md(d){return (d.getMonth()+1)+'月'+d.getDate()+'日';}
  var summer=(now.getMonth()+1)>=6&&(now.getMonth()+1)<=9?'夏季':'秋季';
  var todayWd=now.getDay()||7;
  var fromIdx=(prevDay==null?listDay():prevDay)-1, toIdx=listDay()-1;
  var bar='<div class="tl-weekbar"><div class="tl-range">'+esc(base.getFullYear()+' '+summer+' · '+md(mon)+' — '+md(sun))+'</div><div class="tl-strip">'+
    '<i class="tl-ind" style="--from:'+fromIdx+';--to:'+toIdx+'" aria-hidden="true"></i>';
  for(var d=1;d<=7;d++){
    var dd=new Date(mon); dd.setDate(dd.getDate()+d-1);
    var on=d===listDay(), isNow=(w===currentWeek()&&d===todayWd);
    bar+='<button type="button" class="tl-daybtn'+(on?' on':'')+(isNow&&!on?' isnow':'')+'" onclick="setListDay('+d+')" aria-pressed="'+on+'">'+
      '<span>'+['一','二','三','四','五','六','日'][d-1]+'</span><strong>'+dd.getDate()+'</strong></button>';
  }
  bar+='</div><div class="tl-today">'+(isToday?'今天 · 星期'+wdName:'星期'+wdName)+'<em>'+esc(date)+' · 第'+w+'周 · '+entries.length+' 门</em></div></div>';
  /* 卡片区单独包一层：横滑时只动这一层，日期条留在原地 */
  return '<div class="today-schedule-list">'+bar+'<div class="tl-cards">'+renderTodayCards(data,w,listDay(),entries)+'</div></div>';
}
/* 只画某一天的卡片。横滑换天时，相邻天要先跟手滑进来，所以这里必须能脱离
   当前 listDay 单独渲染；没课时给一个空态，不留白。 */
function renderTodayCards(data,w,day,entries = todayScheduleEntries(data,w,new Date(),day)) {
  var html='';
  if(!entries.length)html+=emptyStateHtml((data&&data.error)||'这一天没有课程安排','左右滑动可切换相邻日期。','cal');
  entries.forEach(function(item){var c=item.c,span=item.span,color=scheduleColor(c.name),start=span&&SCHEDULE_TIMES[span.s-1],end=span&&SCHEDULE_TIMES[span.e-1];
    html+='<button type="button" class="today-list-course" onclick="showCourseByIndex('+item.i+')" style="--course-accent:'+color+'"><div class="today-list-time"><strong>'+esc(start?start[0]:'待定')+'</strong><span>'+esc(end?end[1]:'')+'</span><small>'+esc(span?'第'+span.s+'–'+span.e+'节':c.periodLabel||'节次待确认')+'</small></div><div class="today-list-detail"><div class="today-list-head-row"><h3>'+esc(c.name||'未命名课程')+'</h3><span class="today-list-week">'+esc(c.week||'本周')+'</span></div><dl><div><dt>教室</dt><dd>'+esc(c.classroom||'待确认')+'</dd></div><div><dt>教师</dt><dd>'+esc(teacherWithTitle(c)||'待确认')+'</dd></div><div><dt>班级</dt><dd>'+esc(c.classes||'待确认')+'</dd></div></dl></div></button>';
  });
  return html;
}
/* 周日期条单独抽出来：查询进行中也要显示「当前学期这一周」的真实日期，
   否则切学期后查询期间还挂着上一个学期的日期（春季配 11 月 30 日）。 */
function buildWeekHead(w) {
  const monday = new Date(SEMESTER_START); monday.setDate(monday.getDate() + (w-1)*7);
  const now = new Date();
  let h = '<div class="demo-head"><div class="demo-month">'+(monday.getMonth()+1)+'月</div><div class="demo-days">';
  for (let d=1; d<=7; d++) {
    const date = new Date(monday); date.setDate(date.getDate()+d-1);
    const today = date.getFullYear()===now.getFullYear() && date.getMonth()===now.getMonth() && date.getDate()===now.getDate();
    h += '<div class="demo-day'+(today?' today':'')+'"><div class="wd">'+['一','二','三','四','五','六','日'][d-1]+'</div><div class="dt">'+date.getDate()+'</div></div>';
  }
  return h + '</div></div>';
}
// 按接口返回的数组复用合并结果；刷新后的新数组会建立自己的索引。
const scheduleModels = new WeakMap();
function scheduleModel(data) {
  const source = data.courses || [];
  let model = scheduleModels.get(source);
  if (!model) {
    const courses = coalesceCoTeachers(source);
    model = {courses, unplaced:courses.filter(c => !courseSpan(c)).length, weeks:new Map()};
    scheduleModels.set(source, model);
  }
  return model;
}
function weekGrid(model, w) {
  if (model.weeks.has(w)) return model.weeks.get(w);
  const matches = new Map();
  const weekly = model.courses.filter(c => {
    if (!c.week) return true;
    if (!matches.has(c.week)) matches.set(c.week, weekInRange(c.week, w));
    return matches.get(c.week);
  });
  const courses = coalesceCoTeachers(weekly, true);
  const cells = new Map();
  let overflow = 0;
  courses.forEach((c, i) => {
    const sp = courseSpan(c);
    if (!sp || sp.s < 1 || sp.e < sp.s || sp.e > SCHEDULE_TIMES.length || !(c.weekday >= 1 && c.weekday <= 7)) return;
    const key = c.weekday + '|' + sp.s;
    const first = cells.get(key);
    if (first) { first.extra++; overflow++; }
    else cells.set(key, {c,i,sp,extra:0});
  });
  const grid = {courses, cells, overflow};
  // 只留当前和相邻周。长时间翻页不必持有整学期的格子和索引。
  if (model.weeks.size === 3) model.weeks.delete(model.weeks.keys().next().value);
  model.weeks.set(w, grid);
  return grid;
}
function buildSchedulePane(data, w, preview, type = S.lastType) {
  const grid = weekGrid(scheduleModel(data), w);
  if (!preview) {
    S.gridCourses = grid.courses;
    S.gridOverflow = grid.overflow;
  }
  let h = '<div class="demo-pane">' + buildWeekHead(w) + '<div class="demo-scroll"><div class="demo-periods">';
  SCHEDULE_TIMES.forEach((t,i) => { h += '<div class="demo-period"><div class="no">'+(i+1)+'</div><div class="tm">'+t[0]+'<br>'+t[1]+'</div></div>'; });
  h += '</div><div class="demo-grid" style="height:'+SCHEDULE_TIMES.length*78+'px">';
  for (let i=1;i<SCHEDULE_TIMES.length;i++) h += '<div class="demo-line" style="top:'+i*78+'px"></div>';
  h += '<div class="week-courses">' + gridButtonsHtml(grid, preview, data.semester || selectedSemester(), type) + '</div>';
  return h + '</div></div></div>';
}
const courseExamBadge = '<span class="course-exam" aria-label="考试课">考</span>';
function updateStudyExamBadges(semester) {
  for (const cell of document.querySelectorAll('#resultContent .demo-course[data-grid-index]:not([tabindex="-1"])')) {
    const course = S.gridCourses?.[Number(cell.dataset.gridIndex)];
    if (!course) continue;
    const badge = cell.querySelector('.course-exam');
    if (isExamCourse(course, semester, 'self')) {
      if (!badge) cell.insertAdjacentHTML('beforeend', courseExamBadge);
    } else if (badge) badge.remove();
  }
}
function gridButtonsHtml(grid, preview, semester, type) {
  let h = '';
  grid.cells.forEach(({c,i,sp,extra}) => {
    const color = scheduleColor(c.name);
    const exam = semester && isExamCourse(c, semester, type || 'public');
    const click = extra > 0 ? 'showCellCourses(' + c.weekday + ',' + sp.s + ')' : 'showCourseByIndex(' + i + ',\'grid\')';
    h += '<button class="demo-course" data-grid-index="'+i+'" '+(preview?'tabindex="-1"':'onclick="'+click+'"')+' aria-label="'+esc((c.name||'')+' 第'+sp.s+'-'+sp.e+'节'+(c.teacher?' '+c.teacher:''))+'" style="top:'+(sp.s-1)*78+'px;height:'+((sp.e-sp.s+1)*78-4)+'px;left:calc('+((c.weekday-1)*100/7)+'% + 1px);width:calc('+(100/7)+'% - 2px);background:'+scheduleFill(color)+';border-color:'+color+';color:'+color+'"><div class="cn">'+formatGridCourseName(c.name||'')+'</div>';
    var ctName = gridTeacher(c);
    if (ctName) h += '<div class="ct">'+esc(ctName)+'</div>';
    if (c.classroom) h += '<div class="cs">@'+esc(c.classroom).replace(/([（(]\d+-\d+[）)])/g,'<span class="nw">$1</span>')+'</div>';
    if (exam) h += courseExamBadge;
    if (extra > 0) h += '<span class="demo-more" aria-hidden="true">+' + extra + '</span>';
    h += '</button>';
  });
  return h;
}
function renderScheduleResult(type, data) {
  const model = scheduleModel(data);
  const courses = model.courses;
  S.lastCourses = courses;
  /* #6 失配检测：只对真实解析产物（allWeeks 标记）检查；未登录空态不查。
     只挂警告条，不改数据、不自动修。 */
  var sanityHtml = '';
  if (data.allWeeks && typeof parseSanity === 'function') {
    var san = parseSanity(courses, data.lowConf || 0);
    if (!san.ok) {
      sanityHtml = '<div class="demo-unplaced" style="border-left:3px solid #c0392b;padding-left:8px">本表可能解析异常，请与教务系统核对' +
        diagFold('排查信息', san.reasons.join('；')) + '</div>';
    }
  }
  const w = scheduleWeek();
  /* 只在文字真的变了才写：写成一样的值也会替换文本节点，
     07-motion 的 MutationObserver 看到节点换了就给左上角周次加翻转动效。
     同一周内左右滑换天时周次没变，不该有那个「跳一跳」。 */
  var _tw = document.getElementById('tbWeekText'), _twTxt = '第 '+w+' 周';
  if (_tw && _tw.textContent !== _twTxt) _tw.textContent = _twTxt;
  /* 非当前学期没有“本周”概念：不做红字提示，也不给“回到本周” */
  var _isCurSem = selectedSemester() === currentSemester();
  document.getElementById('tbWeekText').parentElement.classList.toggle('other-week', _isCurSem && w !== currentWeek());
  document.getElementById('backCurrentWeek').hidden = !_isCurSem || w === currentWeek();
  document.getElementById('tbIconGrid').style.display = S.scheduleForm === 'list' ? 'none' : '';
  document.getElementById('tbIconList').style.display = S.scheduleForm === 'list' ? '' : 'none';
  const el = document.getElementById('resultContent');
  if (S.scheduleForm !== 'list') {
    const buttons = el.querySelector('.week-courses');
    if (buttons) {
      // 时间轴和分隔线是固定的，翻周时保留原节点和纵向滚动位置。
      const grid = weekGrid(model, w);
      S.gridCourses = grid.courses;
      S.gridOverflow = grid.overflow;
      buttons.innerHTML = gridButtonsHtml(grid, false, data.semester || selectedSemester(), type);
      el.querySelector('.demo-head').outerHTML = buildWeekHead(w);
      el.querySelectorAll('.demo-unplaced').forEach(node => node.remove());
    } else {
      el.innerHTML = buildSchedulePane(data,w,false,type);
    }
    if (sanityHtml) el.querySelector('.demo-head').insertAdjacentHTML('afterend', sanityHtml);
    if (S.gridOverflow > 0) {
      const tip = document.createElement('div'); tip.className = 'demo-unplaced demo-overflow-tip';
      tip.textContent = '同时段多门课，格内显示首门（+N 为门数），列表可看全部';
      el.querySelector('.demo-head').after(tip);
    }
    if (model.unplaced) {
      const notice = document.createElement('div'); notice.className = 'demo-unplaced';
      notice.textContent = model.unplaced+'门课程缺少节次信息，可切换列表查看';
      el.querySelector('.demo-head').after(notice);
    }
    return;
  }
  /* 横滑换天要拿同一份数据渲染相邻天，先存一份当前正在显示的 */
  S._tlData = Object.assign({}, data, {courses});
  el.innerHTML = sanityHtml + renderTodayScheduleList(S._tlData,w);
}

/* 启动流程：每一步单独兜住异常，任何一步出错都不能把后面的初始化一起掐掉。
   以前是 try{init()}finally{...}，init 一抛错，后面揭遮罩/搬磁贴/绑事件全部不执行，
   表现就是“卡在进不去课表页、也没有登录提示”。 */
function bootStep(name, fn) {
  try { fn(); } catch (e) {
    try { console.error('[boot] ' + name + ' failed', e); } catch (_) {}
    window.__bootFailed = window.__bootFailed || [];
    window.__bootFailed.push(name);
  }
}
/* reveal 必须先于 init：init 里任何一步抛错/卡住，正文也必须已经解锁，
   不能让「遮罩没撤」和「正文没画」同时发生，那种状态用户完全无法自救。 */
bootStep('reveal', function () {
  document.body.classList.remove('booting');
  requestAnimationFrame(function(){ requestAnimationFrame(function(){ document.body.classList.remove('booting'); }); });
  setTimeout(function(){ document.body.classList.remove('booting'); }, 500);
});
bootStep('init', init);
bootStep('splash', function () { if (window.dismissSplash) window.dismissSplash(); });
/* init 失败说明首屏还没搭起来：再试一次（很多时候是某个 DOM 尚未就绪的瞬时问题），
   仍然失败才降到提示。这一层是“进不去课表页”的最后一道防线。 */
if (window.__bootFailed && window.__bootFailed.indexOf('init') >= 0) {
  setTimeout(function () { bootStep('init-retry', init); }, 220);
}
bootStep('typeChange', onTypeChange);
bootStep('searchInputs', initSearchInputs);
bootStep('sourceButton', initSourceButton);
bootStep('accountUI', refreshAccountUI);
bootStep('experience', initExperience);
/* 磁贴搬出 #main：设置页会把 #main 设为 inert，磁贴留在里面就点不动了。
   搬出来之后仍是 fixed 定位，视觉和布局不变，设置页里也还能点。 */
bootStep('hoistTiles', function () {
  Array.prototype.forEach.call(
    ['todaySection','querySection','browseNav','cacheInfoSection','siteSection','settingsTile'],
    function(id){
      var el=document.getElementById(id);
      if(!el)return;
      el.classList.add('edge-tile');
      if(el.parentElement&&el.parentElement.id==='main')document.body.appendChild(el);
    });
  /* 浮层同样不能留在 #main 里：设置页会把 #main 设成 inert，
     浮层留在里面时搜索框、刷新、关闭、列表项全部点不动（用户实测报的正是这个）。
     它们本来就是 position:fixed + z-index 200/300，搬到 body 视觉与层叠都不变。 */
  Array.prototype.forEach.call(
    ['browseOverlay','browseSection','detailOverlay','detailSection','errorBox'],
    function(id){
      var el=document.getElementById(id);
      if(el&&el.parentElement&&el.parentElement.id==='main')document.body.appendChild(el);
    });
});
bootStep('settingsTile', function () {
  var tile = document.getElementById('settingsTile');
  if (!tile) return;
  var tab = tile.querySelector('.fd-tab');
  if (tab) tab.removeAttribute('onclick');
  if (tab) tile.onclick = function (e) {
    if (e.target !== tile && !tab.contains(e.target)) return;
    e.stopPropagation();
    if (tile._justDragged) return;
    onSettingsTabTap();
  };
});
/* 首屏自救：init 或首次查询中途挂了，结果区会是空的（只剩右边缘磁贴）。
   2.2s 后仍是空的，就主动重画一份空课表并给出提示，绝不把白屏留给用户。 */
setTimeout(function () {
  try {
    if (document.body.classList.contains('show-settings')) return;
    var rc = document.getElementById('resultContent');
    if (rc && rc.textContent.trim()) return;
    if (typeof window.__gotoSchedule === 'function') { window.__gotoSchedule(); return; }
    if (typeof renderResult === 'function') {
      renderResult('self', { courses: [], week: (typeof currentWeek === 'function' ? currentWeek() : 1), emptyWeek: true });
    }
  } catch (e) {}
}, 2200);

/* 底部那张 80 帧动图放到首帧之后挂，避免和首屏渲染抢 CPU */
setTimeout(function(){ document.body.classList.add('deco-ready'); }, 300);

/* 启动自检：无论上面哪一步挂了，都要保证停在「我的课表」上，并给出可操作的提示 */
setTimeout(function () {
  try {
    var failed = window.__bootFailed && window.__bootFailed.length;
    if (failed) {
      if (typeof scheduleTip === 'function') scheduleTip('启动时有模块未能初始化，已进入课表页，可下拉刷新重试');
      else if (typeof toast === 'function') toast('启动异常，可下拉刷新重试');
    }
  } catch (e) {}
}, 900);
