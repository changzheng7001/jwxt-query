/* ===== 返回栈（V347）=====
   系统返回键先交给 window.__jwxtBack()：
   1) 有弹层/浮窗 → 关最上层；
   2) 在设置页 → 回设置前那一页；
   3) 在结果页/课程页 → 回到上一个页面（DOM 快照 + 滚动位置 + 查询条件原样恢复）；
   4) 回到首页且没有更早页面 → 返回 exit，由原生 Activity 退出。
   不再依赖 WebView 历史记录（旧做法只压了少数几条，返回几次就退出 App）。 */
(function () {
  var stack = [];
  var overlays = [];
  var cur = null;            // 当前屏描述 {kind,type,sig,data,state,...}
  var pending = null;        // 下一次渲染要落成的目标 {type,sig}
  var restoring = false;
  var homePending = false;
  var homeQueryPending = false;
  var settingsUnder = null;
  var MAX = 30;

  function cloneParams(p) {
    try { return JSON.parse(JSON.stringify(p || {})); } catch (e) { return {}; }
  }
  function cloneCur(c) {
    if (!c) return null;
    if (c.kind === 'result') {
      return { kind: 'result', type: c.type, sig: c.sig, data: c.data, state: cloneState(c.state) };
    }
    if (c.kind === 'course') {
      return { kind: 'course', type: 'course', sig: c.sig, page: c.page, under: c.under ? cloneCur(c.under) : null };
    }
    return { kind: c.kind || 'settings' };
  }
  function cloneState(st) {
    st = st || {};
    return {
      queryType: st.queryType,
      semester: st.semester,
      scoreAll: !!st.scoreAll,
      emptyWeek: st.emptyWeek,
      emptySemester: st.emptySemester,
      emptyBuilding: st.emptyBuilding,
      scheduleView: st.scheduleView,
      scheduleForm: st.scheduleForm,
      listDay: st.listDay,
      lastParams: cloneParams(st.lastParams)
    };
  }
  function snapshotState() {
    var p = (typeof S !== 'undefined' && S.lastParams) ? cloneParams(S.lastParams) : {};
    return {
      queryType: (typeof S !== 'undefined') ? S.queryType : '',
      semester: (typeof selectedSemester === 'function' ? selectedSemester() : ((typeof S !== 'undefined' && S.semester) || '')),
      scoreAll: !!(typeof S !== 'undefined' && S.scoreAll),
      emptyWeek: (typeof S !== 'undefined') ? S.emptyWeek : undefined,
      emptySemester: (typeof S !== 'undefined') ? S.emptySemester : undefined,
      emptyBuilding: (typeof S !== 'undefined') ? S.emptyBuilding : undefined,
      scheduleView: (typeof S !== 'undefined') ? S.scheduleView : undefined,
      scheduleForm: (typeof S !== 'undefined') ? S.scheduleForm : undefined,
      listDay: (typeof S !== 'undefined') ? S.listDay : undefined,
      lastParams: p
    };
  }
  function sigOf(type, params, extra) {
    var sig = type + '|' + JSON.stringify(params || {});
    if (type === 'score' && typeof S !== 'undefined' && S.scoreAll) sig += '|all';
    if (extra) sig += '|' + extra;
    return sig;
  }

  /* ---------- 屏快照 ---------- */
  function captureResult(meta) {
    var el = document.getElementById('resultContent');
    var label = document.getElementById('resultLabel');
    var notice = document.getElementById('cacheNotice');
    var title = document.getElementById('tbResultTitle');
    if (!meta) return null;
    return {
      kind: 'result',
      cur: cloneCur(meta),
      html: el ? el.innerHTML : '',
      scroll: el ? el.scrollTop : 0,
      label: label ? label.textContent : '',
      noticeHidden: notice ? notice.classList.contains('hidden') : true,
      noticeText: notice ? notice.textContent : '',
      title: title ? title.textContent : ''
    };
  }
  function captureCourse() {
    var cp = document.getElementById('coursePage');
    if (!cp) return null;
    var under = null;
    if (cur && cur.under) under = captureResult(cur.under);
    var content = cp.querySelector('.study-content');
    return {
      kind: 'course',
      cur: cloneCur(cur),
      html: content ? content.innerHTML : '',
      page: (cur && cur.page) || (typeof S !== 'undefined' ? S.coursePage : null),
      lessons: (typeof S !== 'undefined') ? S.coursePageLessons : null,
      scroll: cp.scrollTop || 0,
      under: under
    };
  }
  function captureCurrent() {
    if (!cur) return null;
    if (cur.kind === 'settings') {
      var panel = document.getElementById('settingsSection');
      return { kind: 'settings', scroll: panel ? panel.scrollTop : 0 };
    }
    if (cur.kind === 'course') return captureCourse();
    return captureResult(cur);
  }
  function pushScreen() {
    if (!cur) return false;
    var snap = captureCurrent();
    if (!snap) return false;
    stack.push(snap);
    if (stack.length > MAX) stack.splice(0, stack.length - MAX);
    return true;
  }

  /* ---------- 结果还原 ---------- */
  function restoreResultSnapshot(s, opts) {
    opts = opts || {};
    var meta = s.cur;
    var st = cloneState(meta.state);
    var resultEl = document.getElementById('resultContent');
    var coursePage = document.getElementById('coursePage');
    var settingsVisible = document.body.classList.contains('show-settings');
    if (settingsVisible && typeof showTab === 'function') showTab('main', true);
    if (coursePage) coursePage.hidden = true;
    var mainEl = document.getElementById('main');
    var topEl = document.getElementById('mainTopbar');
    if (mainEl) mainEl.inert = false;
    if (topEl) topEl.inert = false;

    /* 先把查询条件、学期、成绩范围恢复，再重画页面外壳 */
    try {
      if (st.semester && typeof S !== 'undefined') {
        S.semester = st.semester;
        if (typeof applyQuerySemester === 'function') applyQuerySemester(st.semester);
      }
      if (st.queryType && typeof selectType === 'function') selectType(st.queryType);
      if (typeof setScoreAll === 'function' && st.scoreAll !== undefined) setScoreAll(!!st.scoreAll);
      if (typeof S !== 'undefined') {
        if (st.emptyWeek !== undefined) S.emptyWeek = st.emptyWeek;
        if (st.emptySemester !== undefined) S.emptySemester = st.emptySemester;
        if (st.emptyBuilding !== undefined) S.emptyBuilding = st.emptyBuilding;
        if (st.scheduleView !== undefined) S.scheduleView = st.scheduleView;
        if (st.scheduleForm !== undefined) S.scheduleForm = st.scheduleForm;
        if (st.listDay !== undefined) S.listDay = st.listDay;
        S.lastParams = cloneParams(st.lastParams);
        if (st.queryType) S.queryType = st.queryType;
      }
      var p = st.lastParams || {};
      var nm = document.getElementById('queryName');
      var wk = document.getElementById('queryWeek');
      var wd = document.getElementById('queryWeekday');
      if (nm && p.name !== undefined) nm.value = p.name;
      if (wk && p.week !== undefined) wk.value = p.week;
      if (wd && p.weekday !== undefined) wd.value = p.weekday;
    } catch (e) {}

    restoring = true;
    try {
      if (typeof renderResult === 'function') renderResult(meta.type, meta.data);
    } catch (e) {
      try { console.error('[back] restore render failed', e); } catch (_) {}
    } finally {
      restoring = false;
    }
    /* 用离开时的快照覆盖内容，保留页内展开项、选中的楼栋/标签等细节 */
    if (resultEl) {
      resultEl.innerHTML = s.html;
      resultEl.scrollTop = s.scroll || 0;
    }
    var label = document.getElementById('resultLabel');
    if (label) label.textContent = s.label || '';
    var notice = document.getElementById('cacheNotice');
    if (notice) {
      notice.textContent = s.noticeText || '';
      notice.classList.toggle('hidden', !!s.noticeHidden);
    }
    var title = document.getElementById('tbResultTitle');
    if (title && s.title) title.textContent = s.title;

    try {
      if (typeof S !== 'undefined') {
        if (st.emptyWeek !== undefined) S.emptyWeek = st.emptyWeek;
        if (st.emptySemester !== undefined) S.emptySemester = st.emptySemester;
        if (st.emptyBuilding !== undefined) S.emptyBuilding = st.emptyBuilding;
        if (st.scheduleForm !== undefined) S.scheduleForm = st.scheduleForm;
        if (st.scheduleView !== undefined) S.scheduleView = st.scheduleView;
        if (st.listDay !== undefined) S.listDay = st.listDay;
        S.lastParams = cloneParams(st.lastParams);
        S.lastType = meta.type;
        S.lastData = meta.data;
      }
    } catch (e) {}
    cur = cloneCur(meta);
    cur.state = cloneState(st);
  }

  function restoreCourseSnapshot(s) {
    if (s.under) restoreResultSnapshot(s.under);
    var cp = document.getElementById('coursePage');
    var content = cp ? cp.querySelector('.study-content') : null;
    if (content) content.innerHTML = s.html || '';
    if (typeof S !== 'undefined') {
      S.coursePage = s.page;
      S.coursePageLessons = s.lessons;
    }
    var mainEl = document.getElementById('main');
    var topEl = document.getElementById('mainTopbar');
    if (mainEl) mainEl.inert = true;
    if (topEl) topEl.inert = true;
    if (cp) {
      cp.hidden = false;
      cp.scrollTop = s.scroll || 0;
    }
    cur = {
      kind: 'course', type: 'course', sig: (s.cur && s.cur.sig) || '',
      page: s.page, under: (s.under && s.under.cur) ? cloneCur(s.under.cur) : null
    };
  }

  function restoreScreen(s) {
    if (!s) return;
    if (s.kind === 'settings') {
      if (typeof showTab === 'function') showTab('settings', true);
      var panel = document.getElementById('settingsSection');
      if (panel) panel.scrollTop = s.scroll || 0;
      cur = { kind: 'settings' };
      return;
    }
    if (s.kind === 'course') { restoreCourseSnapshot(s); return; }
    restoreResultSnapshot(s);
  }

  /* ---------- 弹层栈 ---------- */
  function pushOverlay(id, close) {
    for (var i = overlays.length - 1; i >= 0; i--) {
      if (overlays[i].id === id) overlays.splice(i, 1);
    }
    overlays.push({ id: id, close: close });
  }
  function removeOverlay(id) {
    for (var i = overlays.length - 1; i >= 0; i--) {
      if (overlays[i].id === id) overlays.splice(i, 1);
    }
  }

  /* ---------- 对其它模块的钩子 ---------- */
  function beforeNavigate(type, params, offlineKey) {
    if (homeQueryPending) {
      homeQueryPending = false;
      pending = { type: type, sig: 'home' };
      return;
    }
    var sig = sigOf(type, params || {}, '');
    if (pending && pending.sig === sig) return;
    if (cur && cur.sig === sig) { pending = null; return; }
    if (cur) pushScreen();
    pending = { type: type, sig: sig };
  }
  function beginHome() {
    if (cur && cur.sig === 'home') {
      pending = { type: 'self', sig: 'home' };
      return;
    }
    beforeNavigate('self', {}, '');
    pending = { type: 'self', sig: 'home' };
    homePending = true;
  }
  function expectHomeQuery() { homeQueryPending = true; }
  function onRendered(type, data, options) {
    if (restoring) return;
    if (homePending) homePending = false;
    if (pending && pending.type === type) {
      var sig = pending.sig;
      pending = null;
      cur = { kind: 'result', type: type, sig: sig, data: data, state: snapshotState() };
      return;
    }
    if (cur && cur.kind === 'result' && cur.type === type) {
      cur.data = data;
      cur.state = snapshotState();
    } else if (!cur) {
      cur = { kind: 'result', type: type, sig: 'auto|' + type, data: data, state: snapshotState() };
    }
  }
  function beforeOpenCourse() {
    var under = null;
    if (cur) {
      if (cur.kind === 'result') under = cloneCur(cur);
      else if (cur.kind === 'course' && cur.under) under = cloneCur(cur.under);
      pushScreen();
    }
    return under;
  }
  function afterOpenCourse(under, page) {
    var name = page && page.course ? page.course.name : '';
    cur = {
      kind: 'course', type: 'course',
      sig: 'course|' + name + '|' + (page ? page.semester : '') + '|' + (page ? page.type : ''),
      page: page, under: under
    };
  }
  function leaveCourseForJump() {
    if (cur && cur.kind === 'course') {
      pushScreen();
      cur = null;
    }
  }
  function onCourseClosedByCode() {
    if (cur && cur.kind === 'course') cur = cur.under || null;
  }
  function enterSettings() {
    if (cur && cur.kind === 'settings') return;
    settingsUnder = cur ? cloneCur(cur) : null;
    if (cur) pushScreen();
    cur = { kind: 'settings' };
  }
  function curSettings() { cur = { kind: 'settings' }; }
  function leaveSettings() {
    if (cur && cur.kind !== 'settings') return false;
    if (stack.length) { restoreScreen(stack.pop()); return true; }
    if (settingsUnder) cur = cloneCur(settingsUnder);
    else cur = null;
    settingsUnder = null;
    return false;
  }

  function back() {
    try { if (window.__diag) window.__diag('back', 'stack=' + stack.length + ' overlays=' + overlays.length); } catch (e) {}
    try { if (window.__clearLocateRing) window.__clearLocateRing(); } catch (e) {}
    try {
      if (overlays.length) {
        var top = overlays.pop();
        try { top.close(); } catch (e) {}
        return 'handled';
      }
      if (document.body.classList.contains('show-settings')) {
        if (stack.length) { restoreScreen(stack.pop()); return 'handled'; }
        if (typeof showTab === 'function') showTab('main', true);
        cur = settingsUnder ? cloneCur(settingsUnder) : cur;
        settingsUnder = null;
        return 'handled';
      }
      if (stack.length) {
        restoreScreen(stack.pop());
        return 'handled';
      }
      var cp = document.getElementById('coursePage');
      if (cp && !cp.hidden) {
        if (cur && cur.kind === 'course' && cur.under) {
          restoreResultSnapshot(captureResult(cur.under));
          cur = cloneCur(cur.under);
        } else if (typeof closeCoursePage === 'function') closeCoursePage();
        return 'handled';
      }
      return 'exit';
    } catch (e) {
      try { console.error('[back] failed', e); } catch (_) {}
      return 'handled';
    }
  }

  window.JwxtNav = {
    pushScreen: pushScreen,
    pushOverlay: pushOverlay,
    removeOverlay: removeOverlay,
    beforeNavigate: beforeNavigate,
    beginHome: beginHome,
    expectHomeQuery: expectHomeQuery,
    onRendered: onRendered,
    beforeOpenCourse: beforeOpenCourse,
    afterOpenCourse: afterOpenCourse,
    leaveCourseForJump: leaveCourseForJump,
    onCourseClosedByCode: onCourseClosedByCode,
    enterSettings: enterSettings,
    curSettings: curSettings,
    leaveSettings: leaveSettings,
    getCur: function () { return cur; },
    clear: function () { stack.length = 0; overlays.length = 0; }
  };
  window.__jwxtBack = back;
})();