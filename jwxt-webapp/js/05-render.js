/* ===== 05-render ===== 原 index.html 内联脚本第 2330-3103 行（顺序分片，逻辑未改） */

/* ===== V312 统一空态 =====
   原来各分支各写一行 .empty-text（「无成绩」），屏幕下大半屏空白，也不说为什么空。
   统一成「图标 + 主文案 + 一句原因 / 下一步」，不加新面板。 */
var EMPTY_ICONS = {
  doc:  '<svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5z"/><path d="M9 10h6M9 14h6"/></svg>',
  cal:  '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 7h12M8 12h12M8 17h12"/><circle cx="4" cy="7" r="1.1"/><circle cx="4" cy="12" r="1.1"/><circle cx="4" cy="17" r="1.1"/></svg>',
  room: '<svg viewBox="0 0 24 24"><path d="M4 20V9l8-5 8 5v11"/><path d="M10 20v-6h4v6"/></svg>'
};
function emptyStateHtml(title, sub, kind) {
  return '<div class="empty-state"><span class="es-icon">' + (EMPTY_ICONS[kind] || EMPTY_ICONS.doc) + '</span>'
    + '<div class="es-title">' + esc(title || '暂无数据') + '</div>'
    + (sub ? '<div class="es-sub">' + esc(sub) + '</div>' : '')
    + '</div>';
}

function renderTodayCourses(courses) {
  const el = document.getElementById('todayCourses');
  const sec = document.getElementById('todaySection');
  if (!el || !sec) return;
  const seen = new Set();
  const list = (courses || todayPersonalCourses()).filter(c => {
    const key = [c.name, c.period || c.periodLabel || '', c.classroom || ''].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  S.todayCourses = list;
  if (!list.length) {
    el.innerHTML = '<div class="today-course-empty">今日无课</div>';
    const cnt0 = document.getElementById('todayCount');
    if (cnt0) cnt0.textContent = '0门';
    sec.classList.remove('hidden');
    return;
  }
  list.sort((a, b) => todaySpan(a) - todaySpan(b));
  let h = '<div class="today-course-scroll">';
  list.forEach((c, i) => {
    const sp = todaySpan(c);
    h += '<button type="button" class="today-course-chip' + (sp % 2 === 0 ? ' pink' : '') +
      '" onclick="showCourseByIndex(' + i + ',\'today\')"><span class="tc-name">' + esc(c.name || '') +
      '</span><span class="tc-meta">第' + sp + '节 · ' + esc(c.classroom || '') + '</span></button>';
  });
  h += '</div>';
  el.innerHTML = h;
  const cnt = document.getElementById('todayCount');
  if (cnt) cnt.textContent = list.length + '门';
  sec.classList.remove('hidden');
}

var QUERY_NAME_LABELS = {teacher:'教师姓名', classroom:'教室名称', class:'班级名称', course:'课程名称', courselist:'课程名称'};
var queryNameDrafts = new Map();

function selectType(v) {
  S.queryType = v;
  var btns = document.querySelectorAll('.type-btn');
  for (var i = 0; i < btns.length; i++) {
    if (btns[i].dataset.v === v) btns[i].classList.add('active');
    else btns[i].classList.remove('active');
  }
  onTypeChange();
}

function checkCacheStatus() {
  refreshCacheList();
  const dot = document.getElementById('statusDotResult');
  if (!dot) return;
  if (S.loggedIn) { dot.style.background = 'var(--green)'; return; }
  const scope = activeAccountScope() || 'guest';
  const hasCache = hasCachePrefix(CK+'self_u'+scope+'_'+currentSemester()+'_') || hasCachePrefix(CK+'score_u'+scope+'_');
  dot.style.background = hasCache ? '#b5544f' : '';
}

// 缓存面板在磁贴展开或设置可见时才需要 DOM。两处共享同一份按账户的清单。
var cacheSnapshot;
var paintedCache = new WeakMap();
function refreshCacheList() {
  const settings = document.body.classList.contains('show-settings');
  const tile = document.getElementById('cacheInfoSection').classList.contains('open');
  if (!settings && !tile) return;
  const scope = activeAccountScope();
  if (!cacheSnapshot || cacheSnapshot.scope !== scope || cacheSnapshot.revision !== cacheRevision) {
    cacheSnapshot = {scope, revision:cacheRevision, info:cacheInventory(localStorage, scope)};
  }
  const info = cacheSnapshot.info;
  // 隔周重开或改校历后，空教室的可选周界限也要更新。
  const ranges = new Map();
  for (const item of info.groups[CACHE_LABELS.empty] || []) {
    const sem = item.semester || currentSemester();
    if (!ranges.has(sem)) ranges.set(sem, emptyWeekRange(sem));
  }
  const calendar = JSON.stringify(Array.from(ranges));
  const recent = (typeof recentCacheEntries === 'function') ? recentCacheEntries(scope) : [];
  const recentSig = recent.map(function (e) { return e.key + ':' + e.activity; }).join('|');
  function paint(id) {
    const el = document.getElementById(id);
    const old = paintedCache.get(el);
    if (old && old.info === info && old.calendar === calendar && old.recentSig === recentSig) return;
    const open = el.querySelector('.cache-category') ? Array.from(
      el.querySelectorAll('.cache-category[open]'), section => section.dataset.cacheCategory
    ) : null;
    el.innerHTML = renderCacheInventory(info, {collapsed:id === 'cacheList', open, ranges, recent:recent});
    paintedCache.set(el, {info, calendar, recentSig});
  }
  if (tile) paint('cacheList');
  if (settings) {
    paint('settingsCacheSummary');
    document.getElementById('cacheCount2').textContent = info.items + ' 项';
  }
}
window.addEventListener('storage', function (event) {
  if (event.storageArea !== localStorage) return;
  if (event.key === null || event.key.startsWith(CK)) {
    if (event.key === null) _cacheMemClear();
    else { delete _CACHE_MEM[event.key.slice(CK.length)]; cacheRevision++; }
    refreshCacheList();
  } else if (event.key === 'jwxt_active_account' || event.key.startsWith('jwxt_sem')) {
    refreshCacheList();
  }
});
function openCacheEntry(key) {
  var entry = cacheEntry(CK + key, activeAccountScope());
  if (!entry || !canOpenCacheEntry(entry)) return;
  if (typeof rememberRecentCache === 'function') rememberRecentCache(key);
  if (entry.browse) {
    if (entry.semester) applyQuerySemester(entry.semester);
    openBrowse(entry.type, false, entry.key);
    return;
  }
  var semester = entry.semester || (entry.type === 'score' ? '' : entry.type === 'empty' ? currentSemester() : selectedSemester());
  var week = entry.week || (semester === selectedSemester() ? currentWeek() : 1);
  openQueryResult(entry.type, {name:entry.name, semester:semester, week:week, weekday:entry.weekday || ''}, entry.key);
}

function clearAllCache() {
  if (!confirm('确定清空所有缓存数据吗？')) return;
  var keys = [];
  for (var i = 0; i < localStorage.length; i++) {
    var k = localStorage.key(i);
    if (k && k.indexOf(CK) === 0) keys.push(k);
  }
  keys.forEach(function(k) { localStorage.removeItem(k); });
  try { if (typeof _cacheMemClear === 'function') _cacheMemClear(); } catch(e) {}
  refreshCacheList();
  alert('已清空全部缓存');
}

function onTypeChange() {
  var t = S.queryType;
  var input = document.getElementById('queryName');
  var previous = input.dataset.queryType;
  if (previous !== t) {
    if (previous && NEEDS_NAME.includes(previous)) queryNameDrafts.set(previous, input.value);
    var name = queryNameDrafts.get(t);
    if (name === undefined && NEEDS_NAME.includes(t)) {
      try { name = localStorage.getItem('jwxt_lastname_' + t); } catch (e) {}
    }
    input.value = name || '';
    input.dataset.queryType = t;
  }
  input.placeholder = QUERY_NAME_LABELS[t] || '名称';
  input.setAttribute('aria-label', input.placeholder);
  syncScoreSemesterOption();
  document.getElementById('nameRow').classList.toggle('hidden', !NEEDS_NAME.includes(t));
  document.getElementById('weekRow').classList.toggle('hidden', !NEEDS_WEEK.includes(t));
  document.getElementById('semesterRow').classList.toggle('hidden', !NEEDS_SEM.includes(t));
  queueFloatLayout();
  var panel = document.getElementById('querySection');
  if (!panel.classList.contains('open') || document.activeElement === input) return;
  var field = NEEDS_NAME.includes(t) ? input : NEEDS_WEEK.includes(t) ? document.getElementById('queryWeek') : null;
  if (field) requestAnimationFrame(function () {
    if (S.queryType === t && panel.classList.contains('open') && !isSearchEditor(document.activeElement)) {
      revealQueryInput(field);
    }
  });
}

// ============ 查询 ============
function cacheAgeText(t) {
  var d = Date.now() - (t || 0);
  if (!t || d < 0) return '时间未知';
  if (d < 5 * 60 * 1000) return '刚刚';
  if (d < 60 * 60 * 1000) return Math.round(d / 60000) + ' 分钟前';
  if (d < 24 * 60 * 60 * 1000) return Math.round(d / 3600000) + ' 小时前';
  return Math.round(d / 86400000) + ' 天前';
}
/* 未登录空态：这是启动后没缓存时真正被看到的那一屏，不能是空白纸 */
function renderNoLoginState(type) {
  var label = (type === 'self') ? '你的课表' : '这一项数据';
  return '<div class="no-login-state">' +
      '<div class="nls-mark">Jwxt</div>' +
      '<div class="nls-title">还没有登录</div>' +
      '<div class="nls-desc">登录后可以拉取' + label + '。已经查过的数据不需要登录也能离线查看。</div>' +
      '<button type="button" class="nls-btn" onclick="accountAction()">去登录</button>' +
      '<button type="button" class="nls-link" onclick="openSettingsTile()">打开设置</button>' +
    '</div>';
}

const activeQueries = new Map();
let querySequence = 0;
function fetchQuery(key, type, params, force) {
  if (activeQueries.has(key)) return activeQueries.get(key);
  const request = Promise.resolve().then(() => doQuery(type, params, force))
    .finally(() => activeQueries.delete(key));
  activeQueries.set(key, request);
  return request;
}
function syncScoreSemesterOption() {
  const select = document.getElementById('querySemester');
  if (!select) return;
  let all = select.querySelector('option[value=""]');
  if (!all) {
    all = new Option('全部学期', '');
    select.prepend(all);
  }
  all.hidden = all.disabled = S.queryType !== 'score';
  select.value = S.queryType === 'score' && S.scoreAll ? '' : selectedSemester();
}
function setScoreAll(all) {
  S.scoreAll = all;
  syncScoreSemesterOption();
}

async function runQuery(forceRefresh, offlineKey, semesterChanged = false) {
  const requestId = ++querySequence;
  S.retryAfterLogin = null;
  const account = activeAccountScope();
  document.getElementById('cacheNotice').textContent='离线缓存 · 刷新可获取最新数据';
  var type = S.queryType;
  /* 课表类（本人/教师/班级/教室/课程）的数据源都是整学期，缓存也只存一份 _all：
     同一份数据不再按周拆成 20 份存，既省空间也不会互相打架。 */
  var params = {};
  if (NEEDS_NAME.includes(type)) {
    const input = document.getElementById('queryName');
    params.name = input.value.trim();
    if (!params.name && !offlineKey) {
      toggleDockFloat('querySection', true);
      scheduleTip('请输入' + (QUERY_NAME_LABELS[type] || '名称'));
      input.focus({preventScroll:true});
      return;
    }
  }
  if (NEEDS_WEEK.indexOf(type) >= 0) {
    const wkEl = document.getElementById('queryWeek');
    let wk = wkEl.value.trim();
    if (!wk) wk = String(currentWeek());   // 默认查询本周
    params.week = wk;
    if (type !== 'empty') params.weekday = document.getElementById('queryWeekday').value;
  }
  /* 课表类必须带学期：整学期缓存按学期分开存，缺了学期会读到别的学期的表 */
  if (NEEDS_SEM.indexOf(type) >= 0 || type === 'self' || type === 'empty' || FULL_SEM_TYPES.indexOf(type) >= 0) params.semester = selectedSemester();
  if (type === 'score' && S.scoreAll) params.semester = '';
  if (type === 'empty') {
    var range = emptyWeekRange(params.semester);
    if (range.first > range.last) {
      closeWeekPicker();
      if (window.JwxtNav) JwxtNav.beforeNavigate(type, params, offlineKey);
      showView('result', true);
      renderResult('empty', {semester:params.semester});
      return;
    }
    var week = Math.max(range.first, Math.min(range.last, parseInt(params.week, 10) || range.first));
    params.week = String(week);
    document.getElementById('queryWeek').value = params.week;
  }

  // 记住本次查询条件，供「前往官网」把同样的条件带过去
  /* 需要名称的查询：记住这个名字，下次点跳转磁贴可以直接查，不用再填一遍 */
  if (params.name) { try { localStorage.setItem('jwxt_lastname_' + type, params.name); } catch (e) {} }
  S.lastParams = params;
  S.lastPerformedType = type;

  var ck = cacheKey(type, params);
  if (FULL_SEM_TYPES.indexOf(type) >= 0) ck = cacheKey(type, { name: params.name, semester: params.semester }) + '_all';
  /* V361：成绩只有一份全量缓存（全部学期）。选单学期也读这一份，渲染前再筛出该学期 */
  if (type === 'score') ck = cacheKey('score');
  /* 进入结果页之前，把当前页面存进返回栈（同一页刷新不重复入栈） */
  if (window.JwxtNav) JwxtNav.beforeNavigate(type, params, offlineKey);
  var cached = offlineKey && getCache(offlineKey);
  if (!cached) cached = type === 'empty' ? emptyWeekCache(params.week, params.semester) : getCache(ck);
  if (type === 'course' && !cached?.data.courses?.length) cached = null;
  /* 考试安排：旧版本用错参数时把「未查询到数据」存成了空缓存，读到时当没缓存处理，
     否则以后一直显示「这学期没有考试安排」而不再联网。 */
  if (type === 'exam' && cached && !(cached.data.exams || []).length) cached = null;
  /* 整学期课表：键拼法对不上时再扫一遍，避免「缓存面板里有、查询却读不到」 */
  if (!cached && FULL_SEM_TYPES.indexOf(type) >= 0 && typeof findAllSemCache === 'function') {
    var alt = findAllSemCache(type, params.name, params.semester);
    if (alt) { cached = alt; ck = cacheKey(type, { name: params.name, semester: params.semester }) + '_all'; }
  }
  /* 兼容老版本留下的按周缓存：整学期还没拉过时，至少先把上次那一周画出来，不跳空白页 */
  if (!cached && FULL_SEM_TYPES.indexOf(type) >= 0) cached = getCache(cacheKey(type, params));
  if (type === 'course' && !cached?.data.courses?.length && params.week) {
    cached = findCourseScheduleCache(params.name, params.semester, params);
  }

  if (type === 'gpa') {
    const all = getCache(cacheKey('score'));
    if (all && (!cached || all.t > cached.t)) cached = {t:all.t, data:calcGPA(all.data)};
  }
  if (!cached && semesterChanged && !forceRefresh && FULL_SEM_TYPES.includes(type)) {
    const otherWeek = latestScheduleWeek(type, params);
    if (otherWeek) {
      cached = otherWeek.cached;
      params.week = String(otherWeek.week);
      document.getElementById('queryWeek').value = params.week;
    }
  }

  // 有缓存：直接显示缓存，不要后台拉新
  if (cached && (!forceRefresh || !S.loggedIn)) {
    showView('result', true);
    document.getElementById('cacheNotice').classList.remove('hidden');
    document.getElementById('cacheNotice').textContent = '已加载缓存数据 · ' + cacheAgeText(cached.t);
    var typeName = '';
    for (var i = 0; i < TYPES.length; i++) { if (TYPES[i].v === type) { typeName = TYPES[i].l; break; } }
    document.getElementById('resultLabel').textContent = typeName + ' (缓存)';
    try {
      renderResult(type, type === 'score' ? scoreForSemester(cached.data, params.semester) : cached.data);
    } catch(err) {
      document.getElementById('resultContent').innerHTML = '<div class="error-box">渲染出错，请点刷新重试<br><span style="font-size:12px;opacity:.7">'+esc(err.message)+'</span></div>';
    }
    if (semesterChanged) scheduleTip((params.semester ? semesterLabel(params.semester) : '全部学期') + ' · 已加载缓存数据');
    return;
  }

  if (!S.loggedIn) {
    S.retryAfterLogin = {type, params, force:false};
    showView('result', true);
    if (SCHEDULE_TYPES.includes(type) || type === 'empty') {
      renderResult(type, {courses:[], error:'本周暂无课程'});
      S.noLoginEmpty = true;
    } else {
      renderQueryLoading(type);
      document.getElementById('resultContent').innerHTML = renderNoLoginState(type);
    }
    document.getElementById('cacheNotice').classList.add('hidden');
    scheduleTip('当前选择没有缓存，登录后可查询');
    return;
  }

  // 需要拉新数据
  showView('result', true);
  renderQueryLoading(type);
  /* 原生 httpRequest 是同步阻塞的，先让出一帧，保证上面这句“查询中”真的被画出来 */
  await new Promise(function(r){ setTimeout(r, 0); });

  try {
    const data = await fetchQuery(ck, type, params, forceRefresh);
    if (account !== activeAccountScope()) return;
    if(data&&data.error)throw new Error(data.error);
    if (type === 'self' && !data.allWeeks && data.week) ck = cacheKey(type, params);
    const saved = type === 'score' ? !!getCache(ck) : setCache(ck, data);
    if (requestId !== querySequence) return;
    document.getElementById('cacheNotice').classList.add('hidden');
    var typeName2 = '';
    for (var ti = 0; ti < TYPES.length; ti++) { if (TYPES[ti].v === type) { typeName2 = TYPES[ti].l; break; } }
    document.getElementById('resultLabel').textContent = typeName2;
    renderResult(type, type === 'score' ? scoreForSemester(data, params.semester) : data);
    if(!saved){document.getElementById('cacheNotice').textContent='本次查询未能保存离线缓存';document.getElementById('cacheNotice').classList.remove('hidden');}
    if (forceRefresh && saved) scheduleTip('已更新');
    checkCacheStatus();renderTodayCourses();
  } catch(e) {
    if (requestId !== querySequence || account !== activeAccountScope()) return;
    var msg = String(e && e.message || '');
    /* 登录态失效时别再报“查不到”：直接拉起系统登录框，登录成功后自动重跑这次查询 */
    if (cached) {
      document.getElementById('cacheNotice').classList.remove('hidden');
      renderResult(type, type === 'score' ? scoreForSemester(cached.data, params.semester) : cached.data);
      scheduleTip('刷新失败，已保留并显示离线缓存');
      return;
    }
    if (!S.loggedIn || e.auth || /登录|会话|未登|Logon/i.test(msg)) {
      S.loggedIn = false;
      try { setSessionFlagNative(false); } catch (e) {}
      S.retryAfterLogin = { type: type, params: params, force: true };
      showLogin();
      document.getElementById('resultContent').innerHTML =
        '<div class="authx">'+
          '<div class="authx-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
            '<rect x="4.6" y="10.4" width="14.8" height="9.6" rx="2.6"/><path d="M8.3 10.4V7.7a3.7 3.7 0 0 1 7.4 0v2.7"/><path d="M12 14.6v2.2"/>'+
          '</svg></div>'+
          '<h3 class="authx-title">登录已过期</h3>'+
          '<p class="authx-sub">重新登录后会接着刚才的查询继续，不用再点一次。</p>'+
          '<div class="authx-actions">'+
            '<button class="authx-btn primary" onclick="showLogin()">重新登录</button>'+
            '<button class="authx-btn ghost" onclick="runQuery(true)">重试</button>'+
          '</div>'+
        '</div>';
      scheduleTip('登录状态已失效，请先登录');
      return;
    }
    // 出错时，先显示错误信息，不管有没有缓存
    document.getElementById('cacheNotice').classList.remove('hidden');
    var authHint = (!S.loggedIn || /登录|会话|未登|Logon|课表为空|未查询到/i.test(msg))
      ? '<div style="margin-top:8px;font-size:13px;opacity:.9">可能是登录状态已失效。</div>'
      : '';
    document.getElementById('resultContent').innerHTML = '<div class="error-box" style="padding:20px;">查询出错: '+esc(e.message)+authHint+
      '<div style="margin-top:14px;display:flex;gap:10px">'+
      '<button onclick="showLogin()" style="flex:1;padding:11px;border-radius:10px;border:0;background:#7c4034;color:#fff;font-size:14px;">重新登录</button>'+
      '<button onclick="runQuery(true)" style="flex:1;padding:11px;border-radius:10px;border:1px solid rgba(0,0,0,.12);background:transparent;color:inherit;font-size:14px;">重试</button></div>'+
      diagFold('排查信息', '类型: '+type+' · 参数: '+JSON.stringify(params))+'</div>';
  }
}

/* 查询进行中的画面：说人话、分阶段，并且日期条按「当前所选学期的这一周」画。
   以前这里直接把内部类型名摊给用户看（「查询中... 类型: self」），
   而且顶栏周次和日期条要等查询成功才刷新，切学期后就会自相矛盾。 */
var SCHEDULE_TYPES = ['self','teacher','classroom','class','course'];
function renderQueryLoading(type) {
  S.lastType = type;
  S.lastData = null;
  var isSched = SCHEDULE_TYPES.indexOf(type) >= 0;
  const title = TYPES.find(item => item.v === type);
  if (title) document.getElementById('tbResultTitle').textContent = title.l;
  document.body.classList.toggle('schedule-result', isSched);
  document.body.classList.toggle('empty-result', type === 'empty');
  const hasWeek = isSched || type === 'empty';
  const hasTerm = isSched || NEEDS_SEM.includes(type);
  document.getElementById('tbWeekRow').style.visibility = hasWeek ? '' : 'hidden';
  document.getElementById('tbSemRow').style.display = hasTerm ? '' : 'none';
  document.getElementById('tbWeekRow').parentElement.style.display = hasWeek || hasTerm ? '' : 'none';
  document.getElementById('backCurrentWeek').hidden = true;
  updateSemesterText();
  if (isSched) {
    /* 顶栏周次/学期文案立刻对齐，不等数据回来 */
    try {
      var w = scheduleWeek();
      var tb = document.getElementById('tbWeekText');
      if (tb) tb.textContent = '第 '+w+' 周';
      document.getElementById('resultContent').innerHTML =
        '<div class="demo-pane">' + buildWeekHead(w) +
        '<div style="padding:26px 20px;text-align:center;"><div class="loading"><span class="spinner"></span></div>' +
        '<div id="queryStage" style="margin-top:10px;font-size:13px;opacity:.75;">正在取课表…</div></div></div>';
      return;
    } catch (e) {}
  }
  /* 非课表类：给几根骨架条，慢网下不再只有一个转圈 */
  document.getElementById('resultContent').innerHTML =
    '<div style="padding:20px 18px;"><div class="loading"><div class="fx-skel"></div><div class="fx-skel"></div>' +
    '<div class="fx-skel" style="width:72%"></div></div>' +
    '<div id="queryStage" style="margin-top:6px;text-align:center;font-size:13px;opacity:.75;">正在查询…</div></div>';
}
/* 换阶段提示：慢网下让用户知道在等什么，而不是对着一行字干等 */
function setQueryStage(msg) {
  var el = document.getElementById('queryStage');
  if (el) el.textContent = msg;
}

// ============ 渲染结果 ============
// ============ 空教室面板 ============
function emptyData() {
  return (S.lastData && S.lastData.buildings && S.lastData.buildings.length) ? S.lastData : null;
}
function emptyBuildingIndex(data, name) {
  if (!data || !data.buildings) return -1;
  for (var i = 0; i < data.buildings.length; i++) if (data.buildings[i].building === name) return i;
  return -1;
}
function emptyWeekOf(data) {
  return parseInt((data && data.week) || S.emptyWeek || currentWeek(), 10) || currentWeek();
}
function emptyWeekRange(semester = S.emptySemester || selectedSemester(), today = new Date()) {
  var start = new Date(semesterStartDate(semester) + 'T00:00:00');
  var startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  var todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  var week = Math.floor((todayDay - startDay) / (7 * 86400000)) + 1;
  return {first:Math.max(1, week || 1), last:semesterWeekCount(semester)};
}
function emptyWeekCache(week, semester) {
  var key = cacheKey('empty', {semester: semester, week: week});
  var cached = getCache(key);
  // 旧版把星期写进了缓存键，但请求返回的是整周的教学楼数据。
  for (var day = 1; !cached && day <= 7; day++) cached = getCache(key + '_d' + day);
  return cached;
}
function emptyCachedWeek(week, semester) {
  var cached = emptyWeekCache(week, semester);
  return cached && cached.data && cached.data.buildings && cached.data.buildings.length ? cached.data : null;
}
/* 左上角周次：只有数字真的变了才写 DOM。
   原来每次重画都无条件写一遍 textContent，07-motion 的 MutationObserver 就会重播一次翻转，
   左右切教学楼时周次明明没变也「一跳一跳」。 */
function setTopbarWeek(w) {
  var wt = document.getElementById('tbWeekText');
  var txt = '第 ' + w + ' 周';
  if (wt && wt.textContent !== txt) wt.textContent = txt;
  var wr = document.getElementById('tbWeekRow');
  if (wr) wr.classList.toggle('other-week', w !== currentWeek());
}
function emptyParts() {
  var stage = document.getElementById('ebStage');
  if (!stage) return null;
  return {
    stage: stage,
    cur: document.getElementById('ebCur'),
    ghost: document.getElementById('ebGhost'),
    strip: document.getElementById('ebStrip'),
    ind: document.getElementById('ebInd'),
    head: document.getElementById('ebHead'),
    title: document.getElementById('ebTitle'),
    sub: document.getElementById('ebSub')
  };
}
/* 选中块停在当前教学楼按钮上；instant=true 时不走过渡（重画之后直接落位，不从旧位置滑过来） */
function emptyPlaceInd(instant) {
  var p = emptyParts(); if (!p || !p.ind || !p.strip) return;
  var btns = p.strip.querySelectorAll('.eb-bbtn');
  for (var i = 0; i < btns.length; i++) {
    if (!btns[i].classList.contains('on')) continue;
    if (instant) p.ind.style.transition = 'none';
    p.ind.style.width = btns[i].offsetWidth + 'px';
    p.ind.style.transform = 'translateX(' + btns[i].offsetLeft + 'px)';
    if (instant) { void p.ind.offsetWidth; p.ind.style.transition = ''; }
    return;
  }
}
/* 拖动中：选中块在当前楼和相邻楼之间按拖动比例走，1:1 跟手 */
function emptyIndDrag(from, to, ratio, animate) {
  var p = emptyParts(); if (!p || !p.ind || !p.strip) return;
  var btns = p.strip.querySelectorAll('.eb-bbtn');
  var a = btns[from], b = btns[to];
  if (!a || !b) return;
  var x = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * ratio;
  var w = a.offsetWidth + (b.offsetWidth - a.offsetWidth) * ratio;
  p.ind.style.transition = animate ? '' : 'none';
  p.ind.style.width = w + 'px';
  p.ind.style.transform = 'translateX(' + x + 'px)';
}
function emptySyncLabels(bd, week) {
  var p = emptyParts(); if (!p) return;
  if (p.title) p.title.textContent = bd.label;
  if (p.sub) p.sub.textContent = '共 ' + bd.rooms.length + ' 间 · 点击格子查看';
  if (p.head && week) p.head.textContent = '第' + week + '周 · 周一至周五 · 点击格子查看具体空教室';
}
function emptyMarkActive(i) {
  var p = emptyParts(); if (!p || !p.strip) return;
  var btns = p.strip.querySelectorAll('.eb-bbtn');
  for (var k = 0; k < btns.length; k++) btns[k].classList.toggle('on', k === i);
}
function emptyPickBuilding(index) {
  var p = emptyParts();
  var data = emptyData();
  var building = data && data.buildings[index];
  if (!p || !building) return;
  emptyFinishSlide(p);
  p = emptyParts();
  data = emptyData();
  index = emptyBuildingIndex(data, building.building);
  var from = emptyBuildingIndex(data, S.emptyBuilding);
  if (index < 0 || index === from) return;
  var info = {kind:'b', dir:index > from ? 1 : -1, from:from, to:index, bd:data.buildings[index]};
  emptyPreview(p, info, 0);
  void p.ghost.offsetWidth;
  emptyAnimateSlide(p, info);
}
function emptyScrollStripTo(i) {
  var p = emptyParts(); if (!p || !p.strip) return;
  var btn = p.strip.querySelectorAll('.eb-bbtn')[i];
  if (!btn || !p.strip.scrollTo) return;
  try {
    p.strip.scrollTo({ left: Math.max(0, btn.offsetLeft - p.strip.clientWidth / 2 + btn.offsetWidth / 2), behavior: 'smooth' });
  } catch (e) {}
}
/* 格子详情：玻璃浮层，和主页面板同一套材质 */
function showEmptyDetail(dayIdx, slotIdx) {
  var data = emptyData(); if (!data) return;
  var bi = emptyBuildingIndex(data, S.emptyBuilding);
  var bd = data.buildings[bi >= 0 ? bi : 0];
  if (!bd) return;
  var free = (bd.grid[slotIdx] && bd.grid[slotIdx][dayIdx]) || [];
  var DAY_LABELS = ['周一','周二','周三','周四','周五'];
  var SLOT_LABEL = ['第1-2节','第3-4节','第5-6节','第7-8节','第9-10节','第11-12节'];
  var byFloor = {};
  free.forEach(function (r) {
    var m = r.match(/-\s*(\d)/);
    var fl = m ? parseInt(m[1], 10) : 0;
    if (!byFloor[fl]) byFloor[fl] = [];
    byFloor[fl].push(r);
  });
  var floors = Object.keys(byFloor).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
  var body = '<div class="eb-dt-tt"><b>' + esc(bd.label) + '</b><span>' + DAY_LABELS[dayIdx] + ' · ' + SLOT_LABEL[slotIdx] + '</span></div>'
    + '<div class="eb-dt-count">共 ' + free.length + ' 间空教室</div>';
  if (!floors.length) body += '<div class="eb-dt-none">这一格没有空教室</div>';
  floors.forEach(function (fl) {
    body += '<div class="eb-dt-floor"><b>' + (fl === '0' ? '其他' : fl + '楼') + '</b><div class="eb-dt-rooms">';
    byFloor[fl].forEach(function (room) {
      body += '<button type="button" class="eb-dt-room" data-empty-room="' + esc(room) + '">' + esc(room) + '</button>';
    });
    body += '</div></div>';
  });
  openDetailSheet('空教室详情', body);
  bindDetailFields();
}
/* 一栋楼的矩阵：表头日期按「当前周 + 偏移」算，相邻周滑进来时日期也跟着对 */
function emptyGridHtml(bd, week) {
  var DAY_CH = ['一','二','三','四','五'];
  var now = new Date();
  var monday = new Date(semesterStartDate(S.emptySemester || selectedSemester()) + 'T00:00:00');
  monday.setDate(monday.getDate() + (week - 1) * 7);
  var todayIndex = -1;
  var h = '<div class="eb-grid">';
  h += '<div class="eb-corner">' + (monday.getMonth() + 1) + '月</div>';
  for (var di = 0; di < 5; di++) {
    var d = new Date(monday); d.setDate(monday.getDate() + di);
    var isToday = d.toDateString() === now.toDateString();
    if (isToday) todayIndex = di;
    h += '<div class="eb-day' + (isToday ? ' on' : '') + '"><span>周' + DAY_CH[di] + '</span><b>' + d.getDate() + '</b></div>';
  }
  /* #12 单源：大节时间 = 小节表（06-ui SCHEDULE_TIMES）每两节合并 */
  var EMPTY_TIMES = SCHEDULE_TIMES.filter(function (_, i) { return i % 2 === 0; })
    .map(function (t, i) { return [t[0], SCHEDULE_TIMES[2 * i + 1][1]]; });
  bd.grid.forEach(function (row, si) {
    h += '<div class="eb-slot"><b>' + (si + 1) + '</b><span>' + EMPTY_TIMES[si][0] + '<br>' + EMPTY_TIMES[si][1] + '</span></div>';
    row.forEach(function (free, di2) {
      var n = free.length;
      var now2 = di2 === todayIndex;
      if (n > 0) {
        h += '<button type="button" class="eb-cell' + (now2 ? ' now' : '') + '" onclick="showEmptyDetail(' + di2 + ',' + si + ')"><b>' + n + '</b><span>间空</span></button>';
      } else {
        h += '<div class="eb-cell none"></div>';
      }
    });
  });
  return h + '</div>';
}
/* 没查过的那一周：滑进来时先给一张占位页，松手后再发请求 */
function emptyPendingHtml(week) {
  return '<div class="eb-pending"><b>第 ' + week + ' 周</b><span>松手后查询这一周</span></div>';
}

/* 渲染兜底：任何一步抛错都要留下可读的内容和可操作的重试入口。
   以前 throw 会停在中途——body 已经带上 in-result/schedule-result，
   #resultContent 还是空的，屏幕就变成一整片米色 + 右边缘磁贴，没有任何自救路径。 */
function renderResult(type, data, options) {
  try { return renderResultImpl(type, data, options); }
  catch (e) {
    try { console.error('[render] failed', e); } catch (_) {}
    var el0 = document.getElementById('resultContent');
    if (el0) el0.innerHTML = '<div class="empty-state"><span class="es-icon">' + EMPTY_ICONS.doc + '</span><div class="es-title">课表渲染出错，已兜底显示</div>'
      + '<div class="es-sub">' + esc(String((e && e.message) || e)) + '</div>'
      + '<button class="es-btn" onclick="runQuery(true)">重新加载</button></div>';
    try { if (typeof scheduleTip === 'function') scheduleTip('渲染出错，已回到可用状态，可点「重新加载」'); } catch (_) {}
  }
}
/* ===== 各查询类型的内容面板（#10 拆分）=====
   从 renderResultImpl 逐分支机械搬出，逻辑未动；renderResultImpl 只剩
   「画外壳（顶栏/周次/学期行）+ 按类型分发 + 兜底空态」。 */
function termToSemester(term) {
  var s = String(term || '').trim();
  if (/^\d{4}-\d{4}-[12]$/.test(s)) return s;
  var m = s.match(/^(\d{4})-(\d{4})学年?第?([12一二])学期$/);
  if (m) return m[1] + '-' + m[2] + '-' + (m[3] === '一' ? '1' : (m[3] === '二' ? '2' : m[3]));
  m = s.match(/^(\d{4})-秋季$/);
  if (m) { var y = parseInt(m[1], 10); return y + '-' + (y + 1) + '-1'; }
  m = s.match(/^(\d{4})-春季$/);
  if (m) { var y2 = parseInt(m[1], 10); return (y2 - 1) + '-' + y2 + '-2'; }
  return '';
}
function scoreTermSortKey(term) {
  var code = termToSemester(term);
  var m = code.match(/^(\d{4})-(\d{4})-([12])$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 2 + (m[3] === '2' ? 1 : 0);
}
function courseNatureTagClass(n) {
  n = String(n || '');
  if (/专业任选|专业选修/.test(n)) return 'blue';
  if (/公共任选|公共选修|公选/.test(n)) return 'yellow';
  return '';
}
/* 把同一门课的多次成绩（正常考试 / 补考 / 重修）归到一组，按学期先后排列 */
function groupScoreCourses(courses) {
  var groups = [], map = {};
  (courses || []).forEach(function (c, i) {
    var code = courseCodeKey(c.code);
    var key = code ? ('c:' + code) : ('n:' + courseNameKey(c.name));
    if (!map[key]) {
      map[key] = { key: key, name: c.name || '未命名课程', code: c.code || '', courseNature: c.courseNature || '', examType: c.examType || '', attempts: [] };
      groups.push(map[key]);
    }
    var g = map[key];
    if (!g.code && c.code) g.code = c.code;
    if (!g.courseNature && c.courseNature) g.courseNature = c.courseNature;
    if (!g.examType && c.examType) g.examType = c.examType;
    g.attempts.push({ row: c, i: i });
  });
  groups.forEach(function (g) {
    /* 补考/重修行的"发生学期"是补重学期，排序要用它，否则 45→41 这种会前后颠倒 */
    var keyed = g.attempts.map(function (a) { return { a: a.row, i: a.i, k: scoreTermSortKey(a.row.retakeSemester || a.row.semester) }; });
    if (keyed.every(function (x) { return x.k !== null; })) {
      keyed.sort(function (x, y) { return (x.k - y.k) || (x.i - y.i); });
    }
    g.attempts = keyed.map(function (x) { return x.a; });
    /* 认定成绩：缓考/缺考/免修只留档不参与；其余取最高一次（同分取靠后），与教务 max 口径一致 */
    var valid = g.attempts.filter(function (a) { return !scoreSkipRow(a); });
    var pool = valid.length ? valid : g.attempts;
    var best = null;
    pool.forEach(function (a) { best = scoreBetter(best, a) || best; });
    g.final = best || g.attempts[g.attempts.length - 1] || {};
    g.fail = !isPass(g.final.grade);
    g.credit = g.final.credit || (g.attempts[0] && g.attempts[0].credit) || 0;
    g.semester = g.final.semester || (g.attempts[0] && g.attempts[0].semester) || '';
    g.multi = g.attempts.length > 1;
  });
  return groups;
}
function scoreAttemptLabel(a) {
  var bits = [];
  if (a.semester) bits.push(a.semester);
  var nat = String(a.examNature || '').trim();
  if (nat && nat !== '正常考试') bits.push(nat);
  if (a.retakeSemester && a.retakeSemester !== a.semester) bits.push('补重学期 ' + a.retakeSemester);
  var head = bits.length ? bits.join(' · ') + ' ' : '';
  var flag = String(a.gradeFlag || '').trim();
  if (flag && /缓考|缺考|免修|作弊|违纪/.test(flag)) return head + flag;
  return head + String(a.grade || '—');
}
function renderScorePane(el, data) {
  if (!data.courses || !data.courses.length) {
    el.innerHTML = emptyStateHtml('无成绩', '这个学期还没有成绩记录。换一个学期，或登录后刷新再查一次。', 'doc');
    return;
  }
  /* 成绩查询：玻璃卡片。同一门课多次考试（挂科后补考/重修）合并进同一张卡片，
     右侧显示最终成绩，下方列出每一次的成绩。点击卡片打开成绩详情。 */
  const groups = groupScoreCourses(data.courses);
  S.scoreCards = groups;
  const sems = [];
  groups.forEach(function (g) {
    const s = g.semester || '';
    if (s && sems.indexOf(s) < 0) sems.push(s);
  });
  const multiSem = sems.length > 1;
  let totalCredit = 0, failed = 0;
  groups.forEach(function (g) {
    totalCredit += parseFloat(g.credit) || 0;
    if (g.fail) failed++;
  });
  const fmtCredit = function (n) { return Math.abs(n - Math.round(n)) < 0.001 ? String(Math.round(n)) : n.toFixed(1); };
  let h = '<div class="score-list">';
  h += '<div class="score-summary">'
    + '<div><b>' + groups.length + '</b><span>课程</span></div>'
    + '<div><b>' + fmtCredit(totalCredit) + '</b><span>学分</span></div>'
    + '<div><b' + (failed ? ' class="bad"' : '') + '>' + failed + '</b><span>挂科</span></div>'
    + '</div>';
  let lastSem = null, groupOpen = false;
  groups.forEach(function (g, idx) {
    const c = g.final;
    if (multiSem && g.semester !== lastSem) {
      if (groupOpen) h += '</div>';
      lastSem = g.semester;
      h += '<div class="score-sem">' + esc(g.semester || '未知学期') + '</div><div class="score-group">';
      groupOpen = true;
    }
    const fail = g.fail;
    const gradeText = String(c.grade || '—');
    const numeric = parseFloat(gradeText);
    const high = !fail && ((!isNaN(numeric) && numeric >= 90) || gradeText === '优秀' || gradeText === '优');
    const meta = [];
    if (g.credit) meta.push((parseFloat(g.credit) || 0) + ' 学分');
    if (c.gpa !== null && c.gpa !== undefined && c.gpa !== 0) meta.push('绩点 ' + c.gpa);
    var tags = '';
    if (g.examType) tags += '<span class="el-tag' + (/考试/.test(g.examType) ? ' exam' : '') + '">' + esc(g.examType) + '</span>';
    if (g.courseNature) tags += '<span class="el-tag' + (courseNatureTagClass(g.courseNature) ? ' ' + courseNatureTagClass(g.courseNature) : '') + '">' + esc(g.courseNature) + '</span>';
    if (g.multi) tags += '<span class="el-tag multi">考 ' + g.attempts.length + ' 次</span>';
    const sub = [];
    if (g.semester) sub.push(g.semester);
    if (g.code) sub.push('课程编号 ' + g.code);
    h += '<div class="score-card' + (fail ? ' fail' : '') + '" role="button" tabindex="0" onclick="openScoreDetail(' + idx + ')">'
      + '<div class="score-top"><div class="score-name">' + esc(g.name) + '</div>'
      + '<div class="score-grade' + (high ? ' high' : '') + '">' + esc(gradeText) + '</div></div>';
    if (tags) h += '<div class="el-tags score-tags">' + tags + '</div>';
    if (meta.length) h += '<div class="score-meta">' + meta.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div>';
    if (g.multi) {
      h += '<div class="score-attempts">';
      g.attempts.forEach(function (a, ai) {
        var skip = scoreSkipRow(a);
        h += '<div class="score-attempt' + (skip ? ' skip' : (isPass(a.grade) ? ' pass' : ' fail')) + '"><i>第' + (ai + 1) + '次</i><span>' + esc(scoreAttemptLabel(a)) + '</span></div>';
      });
      h += '</div>';
    }
    if (sub.length) h += '<div class="score-sub">' + esc(sub.join(' · ')) + '</div>';
    h += '</div>';
  });
  if (groupOpen) h += '</div>';
  el.innerHTML = h + '</div>';
}
function openScoreDetail(idx) {
  var g = (S.scoreCards || [])[idx];
  if (!g) return;
  S.scoreDetailGroup = g;
  S.examDetailSemester = termToSemester(g.semester) || selectedSemester();
  var c = g.final;
  var h = '<div class="exam-dhead">'
    + '<div class="exam-dwhen">' + esc(g.semester || '') + (g.multi ? ' · 共考 ' + g.attempts.length + ' 次' : '') + '</div>'
    + '<button type="button" class="exam-dname-btn dt-name" data-v="' + esc(g.name) + '" onclick="openScoreCourseDetail()"><span>' + esc(g.name) + '</span><i>课程详情</i></button>'
    + '</div><div class="dt-grid">';
  var rows = [
    ['成绩', String(c.grade || '')],
    ['绩点', (c.gpa === null || c.gpa === undefined) ? '' : String(c.gpa)],
    ['学分', g.credit ? String(g.credit) : ''],
    ['学时', c.hours ? String(c.hours) : ''],
    ['考核方式', g.examType || ''],
    ['考试性质', c.examNature || ''],
    ['课程性质', g.courseNature || ''],
    ['课程外属性', c.courseAttr || ''],
    ['课程编号', g.code || ''],
    ['补重学期', c.retakeSemester || '']
  ];
  rows.forEach(function (r) {
    if (!r[1]) return;
    var wide = r[1].length > 12 ? ' wide' : '';
    h += '<div class="exam-dfield dt-field' + wide + '" data-v="' + esc(r[1]) + '"><div class="exam-dk">' + esc(r[0]) + '</div><div class="exam-dv">' + esc(r[1]) + '</div></div>';
  });
  if (g.multi) {
    h += '<div class="exam-dfield wide"><div class="exam-dk">各次成绩</div><div class="exam-dv score-attempt-list">';
    g.attempts.forEach(function (a, ai) {
      h += '<button type="button" class="score-attempt-row dt-field" data-v="' + esc(scoreAttemptLabel(a)) + '"><i>第' + (ai + 1) + '次</i><span>' + esc(scoreAttemptLabel(a)) + '</span></button>';
    });
    h += '</div></div>';
  }
  h += '</div><div class="dt-hint">长按任意一项复制 · 点课程名查看课表课程详情</div>';
  openDetailSheet('成绩详情', h);
  try { bindDetailFields(); } catch (e) {}
}
function openScoreCourseDetail() {
  var g = S.scoreDetailGroup;
  if (!g) return;
  var sem = termToSemester(g.semester) || selectedSemester();
  var course = { name: g.name, code: g.code, credit: g.credit, hours: g.final && g.final.hours, examType: g.examType, classroom: '', teacher: '' };
  /* 如果该学期课表有缓存，把上课时间/教室/教师一并带上，和课表里点出来的课程详情一致 */
  try {
    var cache = getCache(cacheKey('self', {semester: sem}) + '_all');
    var rows = (cache && cache.data && cache.data.courses) || [];
    var hit = rows.length ? matchCourseRows(course, rows) : [];
    if (hit.length) {
      course = Object.assign({}, hit[0], course, { name: course.name || hit[0].name, code: course.code || hit[0].code });
    }
  } catch (e) {}
  showCourseDetail(course, { semester: sem, week: '', type: 'self' });
}
function renderGpaPane(el, data) {
  const f = data.failedCourses || [];
  let h = '<div class="gpa-hero"><div class="label">GPA</div><div class="value">'+data.gpa.toFixed(2)+'</div><div class="sub">加权均分 '+(data.weightedAvg||'—')+'</div></div>';
  h += '<div class="stats-row">';
  h += '<div class="stat-box pink"><div class="label">已修学分</div><div class="value">'+data.passedCredits+'</div></div>';
  h += '<div class="stat-box green"><div class="label">总学分</div><div class="value">'+data.totalCredits+'</div></div>';
  h += '<div class="stat-box cream"><div class="label">挂科</div><div class="value" style="color:'+(data.failedCount?'var(--pink-deep)':'var(--green)')+'">'+data.failedCount+'</div></div>';
  h += '</div>';
  h += '<div class="card gpa-formula"><h3>计算公式</h3>' +
    '<p>绩点 = Σ（单科绩点 × 学分）÷ Σ（学分）</p>' +
    '<p>加权均分 = Σ（数值成绩 × 学分）÷ Σ（数值成绩对应的学分）</p>' +
    '<p>不及格的课程按 0 绩点计入总学分。等级成绩参与绩点计算。</p>' +
    '<details><summary>查看成绩换算规则</summary><p>90+ → 4.0，85–89 → 3.7，82–84 → 3.3，78–81 → 3.0，75–77 → 2.7，72–74 → 2.3，68–71 → 2.0，64–67 → 1.5，60–63 → 1.0。等级优秀／良好／中等／及格分别为 4.5／3.5／2.5／1.5。</p></details></div>';
  if (f.length) {
    h += '<div class="card card-pink" style="padding:10px;"><div class="card-header"><span class="mono">不及格</span></div>';
    f.forEach(c => { h += '<p style="color:var(--pink-deep); font-size:12px; padding:3px 0;">⚠ '+esc(c.name)+' ('+esc(c.grade)+')</p>'; });
    h += '</div>';
  }
  el.innerHTML = h;
}

/* V355：体系卡片 / 子项可点——点了弹出该项包含的课程。
   归属规则按课程的分类字段（学习完成情况的 leaf group / 课程性质 / 属性）：
   - 专业选修体系：「专业限选课」(必修 6 学分) + 「限选」蓝课（专业任选课 18 学分，培养方案里分在 基础类 / 实务技能类 / 拓展类）
   - 公共选修体系：「公共限选课」(必修 4 学分) + 「公选」黄课（公共任选课）
   - 通选课单独一张卡
   - 其余体系：子项名就是学习完成情况的 leaf group 名 */
var PROG_COURSES = null, PROG_VIEW = null;
function progCourseBucket(c) {
  if (!c) return null;
  var g = (c.group || '').trim(), nature = (c.nature || '').trim(), attr = (c.attr || '').trim();
  if (g === '实践教学环节' || g === '文化基础类' || g === '体育劳动与国防教育类' || g === '政治理论类') return { sys: '公共必修体系', sub: g };
  if (g === '专业核心课' || g === '专业基础课' || g === '警察技能课') return { sys: '专业必修体系', sub: g };
  if (g === '专业限选课' || nature === '专业限选课') return { sys: '专业选修体系', sub: '专业限选课' };
  if (g === '基础类' || g === '实务技能类' || g === '拓展类' || nature === '专业任选课' || (attr === '限选' && nature !== '公共任选课')) return { sys: '专业选修体系', sub: '限选' };
  if (g === '公共限选课' || nature === '公共限选课') return { sys: '公共选修体系', sub: '公共限选课' };
  if (g === '通选课' || nature === '公共选修课') return { sys: '通选课', sub: '通选课' };
  if (nature === '公共任选课' || attr === '公选') return { sys: '公共选修体系', sub: '公选' };
  return null;
}
function progBucketCourses(sys, sub) {
  var out = [];
  (PROG_COURSES || []).forEach(function (c) {
    var b = progCourseBucket(c);
    if (!b || b.sys !== sys) return;
    if (sub && b.sub !== sub) return;
    out.push(c);
  });
  return out;
}
function progSheetStats(list) {
  var cnt = {};
  list.forEach(function (c) { var st = c.status || '未修读'; cnt[st] = (cnt[st] || 0) + 1; });
  var parts = ['共 ' + list.length + ' 门'];
  ['已修', '修读中', '待出分', '不及格', '未修读'].forEach(function (k) { if (cnt[k]) parts.push(k + ' ' + cnt[k]); });
  return parts.join(' · ');
}
function progSheetListHtml(list) {
  if (!list.length) return '<p class="prog-sheet-empty">这一项下暂无课程记录。</p>';
  var h = '<div class="prog-sheet-list">';
  list.forEach(function (c) { h += progCourseRowHtml(c); });
  return h + '</div>';
}
function openProgGroup(trigger) {
  if (!trigger || !trigger.getAttribute) return;
  var kind = trigger.getAttribute('data-pkind') || 'sys';
  var sys = trigger.getAttribute('data-psys') || '';
  var sub = kind === 'sub' ? (trigger.getAttribute('data-psub') || '') : '';
  if (!sys) return;
  var h = '';
  if (sub) {
    var list = progBucketCourses(sys, sub);
    h += '<div class="prog-sheet-head"><b>' + esc(sub) + '<i> · ' + esc(sys) + '</i></b><span>' + esc(progSheetStats(list)) + '</span></div>';
    h += progSheetListHtml(list);
  } else {
    var g = null, groups = (PROG_VIEW && PROG_VIEW.groups) || [], i;
    for (i = 0; i < groups.length; i++) if (groups[i].name === sys) { g = groups[i]; break; }
    var all = progBucketCourses(sys, '');
    h += '<div class="prog-sheet-head"><b>' + esc(sys) + '</b><span>' + esc(progSheetStats(all)) + '</span></div>';
    if (g && g.items && g.items.length > 1) {
      var used = {};
      g.items.forEach(function (it) {
        var sec = progBucketCourses(sys, it.name);
        if (!sec.length) return;
        used[it.name] = 1;
        h += '<div class="prog-sheet-sub"><b>' + esc(it.name) + (it.tag ? '<em>' + esc(it.tag) + '</em>' : '') + '</b><span>' + esc(progFmt(it.done) + ' / ' + progFmt(it.required) + ' 学分 · ' + sec.length + ' 门') + '</span></div>';
        h += progSheetListHtml(sec);
      });
      var rest = all.filter(function (c) { var b = progCourseBucket(c); return b && !used[b.sub]; });
      if (rest.length) h += '<div class="prog-sheet-sub"><b>其他</b><span>' + rest.length + ' 门</span></div>' + progSheetListHtml(rest);
    } else {
      h += progSheetListHtml(all);
    }
  }
  openDetailSheet(sub ? (sub + ' · ' + sys) : sys, h + '<div class="dt-hint">这里只列必修课和已选过的选修；没选过的公选 / 专业任选不显示。</div>');
}

function progCourseRowHtml(c) {
  var st = c.status || '未修读';
  var stCls = st === '已修' ? 'st-done' : (st === '修读中' ? 'st-ing' : (st === '不及格' ? 'st-fail' : (st === '待出分' ? 'st-pending' : 'st-none')));
  var meta = ['编号 ' + c.code];
  if (c.credit) meta.push(c.credit + ' 学分');
  if (c.totalHours) meta.push(c.totalHours + ' 学时');
  if (c.nature) meta.push(c.nature);
  if (c.attr) meta.push(c.attr);
  if (c.exam) meta.push(c.exam);
  if (c.terms) meta.push('开设学期 ' + c.terms);
  var stText = st + (c.score && !c.retake && st !== '待出分' ? ' ' + c.score : '');
  var h = '<div class="prog-course" data-st="' + esc(st) + '">';
  h += '<div class="pc-head"><b class="pc-name">' + esc(c.name || c.code) + '</b><span class="pc-st ' + stCls + '">' + esc(stText) + '</span></div>';
  h += '<div class="pc-meta">' + meta.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('<i>·</i>') + '</div>';
  if (c.retake) h += '<div class="pc-extra pc-retake">重修 · 上次成绩 ' + esc(c.retake) + '</div>';
  if (c.dept) h += '<div class="pc-extra">开课单位：' + esc(c.dept) + (c.inLearn && typeof progIsElective === 'function' && progIsElective(c) ? ' · 已选课记录' : '') + '</div>';
  h += '</div>';
  return h;
}

function progFilter(btn, mode) {
  var block = btn.closest ? btn.closest('.prog-block') : null;
  if (!block) return;
  var chips = block.querySelectorAll('.prog-chip');
  for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('on', chips[i] === btn);
  var groups = block.querySelectorAll('.prog-group'), total = 0;
  for (var g = 0; g < groups.length; g++) {
    var items = groups[g].querySelectorAll('.prog-course'), vis = 0;
    for (var j = 0; j < items.length; j++) {
      var st = items[j].getAttribute('data-st');
      var show = mode === 'all' || st === mode;
      items[j].style.display = show ? '' : 'none';
      if (show) vis++;
    }
    groups[g].style.display = vis ? '' : 'none';
    if (mode !== 'all' && vis) groups[g].setAttribute('open', 'open');
    total += vis;
  }
  var cntEl = block.querySelector('.prog-visible-count');
  if (cntEl) cntEl.textContent = '显示 ' + total + ' 门';
}

function progNum(v) {
  var n = parseFloat(v);
  return isNaN(n) ? 0 : n;
}
function progFmt(v) {
  var n = progNum(v);
  return Math.abs(n - Math.round(n)) < 0.001 ? String(Math.round(n)) : n.toFixed(1);
}
/* 把 xxwcqk 的 19 行体系汇总整理成「总览 + 体系 + 子项」：
   官方行里「XX体系_子类」是明细；专业选修/公共选修的顶层行本身就带 限选(蓝课)/公选(黄课) 口径，
   直接用顶层行，其余带子类的体系用子类行做明细。 */
function buildProgressView(rows) {
  var total = null, tops = [], topMap = {}, childMap = {};
  rows.forEach(function (r) {
    if (!r || !r.system) return;
    if (r.system === '总计') { total = r; return; }
    var sys = r.system, child = '';
    var us = sys.indexOf('_');
    if (us > 0) { child = sys.slice(us + 1); sys = sys.slice(0, us); }
    var rec = { attr: r.attr || '', required: r.required, done: r.done, studying: r.studying, remaining: r.remaining };
    if (child) {
      if (!childMap[sys]) childMap[sys] = [];
      rec.name = child;
      childMap[sys].push(rec);
    } else {
      if (!topMap[sys]) { topMap[sys] = []; tops.push(sys); }
      topMap[sys].push(rec);
    }
  });
  function item(name, attr, req, done, cls, tag) {
    var full = progNum(req) > 0 && progNum(done) >= progNum(req);
    return { name: name, attr: attr || '', required: progNum(req), done: progNum(done), cls: cls || '', tag: tag || '', full: full };
  }
  var groups = [];
  tops.forEach(function (sys) {
    var list = topMap[sys], items = [];
    if (sys === '专业选修体系') {
      list.forEach(function (r) {
        if (r.attr === '限选') items.push(item('限选', '', r.required, r.done, 'blue', '蓝课'));
        else items.push(item('专业限选课', r.attr, r.required, r.done));
      });
    } else if (sys === '公共选修体系') {
      list.forEach(function (r) {
        if (r.attr === '公选') items.push(item('公选', '', r.required, r.done, 'amber', '黄课'));
        else items.push(item('公共限选课', r.attr, r.required, r.done));
      });
    } else if (childMap[sys] && childMap[sys].length) {
      childMap[sys].forEach(function (r) {
        items.push(item(r.name, r.attr, r.required, r.done));
      });
    } else {
      list.forEach(function (r) {
        items.push(item(sys, r.attr && r.attr !== '必修' ? r.attr : '', r.required, r.done));
      });
    }
    var req = 0, done = 0, studying = 0;
    if (list.length === 1 && childMap[sys] && childMap[sys].length && sys !== '专业选修体系' && sys !== '公共选修体系') {
      // 顶层是体系合计，用它做组口径（与子项合计一致）
      req = progNum(list[0].required); done = progNum(list[0].done); studying = progNum(list[0].studying);
    } else {
      items.forEach(function (it) { req += it.required; done += it.done; });
      list.forEach(function (r) { studying += progNum(r.studying); });
    }
    groups.push({ name: sys, required: req, done: done, studying: studying, items: items });
  });
  var tReq = total ? progNum(total.required) : 0, tDone = total ? progNum(total.done) : 0;
  var tStu = total ? progNum(total.studying) : 0, tRem = total ? progNum(total.remaining) : 0;
  if (!total && groups.length) {
    groups.forEach(function (g) { tReq += g.required; tDone += g.done; tStu += g.studying; });
    tRem = Math.max(0, tReq - tDone - tStu);
  }
  var pct = tReq > 0 ? Math.min(100, Math.round(tDone / tReq * 100)) : 0;
  var over = tDone > tReq;
  return { total: { required: tReq, done: tDone, studying: tStu, remaining: tRem, pct: pct, over: over }, groups: groups };
}

/* 课程清单按分组归堆：分组顺序跟「学习完成情况」一致（带 groupSeq 的排前按序号），
   只在培养方案里出现过的已修选修（没有 groupSeq）排在后面。 */
function buildProgressCourseGroups(courses) {
  var cnt = { '已修': 0, '修读中': 0, '待出分': 0, '不及格': 0, '未修读': 0 }, groups = [], gmap = {};
  (courses || []).forEach(function (c) {
    var st = c.status || '未修读';
    if (cnt[st] == null) cnt[st] = 0;
    cnt[st]++;
    var gname = c.group || '未分组';
    if (!gmap[gname]) { gmap[gname] = { name: gname, items: [], done: 0, seq: 999 }; groups.push(gmap[gname]); }
    if (typeof c.groupSeq === 'number' && c.groupSeq < gmap[gname].seq) gmap[gname].seq = c.groupSeq;
    gmap[gname].items.push(c);
    if (st === '已修' || st === '修读中' || st === '待出分' || st === '不及格') gmap[gname].done++;
  });
  groups.sort(function (a, b) { return a.seq - b.seq; });
  return { cnt: cnt, groups: groups };
}
function renderProgressPane(el, data) {
  if (!data.rows || !data.rows.length) {
    PROG_COURSES = null; PROG_VIEW = null;
    var errMsg = data.error || '无进度数据';
    if (data.raw) errMsg += diagFold('排查信息（原始返回）', data.raw);
    el.innerHTML = emptyStateHtml(errMsg, '没有取到进度数据，登录后刷新一次试试。', 'list');
    return;
  }
  var rows = data.rows, allCourses = data.courses || [];
  /* 只留必修 + 已选过的选修；没选过的公选/专业任选整门隐藏（旧缓存也按这里过滤） */
  var courses = typeof filterProgressCourses === 'function' ? filterProgressCourses(allCourses) : allCourses;
  var hiddenCount = allCourses.length - courses.length;
  var view = buildProgressView(rows), tot = view.total;
  /* 状态按本学期选课校正过时，总览的「在修 / 待出分 / 还需」跟着重算：
     已修沿用教务（等于已修课程的学分合计，实测一致），
     在修 = 修读中课程学分合计，待出分单列，还需 = 要求 - 已修 - 在修 - 待出分 */
  var fixTot = null;
  if (data.statusFixed && courses.length) {
    var fst = 0, fpd = 0;
    courses.forEach(function (c) {
      var cr = progNum(c.credit);
      if (c.status === '修读中') fst += cr;
      else if (c.status === '待出分') fpd += cr;
    });
    fixTot = { studying: fst, pending: fpd };
    tot.studying = fst;
    tot.remaining = Math.max(0, progNum(tot.required) - progNum(tot.done) - fst - fpd);
  }
  PROG_COURSES = courses; PROG_VIEW = view;
  var h = '<div class="prog-wrap">';
  /* 液态玻璃总览 */
  h += '<div class="prog-hero">';
  h += '<div class="prog-hero-top"><span class="prog-cap">已修学分</span><span class="prog-cap dim">总要求 ' + esc(progFmt(tot.required)) + ' 学分</span></div>';
  var doneStr = progNum(tot.done).toFixed(1), doneDot = doneStr.indexOf('.');
  h += '<div class="prog-big">' + esc(doneStr.slice(0, doneDot)) + '<b>' + esc(doneStr.slice(doneDot)) + '</b></div>';
  h += '<div class="prog-bar"><i style="width:' + tot.pct + '%"></i></div>';
  h += '<div class="prog-metas">' +
    '<span><em>在修</em><b>' + esc(progFmt(tot.studying)) + '</b></span>' +
    (fixTot && fixTot.pending > 0 ? '<span><em>待出分</em><b>' + esc(progFmt(fixTot.pending)) + '</b></span>' : '') +
    '<span><em>还需</em><b>' + esc(progFmt(tot.remaining)) + '</b></span>' +
    '<span><em>完成</em><b>' + tot.pct + '%</b></span></div>';
  if (fixTot) h += '<div class="prog-fixnote">修读情况已按修读学期 + 本学期课表校正：重修算修读中，过了学期还没出分的算待出分。</div>';
  h += '</div>';
  /* 体系卡片（玻璃列表） */
  h += '<div class="prog-list">';
  view.groups.forEach(function (g) {
    var p = g.required > 0 ? Math.min(100, Math.round(g.done / g.required * 100)) : 0;
    var over = g.done > g.required;
    h += '<div class="prog-item">';
    h += '<div class="prog-gh" role="button" tabindex="0" data-pkind="sys" data-psys="' + esc(g.name) + '" onclick="openProgGroup(this)"><span class="prog-gn">' + esc(g.name) + '</span><span class="prog-gv">' + esc(progFmt(g.done)) + '<i>/' + esc(progFmt(g.required)) + '</i>' + (over ? '<s>+' + esc(progFmt(g.done - g.required)) + '</s>' : '') + '</span></div>';
    h += '<div class="prog-gbar"><i style="width:' + p + '%"></i></div>';
    g.items.forEach(function (it) {
      h += '<div class="prog-sub' + (it.full ? ' full' : '') + (it.cls ? ' is-' + it.cls : '') + '" role="button" tabindex="0" data-pkind="sub" data-psys="' + esc(g.name) + '" data-psub="' + esc(it.name) + '" onclick="openProgGroup(this)">' +
        '<span class="prog-sn">' + esc(it.name) + '</span>' +
        (it.tag ? '<span class="prog-tag ' + it.cls + '">' + esc(it.tag) + '</span>' : '') +
        (it.attr && it.attr !== it.name ? '<span class="prog-t">' + esc(it.attr) + '</span>' : '') +
        '<span class="prog-sv">' + esc(progFmt(it.done)) + '<i>/' + esc(progFmt(it.required)) + '</i></span></div>';
    });
    h += '</div>';
  });
  h += '</div>';
  /* 课程清单（分类以学习完成情况为准） */
  if (!courses.length) {
    h += '<div class="prog-block"><div class="prog-block-head"><b>课程清单</b></div><p class="prog-empty">' +
      esc(data.srcDebug ? '课程合并结果为空（' + data.srcDebug + '）' : '暂无课程明细，刷新后再试一次。') + '</p></div></div>';
    el.innerHTML = h;
    return;
  }
  var grouped = buildProgressCourseGroups(courses), cnt = grouped.cnt, groups = grouped.groups;
  h += '<div class="prog-block prog-courses"><div class="prog-block-head"><b>课程清单</b><span>' + courses.length + ' 门 · 已修 ' + cnt['已修'] + ' · 修读中 ' + cnt['修读中'] + (cnt['待出分'] ? ' · 待出分 ' + cnt['待出分'] : '') + ' · 未修读 ' + cnt['未修读'] + '</span></div>';
  if (hiddenCount > 0) h += '<div class="prog-hidden-note">已隐藏 ' + hiddenCount + ' 门未选的选修课（公选 / 专业任选），只显示必修和已选过的课</div>';
  h += '<div class="prog-filters">';
  h += '<button type="button" class="prog-chip on" onclick="progFilter(this,\'all\')">全部 ' + courses.length + '</button>';
  h += '<button type="button" class="prog-chip" onclick="progFilter(this,\'已修\')">已修 ' + cnt['已修'] + '</button>';
  h += '<button type="button" class="prog-chip" onclick="progFilter(this,\'修读中\')">修读中 ' + cnt['修读中'] + '</button>';
  if (cnt['待出分']) h += '<button type="button" class="prog-chip" onclick="progFilter(this,\'待出分\')">待出分 ' + cnt['待出分'] + '</button>';
  h += '<button type="button" class="prog-chip" onclick="progFilter(this,\'未修读\')">未修读 ' + cnt['未修读'] + '</button>';
  h += '<button type="button" class="prog-chip" onclick="progFilter(this,\'不及格\')">不及格 ' + cnt['不及格'] + '</button>';
  h += '<span class="prog-visible-count">显示 ' + courses.length + ' 门</span></div>';
  groups.forEach(function (g) {
    h += '<details class="prog-group"' + (g.done ? ' open' : '') + '><summary><b>' + esc(g.name) + '</b><span>' + g.items.length + ' 门' + (g.done ? ' · 有记录 ' + g.done : '') + '</span></summary><div class="prog-group-body">';
    g.items.forEach(function (c) { h += progCourseRowHtml(c); });
    h += '</div></details>';
  });
  h += '</div></div>';
  el.innerHTML = h;
}

/* 考试表两种结构：期末表（考场/授课教师/考试时间）与随堂考表（考试教室/监考教师/周次+星期+节次）。
   抽成模块级函数，卡片和详情弹层共用同一套取值规则。 */
function examPick(row, keys) {
  for (let i = 0; i < keys.length; i++) {
    const v = row[keys[i]];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return '';
}
const EXAM_CN = ['', '一', '二', '三', '四', '五', '六', '日'];
function examWhen(row) {
  const direct = examPick(row, ['考试时间', '考试日期']);
  if (direct) return direct;
  const wk = examPick(row, ['考试周次']), wd = examPick(row, ['考试星期']), jc = examPick(row, ['考试节次']);
  const parts = [];
  if (wk) parts.push(/^第/.test(wk) ? wk : '第' + wk + '周');
  if (wd) parts.push(/^星期/.test(wd) ? wd : '星期' + (EXAM_CN[parseInt(wd, 10)] || wd));
  if (jc) parts.push(/^第/.test(jc) ? jc + '节' : '第' + jc + '节');
  return parts.join(' ');
}
/* 考试表与课表用的是同一套课程编号（实测 5 门课 1111033/1111120/3101230/1111180/3101270 完全一致）。
   课表里能对上这个编号就用编号精确匹配，对不上（缓存里这门课编号为空、或还没拉过课表）就退回按课程名匹配。 */
function examCourseCode(code, semester) {
  if (!code) return '';
  const has = data => !!(data && Array.isArray(data.courses) && data.courses.some(c => String(c.code || '').trim() === code));
  try {
    const all = getCache(cacheKey('self', {semester}) + '_all');
    if (all && has(all.data)) return code;
    const scope = activeAccountScope();
    for (const key of personalCacheKeys(semester)) {
      const entry = cacheEntry(key, scope);
      if (!entry || entry.semester !== semester) continue;
      const cached = readStoredCache(entry.key);
      if (cached && has(cached.data)) return code;
    }
  } catch (err) {}
  return '';
}
/* 考试详情里的课程名：进「查看课程」页，而不是跳到课表查询 */
function openExamCourse() {
  const e = S.examDetailRow;
  if (!e) return;
  const name = examPick(e, ['课程名称', '课程']);
  if (!name) return;
  const semester = S.examDetailSemester || (S.lastParams && S.lastParams.semester) || selectedSemester();
  const code = examCourseCode(examPick(e, ['课程编号']), semester);
  /* 监考教师不是任课教师，不传 */
  openCoursePage({ name: name, code: code, teacher: examPick(e, ['授课教师']) }, { semester: semester, type: 'self' });
}

/* 点考试卡片 → 与课程详情同款的底部玻璃面板，把卡片上省略的列补齐 */
function openExamDetail(idx) {
  const rows = (S.examRows || []);
  openExamDetailRow(rows[idx]);
}
/* 考试详情弹层：考试安排页的卡片和课表里的考试格共用同一份渲染 */
function openExamDetailRow(e) {
  if (!e) return;
  S.examDetailRow = e;
  S.examDetailSemester = (S.lastParams && S.lastParams.semester) || selectedSemester();
  const pick = examPick;
  const when = examWhen(e);
  const name = pick(e, ['课程名称', '课程']);
  const teacher = pick(e, ['授课教师', '监考教师', '教师']);
  const isInvigilator = !pick(e, ['授课教师']) && !!pick(e, ['监考教师']);
  const room = pick(e, ['考场', '考试教室', '考试地点', '地点', '教室']);
  /* 时间已经写在标题上方，字段里不再重复；校区两列与卡片同口径：本部不写 */
  const campus = pick(e, ['考试校区', '校区']);
  const campusShown = campus && !/中央司法警官学院本部$/.test(campus);
  /* [label, value, jumpType]：jumpType 非空时点击格子直接跳到对应课表查询 */
  const fields = [
    ['考场', room, 'classroom'],
    [isInvigilator ? '监考教师' : '授课教师', teacher, 'teacher'],
    ['考试场次', pick(e, ['考试场次']), ''],
    ['考试类型', pick(e, ['考试类型']), ''],
    ['课程编号', pick(e, ['课程编号']), ''],
    ['座位号', pick(e, ['座位号']), ''],
    ['准考证号', pick(e, ['准考证号']), ''],
    ['校区', campusShown ? campus : '', ''],
    ['备注', pick(e, ['备注', '说明']), ''],
    ['批次', pick(e, ['批次']), '']
  ];
  let h = '<div class="exam-dhead">';
  if (when) h += '<div class="exam-dwhen">' + esc(when) + '</div>';
  if (name) h += '<button type="button" class="exam-dname-btn dt-name" data-v="' + esc(name) + '" onclick="openExamCourse()"><span>' + esc(name) + '</span><i>查看课程</i></button>';
  h += '</div><div class="dt-grid">';
  let shown = 0;
  fields.forEach(f => {
    const v = f[1];
    if (!v) return;
    shown++;
    const wide = v.length > 12 ? ' wide' : '';
    const jump = f[2] || '';
    h += '<div class="exam-dfield dt-field' + wide + (jump ? ' jump' : '') + '" data-v="' + esc(v) + '"' + (jump ? ' data-jump="' + jump + '"' : '') + '>'
      + '<div class="exam-dk">' + esc(f[0]) + (jump ? '<i>查课表</i>' : '') + '</div><div class="exam-dv">' + esc(v) + '</div></div>';
  });
  if (!shown) h += '<div class="exam-dfield wide dt-field" data-v=""><div class="exam-dk">数据</div><div class="exam-dv">教务未返回这门考试的字段</div></div>';
  h += '</div><div class="dt-hint">长按任意一项复制 · 点教师 / 考场查课表 · 点课程名看课程</div>';
  openDetailSheet('考试详情', h);
  try { bindDetailFields(); } catch (e) {}
}

function renderExamPane(el, data) {
  if (!data.exams || !data.exams.length) {
    el.innerHTML = emptyStateHtml(data.error || '无考试安排', '这个学期没有考试安排，或教务系统还没发布。', 'cal');
    return;
  }
  /* 教务那张表有 13 列，手机上横滑半天看不到考试时间，考场直接跑到屏幕外。
     改成卡片：时间、课程、考场、老师一眼看完；空列不出现。 */
  /* 两张表字段名不一样：期末表用「考场/授课教师/考试时间」，
     随堂考表用「考试教室/监考教师/考试周次+星期+节次」。两套都要认，否则随堂考会出现没教室、没时间的空卡片。 */
  const pick = examPick;
  const whenOf = examWhen;
  const rows = data.exams.slice().sort((a, b) => whenOf(a).localeCompare(whenOf(b)));
  S.examRows = rows;
  let h = '<div class="exam-list">';
  rows.forEach((e, idx) => {
    const when = whenOf(e);
    const name = pick(e, ['课程名称', '课程']);
    const room = pick(e, ['考场', '考试教室', '考试地点', '地点', '教室']);
    const teacher = pick(e, ['授课教师', '监考教师', '教师']);
    const isInvigilator = !pick(e, ['授课教师']) && !!pick(e, ['监考教师']);
    const seat = pick(e, ['座位号']);
    const ticket = pick(e, ['准考证号']);
    const sub = [pick(e, ['考试场次']), pick(e, ['考试类型']), pick(e, ['课程编号']), pick(e, ['批次'])].filter(Boolean).join(' · ');
    /* 校区两列：全校都在本部的学期里它俩是废话，占地方；不是本部才写出来 */
    const campus = pick(e, ['考试校区', '校区']);
    const campusShown = campus && !/中央司法警官学院本部$/.test(campus);
    const note = pick(e, ['备注', '说明']);
    h += '<div class="exam-card" role="button" tabindex="0" data-i="' + idx + '" onclick="openExamDetail(' + idx + ')">';
    if (when) h += '<div class="exam-when">' + esc(when) + '</div>';
    if (name) h += '<div class="exam-name">' + esc(name) + '</div>';
    const meta = [];
    if (room) meta.push('考场 ' + esc(room));
    if (teacher) meta.push((isInvigilator ? '监考 ' : '') + esc(teacher));
    if (seat) meta.push('座位 ' + esc(seat));
    if (ticket) meta.push('准考证 ' + esc(ticket));
    if (campusShown) meta.push('校区 ' + esc(campus));
    if (meta.length) h += '<div class="exam-meta">' + meta.map(x => '<span>' + x + '</span>').join('') + '</div>';
    if (sub) h += '<div class="exam-sub">' + esc(sub) + '</div>';
    if (note) h += '<div class="exam-note">备注 ' + esc(note) + '</div>';
    h += '</div>';
  });
  el.innerHTML = h + '</div>';
}

function renderProfilePane(el, data) {
  var keys = Object.keys(data);
  if (!keys.length) { el.innerHTML = emptyStateHtml('无学籍信息', '没有取到学籍信息，登录后刷新一次试试。', 'doc'); return; }
  var highlightKeys = ['姓名', '学号', '班级'];
  var h = '<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">';
  keys.forEach(function(k) {
    var isHighlight = false;
    for (var hi = 0; hi < highlightKeys.length; hi++) {
      if (k.indexOf(highlightKeys[hi]) >= 0 || highlightKeys[hi].indexOf(k) >= 0) {
        isHighlight = true; break;
      }
    }
    if (isHighlight) {
      h += '<div style="background:var(--green); border:2px solid var(--green); border-radius:6px; padding:12px;">';
      h += '<div style="font-size:11px; color:var(--pink); font-family:monospace;">' + esc(k) + '</div>';
      h += '<div style="font-size:15px; color:var(--cream); margin-top:4px;">' + esc(data[k] || '—') + '</div>';
      h += '</div>';
    } else {
      h += '<div style="background:var(--cream-2); border:2px solid var(--green); border-radius:6px; padding:12px;">';
      h += '<div style="font-size:11px; color:var(--green); font-family:monospace;">' + esc(k) + '</div>';
      h += '<div style="font-size:15px; color:var(--ink); margin-top:4px;">' + esc(data[k] || '—') + '</div>';
      h += '</div>';
    }
  });
  el.innerHTML = h + '</div>';
}

function renderElectivesPane(el, data) {
  if (!data.electives || !data.electives.length) {
    var errMsg = data.error || '无选课结果';
    if (data.raw) errMsg += diagFold('排查信息（原始返回）', data.raw);
    el.innerHTML = emptyStateHtml(errMsg, '这个学期没有选课结果。', 'list');
    return;
  }
  /* 选课结果：与成绩查询、考试安排同一套玻璃卡片。
     课名仍是进入课程页的入口（保留原来的课程页跳转），其余字段收进标签和元信息行。 */
  var rows = data.electives;
  var pick = function (row, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = row[keys[i]];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return '';
  };
  var used = {};
  var markUsed = function (row, keys) { keys.forEach(function (k) { if (row[k] !== undefined) used[k] = 1; }); };
  var K_NAME = ['课程名称', '课程名'], K_TEACHER = ['上课教师', '授课教师', '教师'], K_CREDIT = ['学分'], K_HOURS = ['总学时', '学时'], K_EXAM = ['考核方式'], K_CODE = ['课程编号', '课程代码'], K_ATTR = ['课程属性'], K_NATURE = ['课程性质'], K_SEQ = ['序号'];
  var totalCredit = 0;
  rows.forEach(function (row) {
    totalCredit += parseFloat(pick(row, K_CREDIT)) || 0;
    [K_NAME, K_TEACHER, K_CREDIT, K_HOURS, K_EXAM, K_CODE, K_ATTR, K_NATURE, K_SEQ].forEach(function (keys) { markUsed(row, keys); });
  });
  var fmtCredit = function (n) { return Math.abs(n - Math.round(n)) < 0.001 ? String(Math.round(n)) : n.toFixed(1); };
  var h = '<div class="el-list">';
  h += '<div class="el-summary"><b>' + rows.length + '</b> 门已选 <i>·</i> 共 <b>' + fmtCredit(totalCredit) + '</b> 学分</div>';
  rows.forEach(function (row, index) {
    var name = pick(row, K_NAME) || '未命名课程';
    var teacher = pick(row, K_TEACHER).replace(/\s*[,，、]\s*/g, '、');
    var credit = pick(row, K_CREDIT);
    var hours = pick(row, K_HOURS);
    var exam = pick(row, K_EXAM);
    var code = pick(row, K_CODE);
    var attr = pick(row, K_ATTR);
    var nature = pick(row, K_NATURE);
    var extra = [];
    Object.keys(row).forEach(function (k) {
      if (used[k]) return;
      var v = row[k];
      if (v !== undefined && v !== null && String(v).trim() !== '') extra.push(k + ' ' + String(v).trim());
    });
    var tags = '';
    if (attr) tags += '<span class="el-tag attr">' + esc(attr) + '</span>';
    if (nature) tags += '<span class="el-tag' + (courseNatureTagClass(nature) ? ' ' + courseNatureTagClass(nature) : '') + '">' + esc(nature) + '</span>';
    if (exam) tags += '<span class="el-tag' + (/考试/.test(exam) ? ' exam' : '') + '">' + esc(exam) + '</span>';
    var meta = [];
    if (teacher) meta.push('教师 ' + teacher);
    if (credit) meta.push(credit + ' 学分');
    if (hours) meta.push(hours + ' 学时');
    var sub = [];
    if (code) sub.push('课程编号 ' + code);
    if (extra.length) sub.push(extra.join(' · '));
    h += '<div class="el-card" role="button" tabindex="0" onclick="openElectiveDetail(' + index + ')">'
      + '<button type="button" class="el-name" onclick="event.stopPropagation();openElectiveCourse(' + index + ')"><span>' + esc(name) + '</span><i>课程页</i></button>';
    if (tags) h += '<div class="el-tags">' + tags + '</div>';
    if (meta.length) h += '<div class="el-meta">' + meta.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div>';
    if (sub.length) h += '<div class="el-sub">' + esc(sub.join(' · ')) + '</div>';
    h += '</div>';
  });
  S.electiveRows = rows;
  el.innerHTML = h + '</div>';
}
/* 点选课结果卡片：弹出和课表里点课程格子同款的课程详情面板 */
function openElectiveDetail(index) {
  var row = (S.electiveRows || [])[index];
  if (!row) return;
  var course = electiveCourse(row);
  course.courseNature = row['课程性质'] || '';
  course.attr = row['课程属性'] || '';
  course.classroom = '';
  course.week = '';
  showCourseDetail(course, {semester: (S.lastParams && S.lastParams.semester) || selectedSemester(), week: '', type: 'electives'});
}
function emptyStripHtml(data, activeIdx) {
  var h = '<div class="eb-strip" id="ebStrip"><span class="eb-ind" id="ebInd"></span>';
  data.buildings.forEach(function (b, i) {
    h += '<button type="button" class="eb-bbtn' + (i === activeIdx ? ' on' : '') + '" onclick="emptyPickBuilding(' + i + ')">' + esc(b.label) + '</button>';
  });
  return h + '</div>';
}
function emptyStripSig(data) {
  return (data.buildings || []).map(function (b) { return b.building; }).join('|');
}
function renderEmptyPane(el, data) {
  S.emptySemester = data.semester || selectedSemester();
  var range = emptyWeekRange(S.emptySemester);
  if (range.first > range.last) {
    el.innerHTML = emptyStateHtml('该学期已结束', '可切回当前学期查看空闲教室。', 'room');
    return;
  }
  if (!data.buildings || !data.buildings.length) {
    el.innerHTML = emptyStateHtml('无空教室数据', '请先登录并查询一次「全校教室」，让 App 拿到教室名单后再看空教室。', 'room');
    return;
  }
  if (S.emptyBuilding === undefined || !data.buildings.find(function (b) { return b.building === S.emptyBuilding; })) {
    S.emptyBuilding = data.buildings[0].building;
  }
  var week = emptyWeekOf(data);
  if (week < range.first) {
    el.innerHTML = emptyStateHtml('该周已过去', '可通过顶部周次选择本周或之后的空闲教室。', 'room');
    return;
  }
  S.emptyWeek = week;
  var bi = emptyBuildingIndex(data, S.emptyBuilding);
  var bd = data.buildings[bi >= 0 ? bi : 0];
  S._ebStripSig = emptyStripSig(data);
  var h = '<div class="empty-pane-inner">'
    + '<div class="eb-head" id="ebHead">第' + week + '周 · 周一至周五 · 点击格子查看具体空教室</div>'
    + emptyStripHtml(data, bi)
    + '<div class="eb-title" id="ebTitle">' + esc(bd.label) + '</div>'
    + '<div class="eb-sub" id="ebSub">共 ' + bd.rooms.length + ' 间 · 点击格子查看</div>'
    + '<div class="eb-stage" id="ebStage"><div class="eb-cur" id="ebCur">' + emptyGridHtml(bd, week) + '</div>'
    + '<div class="eb-ghost" id="ebGhost"></div></div>'
    + '</div>';
  el.innerHTML = h;
  emptyPlaceInd(true);
  updateEmptyScrollMode();
}

function renderResultImpl(type, data, {preserveFloats = false} = {}) {
  const el = document.getElementById('resultContent');
  S.lastType = type;
  try { localStorage.setItem('jwxt_queryType', type); } catch (e) {} S.lastData = data;
  document.body.classList.add('in-result');
  document.body.classList.remove('no-login');
  S.noLoginEmpty = false;
  const isSchedule = ['self','teacher','classroom','class','course'].indexOf(type) >= 0;
  document.body.classList.toggle('schedule-result', isSchedule);
  document.body.classList.toggle('empty-result', type === 'empty');
  document.body.classList.toggle('sched-list', isSchedule && S.scheduleForm === 'list');
  document.getElementById('backCurrentWeek').hidden = !isSchedule;
  ['tbToggleForm','tbRefreshResult'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = isSchedule ? '' : 'none'; });
  if (!preserveFloats) collapseFloats();

  // 统一更新顶栏标题
  var TYPE_NAMES = {self:'我的课表', teacher:'教师课表', classroom:'教室课表', class:'班级课表', course:'课程课表', courselist:'课程列表',
    score:'成绩查询', gpa:'绩点计算', progress:'学习进度', exam:'考试安排', profile:'学籍卡片',
    elective:'选课轮次', electives:'选课结果', calendar:'教学周历', empty:'空闲教室'};
  var tbT = document.getElementById('tbResultTitle');
  /* 顶栏标题只认查询类型：列表视图左右滑动会换天，写死“今天的课程”会名不副实 */
  if (tbT) tbT.textContent = TYPE_NAMES[type] || '查询结果';

  /* 左上角两行只在“这个查询真的有这个参数”时才出现：
     - 周次：所有课表类 + 空教室
     - 学期：课表类 + 带 semester 参数的查询（成绩/考试/选课结果） */
  var hasWeek = isSchedule || type === 'empty';
  if (type === 'empty') {
    var ew = emptyWeekOf(data);
    setTopbarWeek(ew);
  }
  var hasSem = isSchedule || ['score', 'exam', 'electives', 'elective'].indexOf(type) >= 0;
  var weekRow = document.getElementById('tbWeekRow');
  var semRow = document.getElementById('tbSemRow');
  var block = weekRow && weekRow.parentElement;
  /* 周次行隐藏时保留占位（visibility 而不是 display）：
     用 display:none 的话，没有周次的页面（成绩/考试/选课）学期行会顶到左栏最上面，
     位置和课表页对不上，还会和顶栏背景里的唐韵小人叠在一起。 */
  if (weekRow) weekRow.style.visibility = hasWeek ? '' : 'hidden';
  if (semRow) semRow.style.display = hasSem ? '' : 'none';
  if (block) block.style.display = (hasWeek || hasSem) ? '' : 'none';
  if (hasSem) updateSemesterText();

  if (type === 'score') renderScorePane(el, data);
  else if (type === 'gpa') renderGpaPane(el, data);
  else if (type === 'progress') renderProgressPane(el, data);
  else if (type === 'exam') renderExamPane(el, data);
  else if (type === 'profile') renderProfilePane(el, data);
  else if (type === 'electives') renderElectivesPane(el, data);
  else if (type === 'empty') renderEmptyPane(el, data);
  else if (type === 'courselist') renderCourseList(data);
  else renderScheduleResult(type, data);
  /* 走到这里还是一片空白，说明某个分支静默没画出内容：补一张最小空态 */
  if (el && !el.firstChild) {
    el.innerHTML = emptyStateHtml('暂无数据', '点右上角的刷新再试一次。', 'doc');
  }
  if (window.JwxtNav) JwxtNav.onRendered(type, data);
}

function renderCourseList(data) {
  const el = document.getElementById('resultContent');
  const list = (data && data.courses) || [];
  if (!list.length) { el.innerHTML = emptyStateHtml('没有查到课程', '换一个名称或学期再试一次。', 'list'); return; }
  const map = {};
  list.forEach(function (c) {
    const k = c.name || '';
    if (!k) return;
    if (!map[k]) map[k] = {name:k, teachers:[], rooms:[], weeks:[], times:[], classes:[]};
    const it = map[k];
    const add = function (arr, v) { if (v && arr.indexOf(v) < 0) arr.push(v); };
    add(it.teachers, c.teacher);
    add(it.rooms, c.classroom);
    add(it.weeks, c.week);
    add(it.classes, c.classes);
    add(it.times, (c.weekdayName || '') + (c.periodLabel || ''));
  });
  const arr = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); });
  let h = '<div class="cl-head">共 ' + arr.length + ' 门课程</div><div class="cl-list">';
  arr.forEach(function (it) {
    h += '<div class="cl-item"><div class="cl-name">' + esc(it.name) + '</div>';
    const meta = [];
    if (it.teachers.length) meta.push('教师　' + it.teachers.join('、'));
    if (it.classes.length) meta.push('班级　' + it.classes.slice(0, 3).join('、') + (it.classes.length > 3 ? ' 等' : ''));
    if (it.rooms.length) meta.push('地点　' + it.rooms.slice(0, 3).join('、'));
    if (it.times.length) meta.push('时间　' + it.times.slice(0, 5).join('、') + (it.times.length > 5 ? ' 等' : ''));
    if (it.weeks.length) meta.push('周次　' + it.weeks.slice(0, 2).join('、'));
    meta.forEach(function (m) { h += '<div class="cl-meta">' + esc(m) + '</div>'; });
    h += '</div>';
  });
  el.innerHTML = h + '</div>';
}

function setScheduleForm(v) {
  S.scheduleForm=v;
  document.body.classList.toggle('sched-list', v === 'list');
  /* 单列沿用当前周次与学期：切形态不再把页面拽回本周 */
  var button=document.getElementById('tbToggleForm');if(button){button.title=v==='list'?'切换周课表':'只看今天';button.setAttribute('aria-label',button.title);}
  renderResult(S.queryType,S.lastData);
}

// 切换网格/列表（图标按钮）
function toggleScheduleForm() {
  setScheduleForm(S.scheduleForm === 'grid' ? 'list' : 'grid');
}

// 查询/浏览浮窗点击展开收起
function fitFloatPanel(el) {
  /* 浮层高度由 layoutOpenFloats 统一分配；这里只保证内容区可滚动，
     底部按钮不会再被屏幕下沿裁掉 */
  if (!el || !el.classList.contains('open')) return;
  try {
    var card = el.querySelector('.card');
    if (card && card.style) { card.style.overflowY = 'auto'; card.style.webkitOverflowScrolling = 'touch'; }
    if (el.style) { el.style.overflowY = 'auto'; el.style.webkitOverflowScrolling = 'touch'; }
  } catch (e) {}
}
function toggleResultFloat(id) {
  toggleDockFloat(id);
}

// 水平滑动切周（带相邻周预览）
function initWeekSwipe() {
  const el = document.getElementById('resultContent');
  if (!el || el._swipeInited) return;
  el._swipeInited = true;
  const ghost = document.createElement('div'); ghost.id = 'weekGhost';
  ghost.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;display:none;pointer-events:none;overflow:hidden;z-index:2';
  el.parentElement.style.position = 'relative'; el.parentElement.appendChild(ghost);
  let sx = 0, sy = 0, dx = 0, axis = null, active = false, adjacent = null, moved = false;
  /* 单日列表横滑只动卡片层（.tl-cards），日期条留在原地不动 */
  function listBox() { return (el.querySelector ? el.querySelector('.tl-cards') : null) || el; }
  function listInd() { return el.querySelector ? el.querySelector('.tl-ind') : null; }
  function listHost() { return el.querySelector ? el.querySelector('.today-schedule-list') : null; }
  function listStrip() { return el.querySelector ? el.querySelector('.tl-strip') : null; }
  /* 相邻那一天的「星期 + 周次」：周一再往前一天是上一周的周日，周日再往后一天是下一周的周一，
     所以可以一直滑下去，不会卡在同一周里打转。周次范围按整学期 1–20 周夹住。 */
  var MIN_WEEK = 1, MAX_WEEK = 20;
  function adjacentDayWeek(dir) {
    var d = listDay() + dir, w = scheduleWeek();
    if (d > 7) { d = 1; w += 1; }
    if (d < 1) { d = 7; w -= 1; }
    if (w < MIN_WEEK || w > MAX_WEEK) return null;
    return { day: d, week: w };
  }
  function isCards(node) { return !!(node && node.classList && node.classList.contains('tl-cards')); }
  /* 选中块一格的距离 = 自身宽 + 日期块之间的 6px 间隙 */
  function indStep(ind) { try { return (ind.getBoundingClientRect().width || 44) + 6; } catch (e) { return 50; } }
  /* 相邻那一天的卡片：拖动期间就摆在当前卡片旁边，跟着手指一起滑进来，
     和周课表的幽灵层一个道理——不是「滑走再换一页」，而是两页一起动。 */
  function listGhost() {
    var host = listHost(); if (!host) return null;
    var g = host.querySelector('.tl-ghost');
    if (!g) {
      g = document.createElement('div'); g.className = 'tl-ghost';
      g.style.cssText = 'position:absolute;left:0;top:0;display:none;pointer-events:none;z-index:1';
      host.appendChild(g);
    }
    return g;
  }
  function reset() {
    el.style.transform = ''; ghost.style.display = 'none'; ghost.innerHTML = ''; active = false; axis = null; adjacent = null;
    var lb = el.querySelector ? el.querySelector('.tl-cards') : null;
    if (lb) { lb.style.transition = ''; lb.style.transform = ''; }
    var lg = el.querySelector ? el.querySelector('.tl-ghost') : null;
    if (lg) { lg.style.display = 'none'; lg.innerHTML = ''; }
    var st = el.querySelector ? el.querySelector('.tl-strip') : null;
    if (st && st.classList) st.classList.remove('tl-drag');
  }
  /* 幽灵层必须紧贴当前面板的边缘。原来用 el.clientWidth 当宽度：
     真机上 #resultContent 只要有内边距或滚动条占位，clientWidth 就比面板实际右缘小一截，
     两个面板之间就会露出一条空白带（表头那段尤其明显）。
     这里统一按面板自身的布局盒算，和 clientWidth 无关。 */
  function paneBox() {
    var p = el.firstElementChild;
    return (p && p.classList && p.classList.contains('demo-pane')) ? p : el;
  }
  function sameOrigin(p) { return p.offsetParent === ghost.offsetParent; }
  function paneW() { var p = paneBox(); return p.offsetWidth || el.clientWidth || window.innerWidth; }
  /* 幽灵层与当前面板重合时的位移（切换完成后的落点） */
  function homeX() { var p = paneBox(); return sameOrigin(p) ? (p.offsetLeft - ghost.offsetLeft) : 0; }
  /* 幽灵层紧贴当前面板右缘（side=1）或左缘（side=-1）时的位移 */
  function sideX(side) {
    var p = paneBox();
    if (!sameOrigin(p)) { var w = el.clientWidth || window.innerWidth; return side > 0 ? w : -w; }
    return side > 0 ? (p.offsetLeft + p.offsetWidth - ghost.offsetLeft)
                    : (p.offsetLeft - p.offsetWidth - ghost.offsetLeft);
  }
  function start(x, y) {
    if (!document.body.classList.contains('schedule-result')) return;
    /* 未登录的空壳课表也接手势：切周只是重画空表，不会发请求 */
    var _rcEl = document.getElementById('resultContent');
    if (_rcEl && _rcEl.children && _rcEl.children.length === 0) return;
    /* 横滑靠 #resultContent 的行内 transform；残留的 fx-in 动画（fill both）会盖掉它 */
    if (el.classList) el.classList.remove('fx-in');
    if (el.style && el.style.animation) el.style.animation = '';
    sx = x; sy = y; dx = 0; axis = null; active = true; moved = false;
  }
  function move(x, y, e) {
    if (!active) return;
    dx = x - sx; const dy = y - sy;
    if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
    if (!axis) axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    if (axis !== 'h') return;
    if (S.scheduleForm === 'list') { // 单列：卡片层 1:1 跟手，相邻天同步滑进来，日期条上的选中块同步走
      moved = true;
      var lb = listBox();
      if (isCards(lb)) {
        var dir0 = dx < 0 ? 1 : -1;
        var adj = adjacentDayWeek(dir0);
        var gw = lb.offsetWidth || el.clientWidth || window.innerWidth;
        var gap = gw + 24;
        if (!adj) { /* 已经到学期第一周周一 / 最后一周周日：拖不动，只跟手不回弹 */
          lb.style.transition = 'none';
          lb.style.transform = 'translateX(' + (dx * 0.25) + 'px)';
          if (e.cancelable) e.preventDefault();
          return;
        }
        if (!adjacent || adjacent.day !== adj.day || adjacent.week !== adj.week) {
          adjacent = { day: adj.day, week: adj.week };
          var g = listGhost();
          if (g) {
            var src = (adj.week === scheduleWeek()) ? null : scheduleCache(adj.week);
            var gdata = (src && src.data) || S._tlData || S.lastData || { courses: [] };
            g.innerHTML = renderTodayCards(gdata, adj.week, adj.day);
            g.style.display = 'block';
            g.style.top = lb.offsetTop + 'px';
            g.style.left = lb.offsetLeft + 'px';
            g.style.width = gw + 'px';
          }
        }
        var strip0 = listStrip();
        if (strip0 && strip0.classList) strip0.classList.add('tl-drag');
        lb.style.transition = 'none';
        lb.style.transform = 'translateX(' + dx + 'px)';
        var g2 = listGhost();
        if (g2) { g2.style.transition = 'none'; g2.style.transform = 'translateX(' + (dir0 * gap + dx) + 'px)'; }
        /* 顶部日期条不位移，但黑色选中块必须跟着手指一起走 */
        var ind = listInd();
        if (ind) {
          /* 整屏卡片滑完 = 选中块正好走一格；这样手指走多少、黑块就走多少比例，不会一滑就窜过好几格 */
          var step = indStep(ind), base = (listDay() - 1) * step;
          var ratio = Math.min(1, Math.abs(dx) / gw);
          var off = dir0 * ratio * step;
          ind.style.animation = 'none'; ind.style.transition = 'none';
          ind.style.transform = 'translateX(' + (base + off) + 'px)';
        }
      } else {
        lb.style.transition = 'none';
        lb.style.transform = 'translateX(' + dx * 0.55 + 'px)';
      }
      if (e.cancelable) e.preventDefault();
      return;
    }
    moved = true; const w = scheduleWeek() + (dx < 0 ? 1 : -1);
    if (!adjacent || adjacent.week !== w) {
      adjacent = { week:w, cached:w >= 1 ? scheduleCache(w) : null };
      ghost.innerHTML = w < 1 ? '<div class="demo-empty">已经是第1周</div>' : buildSchedulePane(adjacent.cached ? adjacent.cached.data : {courses:[]}, w, true);
      ghost.style.display = 'block';
    }
    const drag = w < 1 ? dx * .2 : dx;
    /* 拖动期间两个面板都不许有 transition：上一轮回弹会把 transform .22s 留在 el 上，
       不清掉的话当前面板会慢半拍地追手指，幽灵层却已经到位，两者之间就被拽开一块空白。 */
    el.style.transition = 'none'; ghost.style.transition = 'none';
    el.style.transform = 'translateX('+drag+'px)';
    ghost.style.transform = 'translateX('+(sideX(dx < 0 ? 1 : -1) + drag)+'px)';
    if (e.cancelable) e.preventDefault();
  }
  function end() {
    if (!active) return;
    if (S.scheduleForm === 'list') { // 单列：左右切天（跨周时连周次一起换）
      const width2 = el.clientWidth || window.innerWidth;
      const lb = listBox();
      const sw = axis === 'h' && Math.abs(dx) > width2 * .18;
      const dir = dx < 0 ? 1 : -1;   // 左滑=下一天，右滑=前一天
      const gap2 = ((lb && lb.offsetWidth) || width2) + 24;
      const gg = listGhost(), ind2 = listInd(), strip2 = listStrip();
      const EASE = 'cubic-bezier(.22,.61,.36,1)';
      var tgt = adjacentDayWeek(dir);
      function park() {
        if (strip2 && strip2.classList) strip2.classList.remove('tl-drag');
      }
      if (!sw || !tgt) {
        /* 没到阈值：当前卡片、相邻卡片、选中块一起弹回原位 */
        lb.style.transition = 'transform .22s ' + EASE; lb.style.transform = '';
        if (gg) { gg.style.transition = 'transform .22s ' + EASE; gg.style.transform = 'translateX(' + (dir * gap2) + 'px)'; }
        if (ind2) { ind2.style.transition = 'transform .22s ' + EASE; ind2.style.transform = 'translateX(' + ((listDay() - 1) * indStep(ind2)) + 'px)'; }
        active = false; axis = null; adjacent = null;
        setTimeout(function () {
          lb.style.transition = '';
          if (gg) { gg.style.display = 'none'; gg.innerHTML = ''; gg.style.transition = ''; }
          if (ind2) ind2.style.transition = '';
          park();
        }, 240);
        return;
      }
      /* 达阈值：当前卡片滑出去，相邻卡片正好滑到原位，选中块落到新那一天 */
      lb.style.transition = 'transform .24s ' + EASE;
      lb.style.transform = 'translateX(' + (-dir * gap2) + 'px)';
      if (gg) { gg.style.transition = 'transform .24s ' + EASE; gg.style.transform = 'translateX(0px)'; }
      if (ind2) { ind2.style.transition = 'transform .24s ' + EASE; ind2.style.transform = 'translateX(' + ((tgt.day - 1) * indStep(ind2)) + 'px)'; }
      active = false; axis = null; adjacent = null;
      setTimeout(function () {
        /* 选中块已经手动滑到位：把「上一次的天」记成目标天，重画后不再重复滑一次 */
        try { S._tlLastDay = tgt.day; } catch (e) {}
        if (tgt.week !== scheduleWeek()) {
          /* 跨周：周次真的变了，左上角周次照常翻转 */
          try { document.getElementById('queryWeek').value = String(tgt.week); } catch (e) {}
          S.listDay = tgt.day;
          var c = scheduleCache(tgt.week);
          renderResult(S.queryType, (c && c.data) || S.lastData || { courses: [] }, {preserveFloats: true});
        } else {
          setListDay(tgt.day);
        }
      }, 250);
      return;
    }
    const w = adjacent && adjacent.week;
    const width = paneW();
    const shouldSwitch = axis === 'h' && Math.abs(dx) > width * .18 && w >= 1;
    if (!shouldSwitch) {
      if (moved) {
        // 未达阈值：顺滑回弹
        el.style.transition = 'transform .22s cubic-bezier(.22,.61,.36,1)';
        el.style.transform = '';
        ghost.style.transition = 'transform .22s cubic-bezier(.22,.61,.36,1)';
        ghost.style.transform = 'translateX(' + sideX(dx < 0 ? 1 : -1) + 'px)';
        const g = ghost;
        setTimeout(function(){
          g.style.display='none'; g.innerHTML=''; g.style.transition=''; g.style.transform='';
          el.style.transition='';   /* 以前这里漏清，下一次拖动当前面板就会滞后 */
        }, 230);
      } else { reset(); }
      active = false; axis = null; adjacent = null;
      return;
    }
    // 达阈值：整屏顺滑滑过去，动画结束后再换数据
    const dir = dx < 0 ? -1 : 1;
    el.style.transition = 'transform .24s cubic-bezier(.22,.61,.36,1)';
    el.style.transform = 'translateX(' + (dir * paneW()) + 'px)';
    ghost.style.transition = 'transform .24s cubic-bezier(.22,.61,.36,1)';
    ghost.style.transform = 'translateX(' + homeX() + 'px)';
    active = false; axis = null; adjacent = null;
    setTimeout(function(){
      el.style.transition = 'none'; el.style.transform = '';
      ghost.style.display = 'none'; ghost.innerHTML = ''; ghost.style.transition = ''; ghost.style.transform = '';
      switchScheduleWeek(w);
      requestAnimationFrame(function(){ el.style.transition = ''; });
    }, 250);
  }
  el.addEventListener('touchstart', e => start(e.touches[0].clientX, e.touches[0].clientY), {passive:true});
  el.addEventListener('touchmove', e => move(e.touches[0].clientX, e.touches[0].clientY, e), {passive:false});
  el.addEventListener('touchend', end, {passive:true});
  el.addEventListener('touchcancel', () => { moved = false; reset(); }, {passive:true});
  el.addEventListener('mousedown', e => { if (e.button === 0) start(e.clientX, e.clientY); });
  window.addEventListener('mousemove', e => move(e.clientX, e.clientY, e));
  window.addEventListener('mouseup', end);
  el.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
}

// 周次选择弹窗
function showWeekPicker() {
  var t = (typeof S !== 'undefined' && (S.lastType || S.queryType)) || '';
  var isSchedule = ['self','teacher','classroom','class','course'].indexOf(t) >= 0;
  if (!isSchedule && t !== 'empty') return;
  if (!isSchedule && t === 'empty') { showEmptyWeekPicker(); return; }
  const pop = document.getElementById('weekPicker');
  const selected = scheduleWeek(), now = currentWeek();
  let h = '<div class="demo-week-head"><strong>查看周课表</strong><button class="demo-week-close" onclick="closeWeekPicker()">关闭</button></div><div class="demo-weeks">';
  for (let w = 1; w <= Math.max(20, selected, now); w++) {
    const cls = w === selected ? ' selected' : (w === now ? ' current' : '');
    h += '<button class="demo-week'+cls+'" onclick="pickWeek('+w+')" aria-pressed="'+(w === selected)+'">'+(w === now && w !== selected ? '本周' : w)+'</button>';
  }
  pop.innerHTML = h + '</div>';
  sheetOpen(pop, document.getElementById('weekPickerMask'), 'block');
  document.getElementById('weekPickerMask').onclick = closeWeekPicker;
  if (window.JwxtNav) JwxtNav.pushOverlay('weekPicker', closeWeekPicker);
}
function pickWeek(w) {
  var t = (typeof S !== 'undefined' && (S.lastType || S.queryType)) || '';
  if (t === 'empty') {
    var range = emptyWeekRange();
    if (w < range.first || w > range.last) return false;
    closeWeekPicker();
    if (emptyParts() && emptyData()) {
      changeEmptyWeek(w);
    } else {
      selectType('empty');
      S.emptyWeek = w;
      document.getElementById('queryWeek').value = String(w);
      runQuery(false);
    }
    return true;
  }
  closeWeekPicker();
  return switchScheduleWeek(w);
}

/* ============ 空教室的周次面板（复用同一套样式）============ */
function showEmptyWeekPicker() {
  var pop = document.getElementById('weekPicker');
  var range = emptyWeekRange();
  var selected = emptyData() ? emptyWeekOf(emptyData()) : range.first;
  var h = '<div class="demo-week-head"><strong>查看第几周</strong><button class="demo-week-close" onclick="closeWeekPicker()">关闭</button></div><div class="demo-weeks">';
  for (var w = 1; w <= range.last; w++) {
    var cls = w < range.first ? ' past' : w === selected ? ' selected' : w === range.first ? ' current' : '';
    var attrs = w < range.first ? ' disabled' : ' onclick="pickWeek(' + w + ')" aria-pressed="' + (w === selected) + '"';
    var label = w === range.first && w !== selected && S.emptySemester === currentSemester() ? '本周' : w;
    h += '<button class="demo-week' + cls + '"' + attrs + '>' + label + '</button>';
  }
  pop.innerHTML = h + '</div>';
  sheetOpen(pop, document.getElementById('weekPickerMask'), 'block');
  document.getElementById('weekPickerMask').onclick = closeWeekPicker;
  if (window.JwxtNav) JwxtNav.pushOverlay('weekPicker', closeWeekPicker);
}

/* ============ 学期面板 ============ */
function showSemesterPicker() {
  var pop = document.getElementById('semesterPicker');
  var mask = document.getElementById('semesterPickerMask');
  var sel = selectedSemester();
  pop.innerHTML = '<div class="demo-week-head"><strong>选择学期</strong><button class="demo-week-close" onclick="closeSemesterPicker()">关闭</button></div>'
    + '<div class="demo-sems" id="semList"><div style="grid-column:1/-1; text-align:center; padding:18px 0; color:#888; font-size:13px;">正在读取学期列表…</div></div>';
  sheetOpen(pop, mask, 'block');
  mask.onclick = closeSemesterPicker;
  if (window.JwxtNav) JwxtNav.pushOverlay('semesterPicker', closeSemesterPicker);
  fetchSemesterList(function (list) {
    var box = document.getElementById('semList');
    if (!box) return;
    var h = '';
    if (S.lastType === 'score') list = [{v:'', label:'全部学期'}, ...list];
    list.forEach(function (it) {
      var on = S.lastType === 'score' && S.scoreAll ? it.v === '' : it.v === sel;
      h += '<button class="demo-sem' + (on ? ' selected' : '') + '" data-sem="' + it.v + '" onclick="pickSemester(\'' + it.v + '\')">'
        + '<span>' + it.label + '</span>'
        + '<span class="sub">' + it.v + '</span></button>';
    });
    box.innerHTML = h;
  });
}
function closeSemesterPicker() {
  if (window.JwxtNav) JwxtNav.removeOverlay('semesterPicker');
  sheetClose(document.getElementById('semesterPicker'), document.getElementById('semesterPickerMask'));
}
function applyQuerySemester(v) {
  S.semester = v;
  try { localStorage.setItem('jwxt_sem_sel', v); } catch (e) {}
  var sel = document.getElementById('querySemester');
  if (sel) {
    var has = false;
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === v) has = true;
    if (!has) { var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); }
    sel.value = v;
  }
  SEMESTER_START = new Date(semesterStartDate() + 'T00:00:00');
  syncScoreSemesterOption();
  updateSemesterText();
}
function pickSemester(v) {
  const type = S.lastType || S.queryType;
  if (v === '' ? type !== 'score' : !/^\d{4}-\d{4}-[12]$/.test(v)) return;
  closeSemesterPicker();
  selectType(type);
  if (type === 'score') setScoreAll(v === '');
  if (v) applyQuerySemester(v);
  document.getElementById('queryWeek').value = String(v === currentSemester() ? currentWeek() : 1);
  document.getElementById('queryWeekday').value = '';
  if (NEEDS_NAME.includes(type) && S.lastParams && S.lastParams.name) {
    document.getElementById('queryName').value = S.lastParams.name;
  }
  return runQuery(false, undefined, true);
}
function updateSemesterText() {
  var el = document.getElementById('tbSemText');
  if (el) el.textContent = S.queryType === 'score' && S.scoreAll ? '全部学期' : semesterLongLabel(selectedSemester());
}

// 结果区"查询"按钮：读 resWeek/resWeekday，写回主表单，读缓存重渲染
// 周导航：±1 周（不依赖结果区输入框，直接读写主查询表单）
// 官网对应页面：按当前结果类型映射到教务系统对应模块
function officialUrl() {
  /* 「上一次真正查过的类型」优先：只点了类型按钮但没查，queryType 已经变了却没有参数 */
  var t = (typeof S !== 'undefined' && (S.lastPerformedType || S.lastType || S.queryType)) || '';
  if (!t) { try { t = localStorage.getItem('jwxt_queryType') || ''; } catch (e) {} }
  var base = BASE + '/jsxsd/framework/xsMain.jsp';
  var meta = null;
  var p = (typeof S !== 'undefined' && S.lastParams) || {};
  var nm = p.name || '';
  if (!nm) { try { var el = document.getElementById('queryName'); if (el) nm = el.value.trim(); } catch (e) {} }
  /* 输入框也被清掉了：退回上次查过的那个名字（runQuery 存过） */
  if (!nm) { try { nm = localStorage.getItem('jwxt_lastname_' + t) || ''; } catch (e) {} }
  var sem = p.semester || '';
  if (!sem) { try { sem = currentSemester(); } catch (e) {} }
  var wk = p.week || '';
  if (!wk) { try { var we = document.getElementById('queryWeek'); if (we && we.value.trim()) wk = we.value.trim(); } catch (e) {} }
  if (!wk) { try { wk = String(currentWeek()); } catch (e) {} }
  switch (t) {
    case 'self': base = BASE + '/jsxsd/framework/xsMain.jsp'; break;
    case 'score':
    case 'gpa': base = BASE + '/jsxsd/kscj/cjcx_list'; break;
    case 'teacher':
      base = BASE + '/jsxsd/kbcx/kbxx_teacher';
      meta = { t: 'teacher', name: nm, week: wk, sem: sem };
      break;
    case 'classroom':
      base = BASE + '/jsxsd/kbcx/kbxx_classroom';
      meta = { t: 'classroom', name: nm, week: wk, sem: sem };
      break;
    case 'empty':
      base = BASE + '/jsxsd/kbcx/kbxx_classroom';
      meta = { t: 'classroom', name: nm, week: wk, sem: sem };
      break;
    case 'class':
      base = BASE + '/jsxsd/kbcx/kbxx_xzb';
      meta = { t: 'class', name: nm, week: wk, sem: sem };
      break;
    case 'course':
      base = BASE + '/jsxsd/kbcx/kbxx_kc';
      meta = { t: 'course', name: S.lastData?.queryName || courseQueryNames(nm, sem)[0] || nm, week: wk, sem: sem };
      break;
 
  }
  // 把查询条件编进 URL，由原生侧在目标页注入脚本回填表单并提交
  if (meta) {
    try {
      var qs = encodeURIComponent(JSON.stringify(meta));
      return base + (base.indexOf('?') >= 0 ? '&' : '?') + '__q=' + qs;
    } catch (e) {}
  }
  return base;
}
function openMode() {
  try { return localStorage.getItem('jwxt_open_mode') === 'browser' ? 'browser' : 'inapp'; } catch (e) { return 'inapp'; }
}
function setOpenMode(m) {
  try { localStorage.setItem('jwxt_open_mode', m === 'browser' ? 'browser' : 'inapp'); } catch (e) {}
  syncOpenModeUI();
}
function syncOpenModeUI() {
  var m = openMode();
  var a = document.getElementById('openmode-inapp'), b = document.getElementById('openmode-browser');
  if (a) a.classList.toggle('on', m === 'inapp');
  if (b) b.classList.toggle('on', m === 'browser');
}
async function openOfficialPage(url = officialUrl()) {
  var mode = openMode();
  if (mode === 'browser') {
    try { if (window.Android && Android.openBrowser) { Android.openBrowser(url); return; } } catch (e) {}
    try { window.open(url, '_blank'); } catch (e) {}
    return;
  }
  var logged = !!(typeof S !== 'undefined' && S.loggedIn);
  try { if (!logged) logged = localStorage.getItem('jwxt_login') === '1'; } catch (e) {}
  if (!logged) {
    window.__pendingOfficialUrl = url;
    scheduleTip('登录已过期，重新登录后会直接打开官网');
    showLogin();
    return;
  }
  try { if (typeof saveReturnState === 'function') saveReturnState(); } catch (e) {}
  try {
    if (window.Android && Android.openInApp) { Android.openInApp(url); return; }
  } catch (e) {}
  try {
    if (window.Android && Android.openBrowser) { Android.openBrowser(url); return; }
  } catch (e) {}
  try { window.open(url, '_blank'); } catch (e) {}
}

// 用外部浏览器打开教务系统课表官网
// 全局：解析课程节次范围
function courseSpan(c) {
  var p = (c.period || '').toString();
  if (p) {
    var nums = p.match(/\d{2}/g);
    if (nums && nums.length >= 2) {
      var v = nums.map(function(x){return parseInt(x,10);});
      return {s:v[0], e:v[v.length-1]};
    }
    var single = parseInt(p, 10);
    /* 11、12 是单节（不是 0102 那种双节编码） */
    if (single === 11 || single === 12) return {s: single, e: single};
    if (single >= 1 && single <= 6) {
      return {s: (single-1)*2+1, e: single*2};
    }
  }
  if (c.periodLabel) {
    var m = c.periodLabel.match(/[（(]\s*(\d{1,2})\s*[,，]\s*(\d{1,2})\s*小节/);
    if (m) return {s: parseInt(m[1],10), e: parseInt(m[2],10)};
    var m2 = c.periodLabel.match(/第\s*(\d+)\s*[-–]\s*(\d+)\s*节/);
    if (m2) return {s: parseInt(m2[1],10), e: parseInt(m2[2],10)};
  }
  return null;
}

function showCourseByIndex(idx, scope) {
  /* 网格视图的序号来自“按周过滤后”的数组，列表视图来自全量数组；
     共用 lastCourses 会串位（点国外矫正制度弹出习概就是这里）。 */
  const list = ({grid:S.gridCourses, today:S.todayCourses, coursePage:S.coursePageLessons})[scope] || S.lastCourses || [];
  const course = list[idx];
  if (!course) return;
  const context = scope === 'today' ? {semester:selectedSemester(), week:currentWeek(), type:'self'} :
    scope === 'coursePage' ? {...S.coursePage, week:course.occurrenceWeek} :
    {semester:S.lastData && S.lastData.semester || S.lastParams?.semester || selectedSemester(), week:scheduleWeek(), type:S.lastType};
  showCourseDetail(course, context);
}
function showCourseDetail(c, context) {
  S.detailContext = context;
  const study = hasStudyDetails(context.type);
  /* 复制按钮直接读这个对象：网格下标来自按周过滤数组、列表下标来自全量数组，
     共用一个下标去查另一份数组必然串位（复制全部复制到别的课就是这里）。 */
  S.detailCourse = c;
  /* 课程名本身也能点：跳到这门课的课程课表。长按同样是复制。 */
  var h = '<div style="text-align:center; margin-bottom:14px;"><button type="button" class="dt-name" data-k="course" data-v="'+esc(c.name||'')+'" aria-label="查「'+esc(c.name||'')+'」的课程课表"><span>'+esc(c.name||'')+'</span><i>查课表</i></button>';
  if (c.periodLabel) h += '<div class="mono" style="color:var(--pink-deep); margin-top:6px; font-size:12px; white-space:pre-line;">'+esc(c.periodLabel)+'</div>';
  h += '</div>';
  h += '<div class="detail-actions">';
  if (study) h += '<button type="button" class="app-action primary" onclick="openCoursePage(S.detailCourse, S.detailContext)"><span class="dt-link-text">查看课程</span></button>';
  h += '<button type="button" class="app-action" onclick="copyCourseInfo(true)">复制全部</button>';
  h += '</div>';
  h += '<div class="dt-grid">';
  // 解析节次信息
  var sp = courseSpan(c);
  var wdTxt = c.weekdayName || c.weekday_name ||
              (c.weekday ? '星期' + ['一','二','三','四','五','六','日'][Number(c.weekday) - 1] : '');
  var fields = [
    ['teacher', '教师', teacherWithTitle(c, context.week)],
    ['classroom', '教室', c.classroom],
    ['class', '班级', c.classes],
    ['week', '周次', c.week],
    ['weekday', '星期', wdTxt],
    ['period', '节次', sp ? ('第'+sp.s+'-'+sp.e+'节') : (c.period||'')],
  ];
  fields.forEach(function(f) {
    var v = f[2];
    if (!v) return;
    var jumpable = f[0] === 'teacher' || f[0] === 'classroom' || f[0] === 'class';
    h += '<button type="button" class="dt-field'+(jumpable?' jump':'')+'" data-k="'+f[0]+'" data-v="'+esc(v)+'">'+
         '<span class="dt-k">'+esc(f[1])+(jumpable?'<i>查课表</i>':'')+'</span>'+
         '<span class="dt-v">'+esc(v)+'</span></button>';
  });
  if (study) h += '<div class="dt-field"><span class="dt-k">考核方式</span><span class="dt-v" data-study-field="examType">'+
    esc(studyFields(c, context.semester).examType || '暂无数据')+'</span></div>';
  h += '</div>';
  if (study) h += '<p class="study-data-status" role="status"></p>';
  h += '<div class="dt-hint">长按任意一项复制 · 点课程名 / 教师 / 教室 / 班级直接查它的课表</div>';
  // 分段授课：不同周由不同教师授课时，逐段列出教师与教室
  if (c.teacherPlan && c.teacherPlan.length) {
    const plan = c.teacherPlan.slice().sort(function (a, b) {
      var pa = parseInt(String(a.weeks || '').split(/[,\-，]/)[0], 10) || 99;
      var pb = parseInt(String(b.weeks || '').split(/[,\-，]/)[0], 10) || 99;
      return pa - pb;
    });
    h += '<div class="dt-segs"><div class="dt-segs-h">分段授课</div>';
    plan.forEach(function (pl) {
      h += '<div class="dt-seg"><div class="dt-seg-t">' + esc(pl.teacher || '') + '</div>';
      h += '<div class="dt-seg-s">' + esc('第' + (pl.weeks || '') + '周' + (pl.room ? ' · ' + pl.room : '')) + '</div>';
      h += '</div>';
    });
    h += '</div>';
  }
  if (study) h += studyToolsHtml(c, context, 'lesson');
  openDetailSheet(study ? '课程详情' : '课表信息', h);
  if (study) loadStudyMetadata(c, context.semester, document.querySelector('#detailBody .study-data-status'));
  try { bindDetailFields(); } catch (e) {}
}

/* 空教室手势：可滚动时保留纵向滚动，其余情况下左右切楼、上下切周。 */
function updateEmptyScrollMode() {
  var p = emptyParts();
  if (!p) return;
  var el = document.getElementById('resultContent'), doc = document.scrollingElement;
  var scrolls = el.scrollHeight > el.clientHeight + 6 || (doc && doc.scrollHeight > doc.clientHeight + 6);
  p.stage.classList.toggle('eb-scrolls', !!scrolls);
}
function emptySlideDist(p, kind) {
  return (kind === 'b' ? p.stage.offsetWidth : p.stage.offsetHeight) + 16;
}
function emptySlideTransform(kind, offset) {
  return (kind === 'b' ? 'translateX(' : 'translateY(') + offset + 'px)';
}
function emptyResetSlide(p) {
  clearTimeout(p.stage._ebTimer);
  p.stage._ebTimer = null;
  p.stage._ebFinish = null;
  p.cur.style.transition = '';
  p.cur.style.transform = '';
  p.ghost.innerHTML='';
  p.ghost.style.display = 'none';
  p.ghost.style.transition = '';
  p.ghost.style.transform = '';
  p.strip.classList.remove('eb-drag');
  emptyPlaceInd(true);
}
function emptyFinishSlide(p) {
  if (p.stage._ebFinish) p.stage._ebFinish();
  else emptyResetSlide(p);
}
function emptyPreview(p, info, offset) {
  var week = info.kind === 'b' ? emptyWeekOf(emptyData()) : info.to;
  p.ghost.innerHTML = info.bd ? emptyGridHtml(info.bd, week) : emptyPendingHtml(week);
  p.ghost.style.transition = 'none';
  p.ghost.style.transform = emptySlideTransform(info.kind, info.dir * emptySlideDist(p, info.kind) + offset);
  p.ghost.style.display = 'block';
}
function emptyAnimateSlide(p, info) {
  var motion = 'transform .26s cubic-bezier(.22,.61,.36,1)';
  p.cur.style.transition = p.ghost.style.transition = motion;
  p.cur.style.transform = emptySlideTransform(info.kind, -info.dir * emptySlideDist(p, info.kind));
  p.ghost.style.transform = emptySlideTransform(info.kind, 0);
  if (info.kind === 'b') {
    p.strip.classList.add('eb-drag');
    emptyIndDrag(info.from, info.to, 1, true);
  }
  p.stage._ebFinish = function () {
    if (!p.stage.isConnected) return;
    if (info.kind === 'w') {
      emptyApplyWeek(p, info.cached, info.to);
    } else {
      emptyResetSlide(p);
      S.emptyBuilding = info.bd.building;
      p.cur.innerHTML = emptyGridHtml(info.bd, emptyWeekOf(emptyData()));
      emptyMarkActive(info.to);
      emptySyncLabels(info.bd);
      emptyPlaceInd(true);
      emptyScrollStripTo(info.to);
    }
  };
  p.stage._ebTimer = setTimeout(p.stage._ebFinish, 270);
}
function emptyBounce(p, info) {
  var motion = 'transform .22s cubic-bezier(.22,.61,.36,1)';
  p.cur.style.transition = p.ghost.style.transition = motion;
  p.cur.style.transform = '';
  if (info) {
    p.ghost.style.transform = emptySlideTransform(info.kind, info.dir * emptySlideDist(p, info.kind));
    if (info.kind === 'b') emptyIndDrag(info.from, info.to, 0, true);
  }
  p.stage._ebTimer = setTimeout(function () {
    if (p.stage.isConnected) emptyResetSlide(p);
  }, 230);
}
function emptyApplyWeek(p, data, week) {
  emptyResetSlide(p);
  S.lastData = data;
  S.emptyWeek = week;
  S.lastParams = {semester:S.emptySemester, week:String(week)};
  S.lastPerformedType = 'empty';
  document.getElementById('queryWeek').value = String(week);
  setTopbarWeek(week);

  var index = Math.max(0, emptyBuildingIndex(data, S.emptyBuilding));
  var bd = data.buildings[index];
  S.emptyBuilding = bd.building;
  var signature = emptyStripSig(data);
  if (signature !== S._ebStripSig) {
    p.strip.outerHTML = emptyStripHtml(data, index);
    S._ebStripSig = signature;
  } else {
    emptyMarkActive(index);
  }
  p.cur.innerHTML = emptyGridHtml(bd, week);
  emptySyncLabels(bd, week);
  emptyPlaceInd(true);
  emptyScrollStripTo(index);
}
async function changeEmptyWeek(week) {
  var range = emptyWeekRange();
  if (week < range.first || week > range.last) return;
  var p = emptyParts();
  if (!p) return;
  if (p.stage._ebFinish) {
    p.stage._ebFinish();
    p = emptyParts();
  }
  var current = emptyData();
  if (!current || week === emptyWeekOf(current) || p.stage._ebLoading) return;

  var semester = S.emptySemester;
  var cached = emptyCachedWeek(week, semester);
  if (cached) {
    emptyApplyWeek(p, cached, week);
    return;
  }
  if (!S.loggedIn) {
    scheduleTip('第 ' + week + ' 周无离线缓存，登录后可查询');
    return;
  }

  p.stage._ebLoading = true;
  scheduleTip('正在查询第 ' + week + ' 周空教室');
  try {
    var params = {semester:semester, week:String(week)};
    var data = await doQuery('empty', params);
    if (!data || data.error || !data.buildings || !data.buildings.length) throw new Error('没有空教室数据');
    setCache(cacheKey('empty', params), data);
    if (p.stage.isConnected && S.lastData === current) {
      emptyApplyWeek(p, data, week);
      refreshCacheList();
      scheduleTip('已切换到第 ' + week + ' 周');
    }
  } catch (e) {
    if (p.stage.isConnected && S.lastData === current) {
      scheduleTip('第 ' + week + ' 周加载失败，当前课表已保留，可再滑一次重试');
    }
  } finally {
    p.stage._ebLoading = false;
  }
}
function initEmptySwipe() {
  var el = document.getElementById('resultContent');
  if (!el || el._emptySwipe) return;
  el._emptySwipe = true;
  if (window.ResizeObserver) new ResizeObserver(updateEmptyScrollMode).observe(el);
  window.addEventListener('resize', updateEmptyScrollMode);

  var p, axis, preview, startX, startY, offset;
  function stop() {
    if (p && p.stage.isConnected && axis) emptyBounce(p, preview);
    p = null;
  }
  el.addEventListener('touchstart', function (event) {
    if (!document.body.classList.contains('empty-result') || event.touches.length !== 1 || !event.target.closest('#ebStage')) return;
    var parts = emptyParts();
    if (!parts || parts.stage._ebLoading) return;
    emptyFinishSlide(parts);
    p = emptyParts();
    startX = event.touches[0].clientX;
    startY = event.touches[0].clientY;
    axis = preview = null;
    offset = 0;
  }, {passive:true});

  el.addEventListener('touchmove', function (event) {
    if (!p) return;
    if (!p.stage.isConnected || event.touches.length !== 1) { stop(); return; }
    var dx = event.touches[0].clientX - startX;
    var dy = event.touches[0].clientY - startY;
    if (!axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      axis = Math.abs(dx) > Math.abs(dy) ? 'b' : 'w';
      if (axis === 'w' && p.stage.classList.contains('eb-scrolls')) { p = null; return; }
    }
    var data = emptyData();
    if (!data) { stop(); return; }
    offset = axis === 'b' ? dx : dy;
    var dir = offset < 0 ? 1 : -1;
    if (!preview || preview.dir !== dir) {
      var from = axis === 'b' ? emptyBuildingIndex(data, S.emptyBuilding) : emptyWeekOf(data);
      var to = axis === 'b' ? (from + dir + data.buildings.length) % data.buildings.length : from + dir;
      var range = axis === 'w' && emptyWeekRange();
      var valid = axis === 'b' ? from >= 0 && from !== to : to >= range.first && to <= range.last;
      if (valid) {
        var cached = axis === 'w' ? emptyCachedWeek(to, S.emptySemester) : null;
        var index = cached ? Math.max(0, emptyBuildingIndex(cached, S.emptyBuilding)) : to;
        preview = {kind:axis, dir:dir, from:from, to:to, cached:cached, bd:axis === 'b' ? data.buildings[to] : cached && cached.buildings[index]};
        emptyPreview(p, preview, offset);
      } else {
        emptyResetSlide(p);
        preview = null;
      }
    }
    p.cur.style.transition = 'none';
    p.cur.style.transform = emptySlideTransform(axis, preview ? offset : offset * .25);
    if (preview) {
      var gap = emptySlideDist(p, axis);
      p.ghost.style.transform = emptySlideTransform(axis, dir * gap + offset);
      if (axis === 'b') {
        p.strip.classList.add('eb-drag');
        emptyIndDrag(preview.from, preview.to, Math.min(1, Math.abs(offset) / gap));
      }
    }
    if (event.cancelable) event.preventDefault();
  }, {passive:false});

  el.addEventListener('touchend', function () {
    if (!p || !p.stage.isConnected || !axis) { p = null; return; }
    var threshold = axis === 'b' ? emptySlideDist(p, axis) * .18 : 46;
    if (!preview || Math.abs(offset) <= threshold) {
      emptyBounce(p, preview);
    } else if (axis === 'w' && !preview.cached) {
      emptyBounce(p, preview);
      changeEmptyWeek(preview.to);
    } else {
      emptyAnimateSlide(p, preview);
    }
    p = null;
  }, {passive:true});
  el.addEventListener('touchcancel', stop, {passive:true});
}
