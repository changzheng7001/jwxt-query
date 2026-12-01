/* CICP 空教室 · 全部逻辑
   一个文件装完：登录、请求、解析、缓存、渲染、手势、设置。
   刻意不做的事：课表、成绩、教师名单、通知、应用内开官网。
   这些全在主版「CICP 教务查询」里，这个包只负责查空教室。 */
(function () {
  'use strict';

  var BASE = 'https://jwxt.cicp.edu.cn';
  var KBJCMSID = '[REDACTED_JCMSID]';
  var CK = 'kwxt_empty_';
  var K_LOGIN = 'kwxt_login';
  var K_START = 'kwxt_sem_start';
  var K_WEEKS = 'kwxt_weeks';

  var SLOT_TIMES = [
    ['08:00', '08:45'], ['08:55', '09:40'], ['10:00', '10:45'],
    ['10:55', '11:40'], ['14:30', '15:15'], ['15:25', '16:10'],
    ['16:20', '17:05'], ['17:15', '18:00'], ['19:00', '19:45'],
    ['19:55', '20:40'], ['20:50', '21:35'], ['21:45', '22:30']
  ];
  var DAYS = ['周一', '周二', '周三', '周四', '周五'];

  var S = { week: 1, building: '', data: null, logged: false };

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 小工具 ---------- */

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer = 0;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2000);
  }

  function hint(msg) { $('hint').innerHTML = msg; }

  /* ---------- 学期与周次 ---------- */

  function curSemester() {
    var now = new Date(), y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    return y + '-' + (y + 1) + '-' + (now.getMonth() >= 7 ? '1' : '2');
  }

  function defaultStart(sem) {
    var m = String(sem).match(/^(\d{4})-(\d{4})-(\d)/);
    if (!m) return '';
    var year = m[3] === '1' ? parseInt(m[1], 10) : parseInt(m[2], 10);
    var d = new Date(year, m[3] === '1' ? 8 : 2, 1);
    var wd = d.getDay();
    d.setDate(d.getDate() - (wd === 0 ? 6 : wd - 1));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function semStart() {
    var saved = '';
    try { saved = localStorage.getItem(K_START) || ''; } catch (e) {}
    return /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : defaultStart(curSemester());
  }

  function weekCount() {
    var n = 0;
    try { n = parseInt(localStorage.getItem(K_WEEKS) || '', 10); } catch (e) {}
    return n > 0 && n <= 30 ? n : 20;
  }

  function curWeek() {
    var start = new Date(semStart() + 'T00:00:00');
    var diff = Math.floor((Date.now() - start.getTime()) / 86400000);
    return Math.min(weekCount(), Math.max(1, Math.floor(diff / 7) + 1));
  }

  function todayDow() { var d = new Date().getDay(); return d === 0 ? 7 : d; }

  /* ---------- 网络与登录 ---------- */

  function http(method, path, body) {
    if (!window.Android || !Android.httpRequest) throw new Error('这个环境连不上教务系统，请在手机上打开');
    var res = Android.httpRequest(method, BASE + path, body || '');
    if (typeof res !== 'string') throw new Error('教务系统返回了无效响应');
    if (res.indexOf('ERROR:') === 0) throw new Error(res.slice(6) || '网络请求失败');
    return res;
  }

  /* 判定"这一页还是登录页"。只看真实的输入框元素与提示文字：
     整页 HTML 里随便出现 userAccount / userPassword 这类字眼很常见（脚本、页脚都可能有），
     以前按字符串匹配会把登录成功的首页误判成失败，于是明明密码对也报"学号或密码不对"。 */
  function looksLikeLogin(html) {
    if (typeof html !== 'string' || !html) return true;
    var doc = null;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) {}
    if (doc) {
      if (doc.querySelector('input[name="userAccount"],input[name="userPassword"],input[type="password"]')) return true;
      var text = ((doc.body && doc.body.textContent) || '').replace(/\s+/g, '');
      return /用户名或密码错误|密码错误|请登录|登录超时|重新登录/.test(text);
    }
    return /用户名或密码错误|密码错误/.test(html);
  }

  function encodePwd(acc, pwd, scode, sxh) {
    var code = acc + '%%%' + pwd, out = '', rem = scode;
    for (var i = 0; i < code.length; i++) {
      if (i < 20 && i < sxh.length) {
        var n = parseInt(sxh[i], 10) || 0;
        out += code[i] + rem.substring(0, n);
        rem = rem.substring(n);
      } else { out += code.substring(i); break; }
    }
    return out;
  }

  function login(acc, pwd) {
    acc = String(acc || '').trim();
    if (!acc || !pwd) throw new Error('账号或密码为空');
    var sess = http('GET', '/Logon.do?method=logon&flag=sess', '');
    if (sess.indexOf('#') < 0) throw new Error('获取登录密钥失败');
    var parts = sess.trim().split('#');
    var html = http('POST', '/Logon.do?method=logon',
      'userAccount=' + encodeURIComponent(acc) + '&userPassword=&encoded=' + encodeURIComponent(encodePwd(acc, pwd, parts[0], parts[1])));
    if (looksLikeLogin(html)) throw new Error('学号或密码不对');
    S.logged = true;
    try { localStorage.setItem(K_LOGIN, '1'); } catch (e) {}
    paintAccount();
    return true;
  }

  function silentCheck() {
    try {
      if (!window.Android || !Android.httpRequest) return false;
      if (localStorage.getItem(K_LOGIN) !== '1') return false;
      var h = http('GET', '/jsxsd/framework/mainV_index.jsp', '');
      if (h.length < 500 || looksLikeLogin(h)) return false;
      S.logged = true;
      paintAccount();
      return true;
    } catch (e) { return false; }
  }

  function askLogin() {
    if (window.Android && Android.showNativeLogin) { try { Android.showNativeLogin(); return; } catch (e) {} }
    toast('当前环境没有系统登录框，请在手机上打开本应用');
  }

  function logout() {
    S.logged = false;
    try { localStorage.removeItem(K_LOGIN); } catch (e) {}
    if (window.Android && Android.clearSession) { try { Android.clearSession(); } catch (e) {} }
    paintAccount();
    toast('已退出登录');
    load(S.week, true);
  }

  window.__nativeLogin = function (u, p) {
    try {
      login(u, p);
      /* 登录是在设置里点的：登录成功就把设置收起来，直接看空教室 */
      try { closeSheet('setSheet'); } catch (e) {}
      load(S.week, true);
    } catch (e) {
      toast('登录失败：' + e.message);
    }
  };

  /* ---------- 查询 ---------- */

  function parseMatrix(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var table = doc.querySelector('table');
    if (!table) return { rooms: [], error: '没找到课表矩阵' };
    var rows = table.querySelectorAll('tr');
    if (rows.length < 2) return { rooms: [], error: '课表是空的' };

    /* 第二行如果整行都是 0102 这种节次号，说明表头占了两行 */
    var start = 1;
    var probe = rows[1].querySelectorAll('td,th');
    if (probe.length > 2) {
      var allNum = true;
      for (var i = 1; i < probe.length; i++) {
        if (!/^\d{2,4}$/.test((probe[i].textContent || '').trim())) { allNum = false; break; }
      }
      if (allNum) start = 2;
    }

    var rooms = [];
    for (var ri = start; ri < rows.length; ri++) {
      var cells = rows[ri].querySelectorAll('td');
      if (!cells.length) continue;
      var name = (cells[0].textContent || '').replace(/\u00a0/g, ' ').trim();
      if (!name) continue;
      var busy = {};
      for (var ci = 1; ci < cells.length; ci++) {
        var txt = (cells[ci].textContent || '').replace(/\u00a0/g, ' ').trim();
        if (!txt) continue;
        var day = Math.floor((ci - 1) / 7);
        var slot = (ci - 1) % 7;
        if (day > 6) continue;
        if (!busy[day]) busy[day] = {};
        busy[day][slot] = 1;
      }
      rooms.push({ name: name, busy: busy });
    }
    return { rooms: rooms };
  }

  /* 0102→第1大节、0304→第2 … 1112→第6 */
  function slotOf(perIndex) { return perIndex < 5 ? perIndex + 1 : 6; }

  function buildBuildings(rooms) {
    function buildingOf(room) { var m = String(room).match(/^\s*(\d+)/); return m ? m[1] : ''; }
    function shortOf(room) { return String(room).split(/[(（]/)[0].trim(); }

    var byBuilding = {};
    rooms.forEach(function (r) {
      var b = buildingOf(r.name);
      if (!b) return;
      if (!byBuilding[b]) byBuilding[b] = {};
      byBuilding[b][shortOf(r.name)] = 1;
    });

    var occ = {};
    rooms.forEach(function (r) {
      var b = buildingOf(r.name);
      if (!b) return;
      var sn = shortOf(r.name);
      Object.keys(r.busy).forEach(function (dayIdx) {
        Object.keys(r.busy[dayIdx]).forEach(function (perIdx) {
          var day = parseInt(dayIdx, 10) + 1;
          var slot = slotOf(parseInt(perIdx, 10));
          if (day > 5) return;
          if (!occ[b]) occ[b] = {};
          if (!occ[b][day]) occ[b][day] = {};
          if (!occ[b][day][slot]) occ[b][day][slot] = {};
          occ[b][day][slot][sn] = 1;
        });
      });
    });

    var out = [];
    Object.keys(byBuilding).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); }).forEach(function (b) {
      var all = Object.keys(byBuilding[b]).sort();
      var grid = [];
      for (var slot = 1; slot <= 6; slot++) {
        var row = [];
        for (var day = 1; day <= 5; day++) {
          var taken = (occ[b] && occ[b][day] && occ[b][day][slot]) || {};
          row.push(all.filter(function (sn) { return !taken[sn]; }));
        }
        grid.push(row);
      }
      out.push({ building: b, label: b + '教', rooms: all, grid: grid });
    });
    return out;
  }

  function fetchEmpty(week) {
    var body = 'xnxqh=' + curSemester() + '&kbjcmsid=' + KBJCMSID +
      '&skyx=&xqid=1&jzwid=&jxlvalue=&skjsid=&skjs=&jsid=&zc1=' + week + '&zc2=' + week + '&jc1=&jc2=';
    var html = http('POST', '/jsxsd/kbcx/kbxx_classroom_ifr', body);
    var m = parseMatrix(html);
    if (m.error) throw new Error(m.error);
    if (!m.rooms.length) throw new Error('这一周没有查到教室数据');
    return { week: week, buildings: buildBuildings(m.rooms) };
  }

  /* ---------- 缓存 ---------- */

  function cacheKey(week) { return CK + curSemester() + '_w' + week; }

  function readCache(week) {
    try {
      var item = JSON.parse(localStorage.getItem(cacheKey(week)) || 'null');
      if (item && item.data && item.data.buildings) return item.data;
    } catch (e) {}
    return null;
  }

  function writeCache(data) {
    try { localStorage.setItem(cacheKey(data.week), JSON.stringify({ t: Date.now(), data: data })); } catch (e) {}
    paintCacheCount();
  }

  function cacheCount() {
    var n = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(CK) === 0) n++;
      }
    } catch (e) {}
    return n;
  }

  function clearCache() {
    try {
      var ks = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(CK) === 0) ks.push(k);
      }
      ks.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    paintCacheCount();
    toast('缓存已清空');
  }

  /* ---------- 渲染 ---------- */

  function renderBuildings() {
    var bs = (S.data && S.data.buildings) || [];
    var el = $('buildings');
    el.innerHTML = bs.map(function (b) {
      return '<button type="button" class="' + (b.building === S.building ? 'on' : '') + '" data-b="' + esc(b.building) + '">' + esc(b.label) + '</button>';
    }).join('');
  }

  function currentBuilding() {
    var bs = (S.data && S.data.buildings) || [];
    for (var i = 0; i < bs.length; i++) { if (bs[i].building === S.building) return bs[i]; }
    return bs[0] || null;
  }

  function renderGrid() {
    var b = currentBuilding();
    var el = $('grid');
    if (!b) {
      el.innerHTML = '<div class="card-empty"><strong>还没有数据</strong>' +
        (S.logged ? '点右上角刷新查一次这一周的空教室。' : '登录后点右上角刷新，就能看到这一周哪间教室空着。') +
        '</div>';
      return;
    }
    var dow = todayDow();
    var h = '<div class="grid">';
    h += '<div></div>';
    for (var d = 1; d <= 5; d++) {
      h += '<div class="hd' + (d === dow ? ' today' : '') + '"><b>' + DAYS[d - 1] + '</b></div>';
    }
    for (var s = 0; s < 6; s++) {
      h += '<div class="hr"><span>' + (s + 1) + '</span><small>' + SLOT_TIMES[s * 2][0] + '<br>' + SLOT_TIMES[s * 2 + 1][1] + '</small></div>';
      for (var dd = 1; dd <= 5; dd++) {
        var free = b.grid[s][dd - 1] || [];
        if (free.length) {
          h += '<div class="cell' + (dd === dow ? ' today' : '') + '" data-d="' + dd + '" data-s="' + s + '">' +
            '<b>' + free.length + '</b><span>间空</span></div>';
        } else {
          h += '<div class="cell none"></div>';
        }
      }
    }
    h += '</div>';
    el.innerHTML = h;

    hint('第 ' + S.week + ' 周 · 周一至周五 · 点格子看具体教室' +
      (S.week !== curWeek() ? ' · <b style="color:var(--accent)">不是本周</b>' : ''));
  }

  function paint() {
    renderBuildings();
    renderGrid();
    $('weekText').textContent = '第 ' + S.week + ' 周';
    $('weekBtn').classList.toggle('other', S.week !== curWeek());
  }

  function paintAccount() {
    var t = $('accText'), b = $('accBtn');
    if (t) t.textContent = S.logged ? '已登录' : '未登录，只看已缓存的数据';
    if (b) {
      b.textContent = S.logged ? '退出' : '登录';
      /* 主按钮底是砖红实心，退出改成描边款；两个类必须互斥，否则红底红字看不见 */
      b.classList.toggle('primary', !S.logged);
      b.classList.toggle('danger', !!S.logged);
    }
  }

  function paintCacheCount() { var el = $('cacheCount'); if (el) el.textContent = cacheCount(); }

  /* ---------- 手势：横切楼、竖切周 ---------- */

  function initSwipe() {
    var el = $('grid');
    var sx = 0, sy = 0, axis = '', on = false;

    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      sx = t.clientX; sy = t.clientY; axis = ''; on = true;
    }, { passive: true });

    el.addEventListener('touchmove', function (e) {
      if (!on || axis) return;
      var t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      if (axis === 'h') {
        el.style.transition = 'none';
        el.style.transform = 'translateX(' + dx * 0.3 + 'px)';
      }
    }, { passive: true });

    el.addEventListener('touchend', function (e) {
      if (!on) return;
      on = false;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      el.style.transition = 'transform .22s cubic-bezier(.22,.8,.3,1)';
      el.style.transform = '';
      if (axis === 'h' && Math.abs(dx) > 48) stepBuilding(dx < 0 ? 1 : -1);
      else if (axis === 'v' && Math.abs(dy) > 46) stepWeek(dy < 0 ? 1 : -1);
      axis = '';
    }, { passive: true });
  }

  function stepBuilding(dir) {
    var bs = (S.data && S.data.buildings) || [];
    if (bs.length < 2) return;
    var i = 0;
    for (var k = 0; k < bs.length; k++) { if (bs[k].building === S.building) { i = k; break; } }
    var j = i + dir;
    if (j < 0 || j >= bs.length) { toast(dir < 0 ? '已经是第一栋' : '已经是最后一栋'); return; }
    S.building = bs[j].building;
    paint();
  }

  function stepWeek(dir) {
    var w = S.week + dir;
    if (w < 1 || w > weekCount()) { toast(w < 1 ? '已经是第 1 周' : '已经是最后一学期周'); return; }
    load(w, false);
  }

  /* ---------- 加载 ---------- */

  function load(week, force) {
    week = week || curWeek();
    S.week = week;
    var cached = force ? null : readCache(week);
    if (cached) {
      S.data = cached;
      if (!currentBuilding() || !S.data.buildings.some(function (b) { return b.building === S.building; })) {
        S.building = S.data.buildings[0].building;
      }
      paint();
      return;
    }
    if (!S.logged) {
      S.data = null;
      paint();
      /* 未登录不摆"还没有登录"的大卡片：只留一行浅色说明，登录入口在设置里 */
      $('grid').innerHTML = '<div class="blank-line">登录后在「设置」里就能看本周空教室</div>';
      hint('第 ' + week + ' 周 · 未登录');
      return;
    }
    hint('正在查询第 ' + week + ' 周…');
    $('grid').innerHTML = '<div class="card-empty">正在查询…</div>';
    setTimeout(function () {
      try {
        var data = fetchEmpty(week);
        writeCache(data);
        S.data = data;
        if (!S.data.buildings.some(function (b) { return b.building === S.building; })) S.building = S.data.buildings[0].building;
        paint();
      } catch (e) {
        var msg = String(e.message || e);
        if (/登录|会话|超时/i.test(msg)) {
          S.logged = false;
          paintAccount();
          hint('');
          $('grid').innerHTML = '<div class="card-empty"><strong>登录状态失效了</strong>重新登录一次就好。' +
            '<button type="button" id="loginInline">去登录</button></div>';
          var b = $('loginInline'); if (b) b.onclick = askLogin;
        } else {
          hint('');
          $('grid').innerHTML = '<div class="card-empty"><strong>查询失败</strong>' + esc(msg) +
            '<br><button type="button" id="retryInline">重试</button></div>';
          var r = $('retryInline'); if (r) r.onclick = function () { load(week, true); };
        }
      }
    }, 30);
  }

  /* ---------- 弹层 ---------- */

  function openSheet(id) { $(id).hidden = false; }
  function closeSheet(id) { $(id).hidden = true; }

  function showCell(day, slot) {
    var b = currentBuilding();
    if (!b) return;
    var rooms = b.grid[slot][day - 1] || [];
    $('sheetTitle').textContent = b.label + ' · ' + DAYS[day - 1] + ' · 第' + (slot * 2 + 1) + '-' + (slot * 2 + 2) + '节';
    $('sheetBody').innerHTML = rooms.length
      ? '<div class="room-list">' + rooms.map(function (r) { return '<button type="button">' + esc(r) + '</button>'; }).join('') + '</div>'
      : '<div class="room-list"><span class="none">这个时段没有空教室</span></div>';
    openSheet('sheet');
  }

  function openWeekSheet() {
    var total = weekCount(), now = curWeek();
    var h = '';
    for (var w = 1; w <= total; w++) {
      var cls = w === S.week ? 'on' : (w === now ? 'now' : '');
      h += '<button type="button" class="' + cls + '" data-w="' + w + '">第' + w + '周</button>';
    }
    $('weekList').innerHTML = h;
    openSheet('weekSheet');
  }

  /* ---------- 绑定 ---------- */

  function bind() {
    $('weekBtn').onclick = openWeekSheet;
    $('weekClose').onclick = function () { closeSheet('weekSheet'); };
    $('weekList').onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      closeSheet('weekSheet');
      load(parseInt(b.dataset.w, 10), false);
    };

    $('buildings').onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      S.building = b.dataset.b;
      paint();
    };

    $('grid').onclick = function (e) {
      var c = e.target.closest('.cell');
      if (!c || !c.dataset.d) return;
      showCell(parseInt(c.dataset.d, 10), parseInt(c.dataset.s, 10));
    };

    $('sheetClose').onclick = function () { closeSheet('sheet'); };
    ['sheet', 'weekSheet', 'setSheet'].forEach(function (id) {
      $(id).addEventListener('click', function (e) { if (e.target === $(id)) closeSheet(id); });
    });

    $('refreshBtn').onclick = function () { load(S.week, true); };

    $('setBtn').onclick = function () {
      $('semStart').value = semStart();
      paintAccount();
      paintCacheCount();
      openSheet('setSheet');
    };
    $('setClose').onclick = function () { closeSheet('setSheet'); };

    $('accBtn').onclick = function () { if (S.logged) logout(); else askLogin(); };

    $('semStart').onchange = function () {
      var v = this.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
      try { localStorage.setItem(K_START, v); } catch (e) {}
      S.week = curWeek();
      load(S.week, false);
      toast('校历已更新，按第 ' + S.week + ' 周显示');
    };

    $('clearBtn').onclick = clearCache;

    $('siteBtn').onclick = function () {
      var url = BASE + '/jsxsd/kbcx/kbxx_classroom';
      if (window.Android && Android.openBrowser) { try { Android.openBrowser(url); return; } catch (e) {} }
      window.open(url, '_blank');
    };

    document.addEventListener('visibilitychange', function () { if (!document.hidden) paintCacheCount(); });
  }

  /* ---------- 启动 ---------- */

  function boot() {
    bind();
    initSwipe();

    var week = curWeek();
    S.week = week;

    var cached = readCache(week);
    if (cached) {
      S.data = cached;
      S.building = cached.buildings[0].building;
    }

    /* WebView 里 env(safe-area-inset-top) 基本取不到，状态栏按安卓给的真实高度留出来 */
    try {
      if (window.Android && Android.getStatusBarHeight) {
        var sbPx = parseInt(Android.getStatusBarHeight(), 10) || 0;
        var dpr = window.devicePixelRatio || 1;
        var sbDp = Math.round(sbPx / dpr);
        if (!(sbDp > 0)) sbDp = 28;
        document.documentElement.style.setProperty('--sb', sbDp + 'px');
      }
    } catch (e) {}

    silentCheck();
    paint();
    if (!cached) load(week, false);

    /* 未登录又没缓存：主界面没什么可看，直接进设置——那里能登录 */
    if (!S.logged && !cached) {
      setTimeout(function () {
        try { openSheet('setSheet'); } catch (e) {}
        toast('先在设置里登录，登录后就能看空教室');
      }, 420);
    }

    setTimeout(function () {
      $('splash').classList.add('gone');
      setTimeout(function () { var s = $('splash'); if (s && s.parentNode) s.parentNode.removeChild(s); }, 500);
    }, 260);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
