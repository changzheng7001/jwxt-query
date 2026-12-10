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

function renderTodayCourses() {
  const el = document.getElementById('todayCourses');
  const sec = document.getElementById('todaySection');
  if (!el || !sec) return;
  const today = new Date().getDay(); const wd = today === 0 ? 7 : today;
  const list = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!isActivePersonalCacheKey(k)) continue;
      const obj = JSON.parse(localStorage.getItem(k) || 'null');
      const data = obj && obj.data;
      if (!data || !data.courses) continue;
      data.courses.forEach(c => {
        if (c.weekday !== wd) return;
        if (c.week && !weekInRange(c.week, currentWeek())) return;
        const key = c.name + '|' + (c.period || c.periodLabel || '') + '|' + (c.classroom || '');
        if (!list.some(x => x._k === key)) { c._k = key; list.push(c); }
      });
    }
  } catch (e) {}
  if (!list.length) {
    el.innerHTML = '<div class="today-course-empty">今日无课</div>';
    const cnt0 = document.getElementById('todayCount');
    if (cnt0) cnt0.textContent = '0门';
    sec.classList.remove('hidden');
    return;
  }
  list.sort((a, b) => todaySpan(a) - todaySpan(b));
  let h = '<div class="today-course-scroll">';
  list.forEach(c => {
    const sp = todaySpan(c);
    h += '<div class="today-course-chip' + (sp % 2 === 0 ? ' pink' : '') + '"><div class="tc-name">' + esc(c.name || '') + '</div><div class="tc-meta">第' + sp + '节 · ' + esc(c.classroom || '') + '</div></div>';
  });
  h += '</div>';
  el.innerHTML = h;
  const cnt = document.getElementById('todayCount');
  if (cnt) cnt.textContent = list.length + '门';
  sec.classList.remove('hidden');
}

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
  const scope = activeAccountScope() || 'guest';
  const hasCache = hasCachePrefix(CK+'self_u'+scope+'_'+currentSemester()+'_') || hasCachePrefix(CK+'score_u'+scope+'_');
  var sdr = document.getElementById('statusDotResult');
  if (S.loggedIn) {
    if (sdr) sdr.style.background = 'var(--green)';
    return;
  }
  if (hasCache) {
    if (sdr) sdr.style.background = '#b5544f';
  }
}

/* 缓存显示的唯一出口：一次快照同时写磁贴面板、设置页明细、设置页份数。
   以前 refreshCacheList 只写前两处、refreshSettingsCache 只写后两处，
   两条路径时机不同，磁贴展开的内容就会和设置页对不上。 */
function refreshCacheList() {
  var info=cacheInventory(localStorage,activeAccountScope());
  var el=document.getElementById('cacheList');
  if(el)el.innerHTML=renderCacheInventory(info,{collapsed:true});
  var settings=document.getElementById('settingsCacheSummary');
  if(settings)settings.innerHTML=renderCacheInventory(info);
  var count=document.getElementById('cacheCount2');
  if(count)count.textContent=info.total+' 份';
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

function weekRowHidden() {
  var row = document.getElementById('weekRow');
  return !row || row.classList.contains('hidden') || getComputedStyle(row).display === 'none';
}
function onTypeChange() {
  var t = S.queryType;
  document.getElementById('nameRow').classList.toggle('hidden', !NEEDS_NAME.includes(t));
  document.getElementById('weekRow').classList.toggle('hidden', !NEEDS_WEEK.includes(t));
  document.getElementById('semesterRow').classList.toggle('hidden', !NEEDS_SEM.includes(t));
  /* 表单行显隐会改变浮层高度：重新分配一次，并把表单滚进可视区 */
  try {
    if (typeof queueFloatLayout === 'function') queueFloatLayout();
    setTimeout(function () {
      var panel = document.getElementById('querySection');
      if (!panel || !panel.classList.contains('open')) return;
      var card = panel.querySelector('.card');
      var row = document.getElementById('weekRow');
      var nameRow = document.getElementById('nameRow');
      var anchor = (!weekRowHidden() && row) ? row : nameRow;
      if (card && anchor) card.scrollTop = Math.max(0, anchor.offsetTop - 46);
    }, 220);
  } catch (e) {}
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
/* 旧缓存后台静默更新：只有“当前还停在这次查询上”才覆盖画面，避免抢掉用户新开的页面 */
function autoRefreshStale(type, params, ck, cached) {
  if (!S.loggedIn) return;
  var age = Date.now() - ((cached && cached.t) || 0);
  if (age < 3 * 60 * 1000) return;
  if (S._autoRefreshing) return;
  S._autoRefreshing = true;
  setTimeout(async function () {
    try {
      var data = await doQuery(type, params);
      if (!data || data.error) return;
      setCache(ck, data);
      if (S.view !== 'result' || S.queryType !== type) return;
      if (params.semester && selectedSemester() !== params.semester) return;
      renderResult(type, data);
      var cn = document.getElementById('cacheNotice');
      if (cn) { cn.textContent = '已自动更新 · 刚刚'; cn.classList.remove('hidden'); }
      try { checkCacheStatus(); renderTodayCourses(); } catch (e) {}
    } catch (e) {
    } finally {
      S._autoRefreshing = false;
    }
  }, 80);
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

async function runQuery(forceRefresh) {
  document.getElementById('cacheNotice').textContent='离线缓存 · 刷新可获取最新数据';
  var type = S.queryType;
  /* 课表类（本人/教师/班级/教室/课程）的数据源都是整学期，缓存也只存一份 _all：
     同一份数据不再按周拆成 20 份存，既省空间也不会互相打架。 */
  var params = {};
  if (NEEDS_NAME.indexOf(type) >= 0) params.name = document.getElementById('queryName').value.trim();
  if (NEEDS_WEEK.indexOf(type) >= 0) {
    const wkEl = document.getElementById('queryWeek');
    let wk = wkEl.value.trim();
    if (!wk) wk = String(currentWeek());   // 默认查询本周
    params.week = wk;
    params.weekday = document.getElementById('queryWeekday').value;
  }
  /* 课表类必须带学期：整学期缓存按学期分开存，缺了学期会读到别的学期的表 */
  if (NEEDS_SEM.indexOf(type) >= 0 || type === 'self' || type === 'empty' || FULL_SEM_TYPES.indexOf(type) >= 0) params.semester = selectedSemester();

  // 记住本次查询条件，供「前往官网」把同样的条件带过去
  /* 需要名称的查询：记住这个名字，下次点跳转磁贴可以直接查，不用再填一遍 */
  if (params.name) { try { localStorage.setItem('jwxt_lastname_' + type, params.name); } catch (e) {} }
  S.lastParams = params;
  S.lastPerformedType = type;

  var ck = cacheKey(type, params);
  if (FULL_SEM_TYPES.indexOf(type) >= 0) ck = cacheKey(type, { name: params.name, semester: params.semester }) + '_all';
  var cached = getCache(ck);
  /* 整学期课表：键拼法对不上时再扫一遍，避免「缓存面板里有、查询却读不到」 */
  if (!cached && FULL_SEM_TYPES.indexOf(type) >= 0 && typeof findAllSemCache === 'function') {
    var alt = findAllSemCache(type, params.name, params.semester);
    if (alt) { cached = alt; ck = cacheKey(type, { name: params.name, semester: params.semester }) + '_all'; }
  }
  /* 兼容老版本留下的按周缓存：整学期还没拉过时，至少先把上次那一周画出来，不跳空白页 */
  if (!cached && FULL_SEM_TYPES.indexOf(type) >= 0) cached = getCache(cacheKey(type, params));

  var debug = '';

  // 有缓存：直接显示缓存，不要后台拉新
  if (cached && !forceRefresh) {
    showView('result', true);
    document.getElementById('cacheNotice').classList.remove('hidden');
    document.getElementById('cacheNotice').textContent = '离线缓存 · ' + cacheAgeText(cached.t) + ' · 会自动更新';
    var typeName = '';
    for (var i = 0; i < TYPES.length; i++) { if (TYPES[i].v === type) { typeName = TYPES[i].l; break; } }
    document.getElementById('resultLabel').textContent = typeName + ' (缓存)';
    try {
      renderResult(type, cached.data);
    } catch(err) {
      document.getElementById('resultContent').innerHTML = '<div class="error-box">渲染出错，请点刷新重试<br><span style="font-size:12px;opacity:.7">'+esc(err.message)+'</span></div>';
    }
    /* 缓存已经旧了：先把缓存画出来，再静默拉一次最新数据，用户不用自己点刷新 */
    autoRefreshStale(type, params, ck, cached);
    return;
  }

  // 未登录：有缓存就画缓存；没缓存就画一张空课表，只弹一句提示（提示 3 秒后自己消失）。
  // 不再有常驻登录框，也不再另开一套“查询结果”页面：全 App 只有一套课表页。
  if (!S.loggedIn) {
    if (cached) {
      showView('result', true);
      renderResult(type, cached.data);
      scheduleTip('未登录 · 显示离线缓存');
    } else {
      S.retryAfterLogin = { type: type, params: params, force: true };
      showView('result', true);
      var _sched = ['self','teacher','classroom','class','course','empty'].indexOf(type) >= 0;
      if (_sched) {
        renderResult(type, { courses: [], error: '本周暂无课程' });
        /* 记下“空壳”标记：切周时只重画、不去请求；横滑手势照常可用 */
        S.noLoginEmpty = true;
        try { document.getElementById('cacheNotice').classList.add('hidden'); } catch (e) {}
        scheduleTip('未登录，登录后显示你的课表');
      } else {
        /* 非课表类（成绩/考试等）没有空表格这回事，给一张说明卡，标题仍用原名 */
        var _tn = '';
        for (var _ti = 0; _ti < TYPES.length; _ti++) { if (TYPES[_ti].v === type) { _tn = TYPES[_ti].l; break; } }
        var _t = document.getElementById('tbResultTitle'); if (_t) _t.textContent = _tn;
        try { updateSemesterText(); } catch (e) {}
        var _b = document.getElementById('backCurrentWeek'); if (_b) _b.hidden = true;
        document.getElementById('resultContent').innerHTML = renderNoLoginState(type);
        try { document.getElementById('cacheNotice').classList.add('hidden'); } catch (e) {}
        scheduleTip('未登录，登录后即可查询');
      }
    }
    return;
  }

  // 需要拉新数据
  showView('result', true);
  renderQueryLoading(type);
  /* 原生 httpRequest 是同步阻塞的，先让出一帧，保证上面这句“查询中”真的被画出来 */
  await new Promise(function(r){ setTimeout(r, 0); });

  try {
    const data = await doQuery(type, params);
    if(data&&data.error)throw new Error(data.error);
    const saved=setCache(ck, data);
    document.getElementById('cacheNotice').classList.add('hidden');
    var typeName2 = '';
    for (var ti = 0; ti < TYPES.length; ti++) { if (TYPES[ti].v === type) { typeName2 = TYPES[ti].l; break; } }
    document.getElementById('resultLabel').textContent = typeName2;
    renderResult(type, data);
    if(!saved){document.getElementById('cacheNotice').textContent='本次查询未能保存离线缓存';document.getElementById('cacheNotice').classList.remove('hidden');}
    checkCacheStatus();renderTodayCourses();
  } catch(e) {
    var msg = String(e && e.message || '');
    /* 登录态失效时别再报“查不到”：直接拉起系统登录框，登录成功后自动重跑这次查询 */
    if (cached) {
      document.getElementById('cacheNotice').classList.remove('hidden');
      renderResult(type, cached.data);
      scheduleTip('刷新失败，已保留并显示离线缓存');
      return;
    }
    if (!S.loggedIn || /登录|会话|会话失效|未登|Logon|timeout|超时|课表为空|未查询到|无权|没有权限|课表矩阵|未找到课表/i.test(msg)) {
      S.loggedIn = false;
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
  var isSched = SCHEDULE_TYPES.indexOf(type) >= 0;
  if (isSched) {
    /* 顶栏周次/学期文案立刻对齐，不等数据回来 */
    try {
      var w = scheduleWeek();
      var tb = document.getElementById('tbWeekText');
      if (tb) tb.textContent = '第 '+w+' 周';
      updateSemesterText();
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
function selectEmptyBuilding(b) {
  S.emptyBuilding = b;
  if (S.lastType && S.lastData) renderResult(S.lastType, S.lastData);
}
function showEmptyDetail(building, dayIdx, slotIdx) {
  if (!S.lastData || !S.lastData.buildings) return;
  var bd = S.lastData.buildings.find(function(b){return b.building===building;});
  if (!bd) return;
  var free = (bd.grid[slotIdx] && bd.grid[slotIdx][dayIdx]) || [];
  var DAY_LABELS = ['周一','周二','周三','周四','周五'];
  var SLOT_LABEL = ['第1-2节','第3-4节','第5-6节','第7-8节','第9-10节','第11-12节'];
  // 按楼层分组：教室名如 "2-101" → 短横线后第一个数字=楼层
  var byFloor = {};
  free.forEach(function(r) {
    var m = r.match(/-\s*(\d)/);
    var fl = m ? parseInt(m[1],10) : 0;
    if (!byFloor[fl]) byFloor[fl] = [];
    byFloor[fl].push(r);
  });
  var floors = Object.keys(byFloor).sort(function(a,b){return parseInt(a,10)-parseInt(b,10);});
  var body = '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">'
    + '<b style="font-size:16px;">'+bd.label+' · '+DAY_LABELS[dayIdx]+' · '+SLOT_LABEL[slotIdx]+'</b>'
    + '<span style="cursor:pointer; font-size:18px; color:var(--ink-light);" onclick="document.getElementById(\'emptyModal\').style.display=\'none\';">✕</span></div>';
  body += '<div style="font-size:12px; color:var(--ink-light); margin-bottom:12px;">共 '+free.length+' 间空教室</div>';
  floors.forEach(function(fl) {
    body += '<div style="margin-bottom:12px;"><div style="font-weight:700; font-size:13px; color:var(--accent); margin-bottom:4px;">'+fl+'楼</div>';
    body += '<div style="font-size:14px; line-height:1.8; word-break:keep-all;">'+esc(byFloor[fl].join('、'))+'</div></div>';
  });
  var modal = document.getElementById('emptyModal');
  if (modal) { modal.firstElementChild.innerHTML = body; modal.style.display = 'block'; }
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
function renderScorePane(el, data) {
  if (!data.courses || !data.courses.length) {
    el.innerHTML = emptyStateHtml('无成绩', '这个学期还没有成绩记录。换一个学期，或登录后刷新再查一次。', 'doc');
    return;
  }
  let h = '<div class="table-wrap"><table><thead><tr><th>课程</th><th>成绩</th><th>学分</th><th>绩点</th><th>性质</th><th>学期</th></tr></thead><tbody>';
  data.courses.forEach(c => {
    const fail = !isPass(c.grade);
    h += '<tr><td style="'+(fail?'color:var(--pink-deep);':'')+'">'+esc(c.name)+'</td>';
    h += '<td class="'+(fail?'failed':'')+'">'+esc(c.grade)+'</td>';
    h += '<td>'+c.credit+'</td><td>'+(c.gpa||'—')+'</td>';
    h += '<td style="font-size:11px;">'+esc(c.courseNature||'')+'</td>';
    h += '<td style="font-size:11px; color:var(--ink-light);">'+esc(c.semester ? semesterLabel(c.semester) : '')+'</td></tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}

function renderGpaPane(el, data) {
  const f = data.failedCourses || [];
  let h = '<div class="gpa-hero"><div class="label">GPA</div><div class="value">'+data.gpa.toFixed(2)+'</div><div class="sub">加权均分 '+(data.weightedAvg||'—')+'</div></div>';
  h += '<div class="stats-row">';
  h += '<div class="stat-box pink"><div class="label">已修学分</div><div class="value">'+data.passedCredits+'</div></div>';
  h += '<div class="stat-box green"><div class="label">总学分</div><div class="value">'+data.totalCredits+'</div></div>';
  h += '<div class="stat-box cream"><div class="label">挂科</div><div class="value" style="color:'+(data.failedCount?'var(--pink-deep)':'var(--green)')+'">'+data.failedCount+'</div></div>';
  h += '</div>';
  if (f.length) {
    h += '<div class="card card-pink" style="padding:10px;"><div class="card-header"><span class="mono">不及格</span></div>';
    f.forEach(c => { h += '<p style="color:var(--pink-deep); font-size:12px; padding:3px 0;">⚠ '+esc(c.name)+' ('+esc(c.grade)+')</p>'; });
    h += '</div>';
  }
  el.innerHTML = h;
}

function renderProgressPane(el, data) {
  if (!data.rows || !data.rows.length) {
    var errMsg = data.error || '无进度数据';
    if (data.raw) errMsg += diagFold('排查信息（原始返回）', data.raw);
    el.innerHTML = emptyStateHtml(errMsg, '没有取到进度数据，登录后刷新一次试试。', 'list');
    return;
  }
  // 先显示表格形式，确保能看到数据
  var headers = Object.keys(data.rows[0]);
  var h = '<div class="table-wrap"><table><thead><tr>';
  headers.forEach(function(hd) { h += '<th>'+esc(hd)+'</th>'; });
  h += '</tr></thead><tbody>';
  data.rows.forEach(function(r) {
    h += '<tr>';
    headers.forEach(function(hd) { h += '<td>'+esc(r[hd])+'</td>'; });
    h += '</tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}

function renderExamPane(el, data) {
  if (!data.exams || !data.exams.length) {
    el.innerHTML = emptyStateHtml(data.error || '无考试安排', '这个学期没有考试安排，或教务系统还没发布。', 'cal');
    return;
  }
  const headers = Object.keys(data.exams[0]);
  let h = '<div class="table-wrap"><table><thead><tr>';
  headers.forEach(hd => h += '<th>'+esc(hd)+'</th>');
  h += '</tr></thead><tbody>';
  data.exams.forEach(e => {
    h += '<tr>';
    headers.forEach(hd => h += '<td>'+esc(e[hd])+'</td>');
    h += '</tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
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
  // 先显示表格形式，确保能看到数据
  var headers = Object.keys(data.electives[0]);
  var h = '<div class="table-wrap"><table><thead><tr>';
  headers.forEach(function(hd) { h += '<th>'+esc(hd)+'</th>'; });
  h += '</tr></thead><tbody>';
  data.electives.forEach(function(row) {
    h += '<tr>';
    headers.forEach(function(hd) { h += '<td>'+esc(row[hd])+'</td>'; });
    h += '</tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}

function renderEmptyPane(el, data) {
  if (!data.buildings || !data.buildings.length) {
    el.innerHTML = emptyStateHtml('无空教室数据', '请先登录并查询一次「全校教室」，让 App 拿到教室名单后再看空教室。', 'room');
    return;
  }
  var SLOT_LABEL = ['第1-2节','第3-4节','第5-6节','第7-8节','第9-10节','第11-12节'];
  var DAY_LABELS = ['周一','周二','周三','周四','周五'];
  if (S.emptyBuilding === undefined || !data.buildings.find(function(b){return b.building===S.emptyBuilding;})) {
    S.emptyBuilding = data.buildings[0].building;
  }
  var h = '<div class="empty-pane-inner"><div style="padding:4px 2px 8px; font-size:12px; color:var(--ink-light);">第'+data.week+'周 · 周一至周五 · 点击格子查看具体空教室</div>';
  // 教学楼选择器（横向标签）
  h += '<div style="display:flex; gap:6px; overflow-x:auto; padding:4px 0 12px; -webkit-overflow-scrolling:touch;">';
  data.buildings.forEach(function(bd) {
    var active = bd.building === S.emptyBuilding;
    h += '<button onclick="selectEmptyBuilding(\''+bd.building+'\')" style="flex-shrink:0; padding:6px 14px; border-radius:16px; border:1px solid '+(active?'var(--accent)':'var(--border)')+'; background:'+(active?'var(--accent)':'transparent')+'; color:'+(active?'#fff':'var(--ink)')+'; font-size:13px; font-weight:600;">'+esc(bd.label)+'</button>';
  });
  h += '</div>';
  // 只显示选中教学楼的矩阵：复刻易校园真实课表样式
  var bd = data.buildings.find(function(b){return b.building===S.emptyBuilding;});
  if (bd) {
    var todayDow = new Date().getDay(); todayDow = todayDow===0?7:todayDow;
    // 计算本周一~周五的日期
    var now = new Date();
    var dow = (now.getDay()+6)%7; // 周一=0
    var monday = new Date(now); monday.setDate(now.getDate()-dow);
    h += '<div style="margin:4px 0 16px;">';
    h += '<div style="font-weight:700; font-size:16px; margin:4px 0 2px;">'+esc(bd.label)+'</div>';
    h += '<div style="font-size:11px; color:var(--ink-light); margin-bottom:12px;">共 '+bd.rooms.length+' 间 · 点击格子查看</div>';
    // Grid 容器：1 节次列(40px) + 5 天列，格子间有间距
    h += '<div style="display:grid; grid-template-columns:40px repeat(5,1fr); gap:4px; padding:4px;">';
    // 左上角角格（月份）
    h += '<div style="display:flex; align-items:flex-end; justify-content:center; padding-bottom:8px; font-size:11px; color:var(--ink-light); font-weight:600;">'+(monday.getMonth()+1)+'月</div>';
    // 表头：星期几 + 日期，今天用胶囊高亮
    for (var di=0; di<5; di++) {
      var ddate = new Date(monday); ddate.setDate(monday.getDate()+di);
      var isToday = (di+1)===todayDow;
      var DAY_CH = ['一','二','三','四','五'];
      h += '<div style="text-align:center; padding:4px 0 8px;">';
      h += '<div style="font-size:12px; color:var(--ink-light); font-weight:600; margin-bottom:2px;">周'+DAY_CH[di]+'</div>';
      if (isToday) {
        h += '<div style="display:inline-block; width:26px; height:26px; line-height:26px; border-radius:50%; background:var(--accent); color:#fff; font-size:13px; font-weight:700;">'+ddate.getDate()+'</div>';
      } else {
        h += '<div style="font-size:13px; color:var(--ink); font-weight:600;">'+ddate.getDate()+'</div>';
      }
      h += '</div>';
    }
    // 6 大节 × 5 天
    /* #12 单源：大节时间 = 小节表（06-ui SCHEDULE_TIMES）每两节合并，
       不再手抄第二份。改作息只改 SCHEDULE_TIMES 一处。 */
    var EMPTY_TIMES = SCHEDULE_TIMES.filter(function(_, i){ return i % 2 === 0; })
      .map(function(t, i){ return [t[0], SCHEDULE_TIMES[2 * i + 1][1]]; });
    bd.grid.forEach(function(row, si) {
      // 节次列：节次号 + 上下课时间
      h += '<div style="display:flex; flex-direction:column; align-items:center; justify-content:center; font-size:13px; font-weight:700; color:var(--ink-light); line-height:1.2;">';
      h += '<span>'+(si+1)+'</span>';
      h += '<span style="font-size:8px; font-weight:400; color:var(--ink-light); margin-top:2px;">'+EMPTY_TIMES[si][0]+'<br>'+EMPTY_TIMES[si][1]+'</span>';
      h += '</div>';
      row.forEach(function(free, di) {
        var n = free.length;
        var isToday = (di+1)===todayDow;
        if (n > 0) {
          h += '<div onclick="showEmptyDetail(\''+bd.building+'\','+di+','+si+')" style="border-radius:10px; padding:10px 4px; text-align:center; cursor:pointer; min-height:48px; display:flex; flex-direction:column; align-items:center; justify-content:center; background:'+(isToday?'color-mix(in srgb, var(--accent) 15%, transparent)':'color-mix(in srgb, var(--accent) 7%, transparent)')+';">';
          h += '<b style="font-size:17px; color:var(--accent); line-height:1.1;">'+n+'</b>';
          h += '<div style="font-size:9px; color:var(--ink-light); margin-top:2px;">间空</div>';
          h += '</div>';
        } else {
          h += '<div style="border-radius:10px; min-height:48px; background:transparent;"></div>';
        }
      });
    });
    h += '</div></div>';
  }
  h += '</div>';
  el.innerHTML = h;
  // 弹窗容器
  if (!document.getElementById('emptyModal')) {
    var m = document.createElement('div');
    m.id = 'emptyModal';
    m.style.cssText = 'display:none; position:fixed; top:0; left:0; right:0; bottom:0; z-index:9999; background:rgba(0,0,0,.4);';
    m.onclick = function(e){ if(e.target===m) m.style.display='none'; };
    m.innerHTML = '<div style="position:absolute; bottom:0; left:0; right:0; max-height:70vh; overflow-y:auto; background:var(--sheet-bg); border-radius:16px 16px 0 0; padding:16px; box-sizing:border-box; border-top:1px solid var(--line);;"></div>';
    document.body.appendChild(m);
  }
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
    var ew = parseInt((typeof S !== 'undefined' && S.emptyWeek) || (data && data.week) || currentWeek(), 10) || currentWeek();
    var wt = document.getElementById('tbWeekText');
    if (wt) wt.textContent = '第 ' + ew + ' 周';
    var wr = document.getElementById('tbWeekRow');
    if (wr) wr.classList.toggle('other-week', ew !== currentWeek());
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
  if (el && !el.innerHTML.trim()) {
    el.innerHTML = emptyStateHtml('暂无数据', '点右上角的刷新再试一次。', 'doc');
  }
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
  ghost.style.cssText = 'position:absolute;inset:0;display:none;pointer-events:none;overflow:hidden;z-index:2';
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
      ghost.innerHTML = w < 1 ? '<div class="demo-empty">已经是第1周</div>' : buildSchedulePane(adjacent.cached ? adjacent.cached.data : {courses:[]}, w, true, !adjacent.cached);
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
  el.addEventListener('touchcancel', reset, {passive:true});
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
  pop.style.display = 'block'; document.getElementById('weekPickerMask').style.display = 'block';
  document.getElementById('weekPickerMask').onclick = closeWeekPicker;
}
function pickWeek(w) {
  closeWeekPicker();
  var t = (typeof S !== 'undefined' && (S.lastType || S.queryType)) || '';
  if (t === 'empty') {
    /* 空教室按周重新拉取，交互与课表一致 */
    S.emptyWeek = w;
    try { document.getElementById('queryWeek').value = String(w); } catch (e) {}
    scheduleTip('正在查询第 ' + w + ' 周空教室');
    runQuery(true);
    return true;
  }
  return switchScheduleWeek(w);
}

/* ============ 空教室的周次面板（复用同一套样式）============ */
function showEmptyWeekPicker() {
  var pop = document.getElementById('weekPicker');
  var selected = parseInt((typeof S !== 'undefined' && S.emptyWeek) || currentWeek(), 10) || currentWeek();
  var now = currentWeek(), total = semesterWeekCount();
  var h = '<div class="demo-week-head"><strong>查看第几周</strong><button class="demo-week-close" onclick="closeWeekPicker()">关闭</button></div><div class="demo-weeks">';
  for (var w = 1; w <= Math.max(total, selected, now); w++) {
    var cls = w === selected ? ' selected' : (w === now ? ' current' : '');
    h += '<button class="demo-week' + cls + '" onclick="pickWeek(' + w + ')">' + (w === now && w !== selected ? '本周' : w) + '</button>';
  }
  pop.innerHTML = h + '</div>';
  pop.style.display = 'block';
  document.getElementById('weekPickerMask').style.display = 'block';
  document.getElementById('weekPickerMask').onclick = closeWeekPicker;
}

/* ============ 学期面板 ============ */
function showSemesterPicker() {
  var pop = document.getElementById('semesterPicker');
  var mask = document.getElementById('semesterPickerMask');
  var sel = selectedSemester();
  pop.innerHTML = '<div class="demo-week-head"><strong>选择学期</strong><button class="demo-week-close" onclick="closeSemesterPicker()">关闭</button></div>'
    + '<div class="demo-sems" id="semList"><div style="grid-column:1/-1; text-align:center; padding:18px 0; color:#888; font-size:13px;">正在读取学期列表…</div></div>';
  pop.style.display = 'block'; mask.style.display = 'block';
  mask.onclick = closeSemesterPicker;
  fetchSemesterList(function (list) {
    var box = document.getElementById('semList');
    if (!box) return;
    var h = '';
    list.forEach(function (it) {
      var on = it.v === sel;
      h += '<button class="demo-sem' + (on ? ' selected' : '') + '" data-sem="' + it.v + '" onclick="pickSemester(\'' + it.v + '\')">'
        + '<span>' + it.label + '</span>'
        + '<span class="sub">' + it.v + '</span></button>';
    });
    box.innerHTML = h;
  });
}
function closeSemesterPicker() {
  var pop = document.getElementById('semesterPicker');
  var mask = document.getElementById('semesterPickerMask');
  if (pop) pop.style.display = 'none';
  if (mask) mask.style.display = 'none';
}
function pickSemester(v) {
  if (!/^\d{4}-\d{4}-\d{1,2}$/.test(v)) return;
  closeSemesterPicker();
  S.semester = v;
  try { localStorage.setItem('jwxt_sem_sel', v); } catch (e) {}
  var sel = document.getElementById('querySemester');
  if (sel) {
    var has = false;
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === v) has = true;
    if (!has) { var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); }
    sel.value = v;
  }
  /* 切到别的学期先补齐该学期的校历（第1周周一 / 总周数），周次才有意义 */
  ensureSemesterCal(v, function () {
    updateSemesterText();
    /* 校历全局要跟着换，否则 weekMonday()/周次文案仍按原学期算 */
    try { SEMESTER_START = new Date(semesterStartDate() + 'T00:00:00'); } catch (e) {}
    if (S.loggedIn) {
      var firstWeek = (v === currentSemester()) ? currentWeek() : 1;
      document.getElementById('queryWeek').value = String(firstWeek);
      scheduleTip('已切换到 ' + semesterLabel(v));
      runQuery(true);
    } else {
      /* 未登录也要跟着换学期：以前这里只弹一句提示，结果屏幕上还挂着上一个学期的表，
         看起来像「切了学期没反应」。现在照常重跑一次 —— 有该学期缓存就画缓存，
         没有就画空壳。日志提示保留，让用户知道当前是离线状态。 */
      scheduleTip('已切换到 ' + semesterLabel(v) + '，登录后可查询');
      try {
        var _rc = document.getElementById('resultContent');
        if (_rc && _rc.children.length) setTimeout(function () { runQuery(false); }, 0);
      } catch (e) {}
    }
  });
}
function updateSemesterText() {
  var el = document.getElementById('tbSemText');
  if (el) el.textContent = semesterLongLabel(selectedSemester());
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
      meta = { t: 'course', name: nm, week: wk, sem: sem };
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
async function openOfficialPage() {
  var url = officialUrl();
  var mode = openMode();
  if (mode === 'browser') {
    try { if (window.Android && Android.openBrowser) { Android.openBrowser(url); return; } } catch (e) {}
    try { window.open(url, '_blank'); } catch (e) {}
    return;
  }
  var logged = !!(typeof S !== 'undefined' && S.loggedIn);
  try { if (!logged) logged = localStorage.getItem('jwxt_login') === '1'; } catch (e) {}
  // 本地记录的登录态可能已经过期，先用真会话探一下目标页
  if (logged) {
    try {
      if (window.Android && Android.httpRequest) {
        var probe = '';
        try { probe = await netFetch('GET', url, ''); } catch (e) {}
        if (typeof probe === 'string' && probe.length > 0 && looksLikeLoginPage(probe)) {
          logged = false;
          S.loggedIn = false;
          try { localStorage.removeItem('jwxt_login'); } catch (e) {}
        }
      }
    } catch (e) {}
  }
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
  var list = (scope === 'grid') ? (S.gridCourses || []) : (S.lastCourses || []);
  var c = list[idx];
  if (!c) return;
  S.detailIdx = idx;
  /* 复制按钮直接读这个对象：网格下标来自按周过滤数组、列表下标来自全量数组，
     共用一个下标去查另一份数组必然串位（复制全部复制到别的课就是这里）。 */
  S.detailCourse = c;
  /* 课程名本身也能点：跳到这门课的课程课表。长按同样是复制。 */
  var h = '<div style="text-align:center; margin-bottom:14px;"><button type="button" class="dt-name" data-k="course" data-v="'+esc(c.name||'')+'" aria-label="查「'+esc(c.name||'')+'」的课程课表"><span>'+esc(c.name||'')+'</span><i>查课表</i></button>';
  if (c.periodLabel) h += '<div class="mono" style="color:var(--pink-deep); margin-top:6px; font-size:12px; white-space:pre-line;">'+esc(c.periodLabel)+'</div>';
  h += '</div>';
  h += '<div style="display:flex; gap:8px; margin-bottom:14px;">';
  h += '<button class="small" style="flex:1;" onclick="copyCourseInfo(false)">复制教室</button>';
  h += '<button class="small outline" style="flex:1;" onclick="copyCourseInfo(true)">复制全部</button>';
  h += '</div>';
  h += '<div class="dt-grid">';
  // 解析节次信息
  var sp = courseSpan(c);
  var wdTxt = c.weekdayName || c.weekday_name ||
              (c.weekday ? '星期' + ['一','二','三','四','五','六','日'][Number(c.weekday) - 1] : '');
  var fields = [
    ['teacher', '教师', teacherWithTitle(c)],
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
  h += '</div>';
  h += '<div class="dt-hint">长按任意一项复制 · 点课程名 / 教师 / 教室 / 班级直接查它的课表</div>';
  // 分段授课：不同周由不同教师授课时，逐段列出教师与教室
  if (c.teacherPlan && c.teacherPlan.length) {
    c.teacherPlan = c.teacherPlan.slice().sort(function (a, b) {
      var pa = parseInt(String(a.weeks || '').split(/[,\-，]/)[0], 10) || 99;
      var pb = parseInt(String(b.weeks || '').split(/[,\-，]/)[0], 10) || 99;
      return pa - pb;
    });
    h += '<div class="dt-segs"><div class="dt-segs-h">分段授课</div>';
    c.teacherPlan.forEach(function (pl) {
      h += '<div class="dt-seg"><div class="dt-seg-t">' + esc(pl.teacher || '') + '</div>';
      h += '<div class="dt-seg-s">' + esc('第' + (pl.weeks || '') + '周' + (pl.room ? ' · ' + pl.room : '')) + '</div>';
      h += '</div>';
    });
    h += '</div>';
  }
  document.getElementById('detailBody').innerHTML = h;
  document.getElementById('detailOverlay').style.display = 'block';
  document.getElementById('detailSection').classList.remove('hidden');
  document.getElementById('detailSection').style.display = 'flex';
  try { ensureDetailResize(); } catch (e) {}
  try { bindDetailFields(); } catch (e) {}
}

/* ==== 空教室结果页手势：左右切教学楼，上下切周次 ====
   只接管「空教室」结果页（body.empty-result）。纵向手势有个前提：
   内容本身没超出屏幕才切周，超出一屏时让给正常滚动，否则会抢掉滚动。 */
function _emptyBuildings() { return (S.lastData && S.lastData.buildings) || []; }

function switchEmptyBuilding(dir) {
  var bs = _emptyBuildings();
  if (bs.length < 2) return false;
  var i = 0;
  for (var k = 0; k < bs.length; k++) { if (bs[k].building === S.emptyBuilding) { i = k; break; } }
  /* 循环：第一栋再往回滑到最后栋，最后一栋再往前滑回第一栋（V286） */
  var j = (i + dir + bs.length) % bs.length;
  if (j === i) return false;
  S.emptyBuilding = bs[j].building;
  renderResult('empty', S.lastData);
  return true;
}

function switchEmptyWeek(dir) {
  var cur = parseInt((S.lastData && S.lastData.week) || S.emptyWeek || currentWeek(), 10) || currentWeek();
  var next = cur + dir;
  if (next < 1 || next > semesterWeekCount()) return false;
  S.emptyWeek = next;
  var qw = document.getElementById('queryWeek'); if (qw) qw.value = String(next);
  var sem = selectedSemester();
  var ck = cacheKey('empty', { semester: sem, week: String(next) });
  var cached = getCache(ck);
  if (cached && cached.data && cached.data.buildings) {
    /* 这一周查过：直接换页，不发网络请求 */
    S.lastData = cached.data;
    renderResult('empty', cached.data);
  } else {
    runQuery(false);
  }
  scheduleTip('第 ' + next + ' 周');
  return true;
}

function emptySlideTarget() {
  var el = document.getElementById('resultContent');
  if (!el) return null;
  return el.querySelector('.empty-pane-inner') || el;
}
function initEmptySwipe() {
  var el = document.getElementById('resultContent');
  if (!el || el._emptySwipe) return;
  el._emptySwipe = true;
  var sx = 0, sy = 0, axis = null, active = false;
  var H_DIST = 52, V_DIST = 46;

  function scrollsV() { return (el.scrollHeight - el.clientHeight) > 6; }
  function axisLock(dx, dy) {
    if (axis) return axis;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return null;
    axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    if (axis === 'v' && scrollsV()) { active = false; return null; }
    return axis;
  }
  function pulse() {
    el.style.animation = 'none';
    /* 强制回流，让同一个动画能连续触发 */
    void el.offsetWidth;
    el.style.animation = 'emptyPaneIn .2s cubic-bezier(.22,.8,.3,1)';
  }

  el.addEventListener('touchstart', function (e) {
    if (!document.body.classList.contains('empty-result')) return;
    if (e.touches.length !== 1) return;
    var t = e.touches[0];
    sx = t.clientX; sy = t.clientY; axis = null; active = true;
  }, { passive: true });

  el.addEventListener('touchmove', function (e) {
    if (!active) return;
    var t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    var a = axisLock(dx, dy);
    if (!a) return;
    if (a === 'h') {
      var tgt = emptySlideTarget();
      if (!tgt) return;
      tgt.style.transition = 'none';
      tgt.style.transform = 'translateX(' + dx * 0.34 + 'px)';
      if (e.cancelable) e.preventDefault();
    } else if (a === 'v') {
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });

  el.addEventListener('touchend', function (e) {
    if (!active) return;
    active = false;
    var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    var tgt = emptySlideTarget();
    if (tgt) {
      tgt.style.transition = 'transform .24s cubic-bezier(.22,.8,.3,1)';
      tgt.style.transform = '';
    }
    if (axis === 'h' && Math.abs(dx) > H_DIST) {
      if (switchEmptyBuilding(dx < 0 ? 1 : -1)) pulse();
    } else if (axis === 'v' && Math.abs(dy) > V_DIST) {
      if (switchEmptyWeek(dy < 0 ? 1 : -1)) pulse();
    }
    axis = null;
  }, { passive: true });
}
