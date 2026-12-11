/* ===== 02-state ===== 原 index.html 内联脚本第 808-1121 行（顺序分片，逻辑未改） */
function setStyleMode() {
  document.documentElement.removeAttribute('data-style');
  try {localStorage.removeItem('jwxt_style');}catch(e){}
}
function restoreTheme() {
  var preference='system';try {preference=localStorage.getItem('jwxt_theme')||'system';}catch(e){}
  setThemeMode(preference);setStyleMode('glass');applySkin();
}

// ==== 底部导航 & 设置面板 ====
function showTab(which, skipHistory) {
  /* #9：tab 只有两个合法值，写错/传 undefined 直接抛错而不是静默画错页 */
  if (which !== 'main' && which !== 'settings') throw new Error('非法设置页状态: ' + which);
  var settings=which==='settings';
  /* 只压一条 history 记录、不再把 #settings 写进 URL：
     WebView 会保存上次的 URL，带 #settings 时下次冷启动会一进来就落到设置页
     （用户反馈“打开直接进设置页、返回又退回桌面”的根因就在这里）。 */
  if (settings && !skipHistory) { try { if (!history.state || !history.state.jwxtSettings) history.pushState({ jwxtSettings: 1 }, ''); } catch (e) {} }
  document.getElementById('settingsSection').classList.toggle('hidden',!settings);
  document.body.classList.toggle('show-settings',settings);
  document.getElementById('main').inert=settings;
  document.getElementById('mainTopbar').inert=settings;
  /* 设置磁贴：进了设置页就变成「首页」，点一下直接回课表，不再只能靠系统返回键 */
  var _st=document.getElementById('settingsTile');
  if(_st){var _tab=_st.querySelector('.fd-tab');if(_tab)_tab.textContent=settings?'首页':'设置';_st.setAttribute('aria-label',settings?'返回首页':'设置');}
  if(settings){
    /* 进设置前把展开的浮层全部收回，再按设置页重新排一遍：右侧磁贴保留、位置不重叠 */
    Array.prototype.forEach.call(document.querySelectorAll('.edge-tile'),function(el){
      el.classList.remove('open','panel-lift');
      var c=el.querySelector('.card');if(c)c.style.display='';
    });
    layoutOpenFloats(true);
  }
  document.querySelectorAll('#bottomNav .nav-item').forEach(function(n){n.classList.toggle('active',n.dataset.tab===which);n.setAttribute('aria-current',n.dataset.tab===which?'page':'false');});
  if(settings)refreshSettingsCache();else layoutOpenFloats();
}
/* 设置磁贴的唯一入口：在设置页里点它就是回首页 */
function onSettingsTabTap() {
  if (document.body.classList.contains('show-settings')) { showTab('main'); return; }
  openSettingsTile();
}
// 底部导航：手指拖动玻璃层滑动，划过图标时图标折射扭曲，松手落定
(function initNavDrag() {
  var nav = document.getElementById('bottomNav');
  if (!nav) return;
  var slide = nav.querySelector('.glass-slide');
  var items = Array.prototype.slice.call(nav.querySelectorAll('.nav-item'));
  if (!slide || !items.length) return;
  var W = 70;
  function positionSlideTo(el, instant) {
    var b = el.getBoundingClientRect();
    var r = nav.getBoundingClientRect();
    W = b.width;
    if (instant) slide.style.transition = 'none';
    slide.style.left = (b.left - r.left) + 'px';
    slide.style.width = W + 'px';
    if (instant) { void slide.offsetWidth; slide.style.transition = ''; }
  }
  function snapToActive() {
    var a = nav.querySelector('.nav-item.active') || items[0];
    positionSlideTo(a, false);
  }
  snapToActive();
  function hit(x) {
    for (var i = 0; i < items.length; i++) {
      var b = items[i].getBoundingClientRect();
      if (x >= b.left && x <= b.right) return items[i];
    }
    return null;
  }
  function refractAll(x) {
    var cur = hit(x);
    items.forEach(function(n){ n.classList.toggle('refract', n === cur); });
  }
  var dragging = false;
  nav.addEventListener('touchstart', function(){ dragging = true; }, {passive:true});
  nav.addEventListener('touchmove', function(e){
    if (!dragging || !e.touches[0]) return;
    var r = nav.getBoundingClientRect();
    var x = e.touches[0].clientX;
    var half = nav.querySelector('.nav-item').getBoundingClientRect().width / 2;
    slide.style.transition = 'none';
    slide.style.left = (x - r.left - half) + 'px';
    slide.style.width = W + 'px';
    refractAll(x);
  }, {passive:true});
  nav.addEventListener('touchend', function(e){
    if (!dragging) return; dragging = false;
    var x = e.changedTouches[0].clientX;
    var it = hit(x);
    if (!it) {
      // 超出导航栏时弹到最近的图标（而不是弹回原图标）
      var bestD = 1e9;
      for (var i = 0; i < items.length; i++) {
        var b = items[i].getBoundingClientRect();
        var cx = b.left + b.width / 2;
        var d = Math.abs(cx - x);
        if (d < bestD) { bestD = d; it = items[i]; }
      }
    }
    items.forEach(function(n){ n.classList.remove('refract'); });
    slide.style.transition = '';
    if (it) { showTab(it.dataset.tab); snapToActive(); }
    else snapToActive();
  }, {passive:true});
  nav.addEventListener('touchcancel', function(){
    dragging = false; items.forEach(function(n){ n.classList.remove('refract'); });
    slide.style.transition = ''; snapToActive();
  }, {passive:true});
})();
function positionBottomNavGlass(instant) {
  var nav = document.getElementById('bottomNav');
  if (!nav) return;
  var slide = nav.querySelector('.glass-slide'), active = nav.querySelector('.nav-item.active');
  if (!slide || !active) return;
  var button = active.getBoundingClientRect(), dock = nav.getBoundingClientRect();
  if (instant) slide.style.transition = 'none';
  slide.style.left = (button.left - dock.left) + 'px';
  slide.style.width = button.width + 'px';
  if (instant) { void slide.offsetWidth; slide.style.transition = ''; }
}
window.addEventListener('resize', function(){ positionBottomNavGlass(true); });
function toggleNotify() {
  const sw = document.getElementById('notifySwitch');
  if (!sw) return;
  const on = !sw.classList.contains('on');
  sw.classList.toggle('on', on);
  try { localStorage.setItem('jwxt_notify_on', on ? '1' : '0'); } catch(e) {}
}
function testNotify() {
  try {
    if (!(window.Android && Android.showNotification)) { alert('当前环境不支持系统通知（非WebView）'); return; }
    const ok = Android.showNotification('CICP教务提醒', '这是测试常驻通知。若能看到说明通知正常；若看不到，请在系统设置中手动开启通知。', true);
    if (ok) alert('已发送常驻通知，请看通知栏。若仍未显示，请在系统设置→通知→应用通知 手动开启。');
    else alert('通知未发出。请在 系统设置→通知→应用通知 手动开启后重试。');
  } catch(e) { alert('通知异常: ' + e.message); }
}
function openRepo() { try { if (window.Android && Android.openBrowser) Android.openBrowser('https://github.com/changzheng7001/jwxt-query'); } catch(e) {} }
/* 兼容旧调用名：一律走同一个刷新出口，避免两处显示不同源 */
function refreshSettingsCache() {
  if (typeof refreshCacheList === 'function') { refreshCacheList(); return; }
  const c = document.getElementById('cacheCount2');
  if (!c) return;
  var info=cacheInventory(localStorage,activeAccountScope());
  c.textContent = info.total + ' 份';
  var summary=document.getElementById('settingsCacheSummary');if(summary)summary.innerHTML=renderCacheInventory(info);
}

/* ============ 网络层 ============
 * 同步接口 Android.httpRequest 会让 WebView 主线程卡在请求上（页面假死、动画掉帧、
 * 点击没反应）。查询一律走 requestAsync：原生在后台线程跑，完成后回调
 * __netDone(id, err, data)。原生侧没有 requestAsync 时（旧包/浏览器预览）
 * 退回同步接口，行为与以前一致。 */
var _NET_SEQ = 0, _NET_WAIT = Object.create(null), _NET_TIMEOUT = 30000;

window.__netDone = function (id, err, data) {
  var w = _NET_WAIT[id];
  if (!w) return;
  delete _NET_WAIT[id];
  try { clearTimeout(w.timer); } catch (e) {}
  if (err) w.reject(new Error(err)); else w.resolve(data);
};

/* ===== 名录专用取数：整份 HTML 不进主线程 =====
   原生 requestListAsync 在 Java 线程池里下载并扫完标签，只回几百个名字（约 10KB）。
   实测（Chromium CPU×4）光是把 3MB 字符串接进主线程就要 110ms 左右，
   真机走 evaluateJavascript 的字符串字面量只会更贵，所以这一下必须省掉。
   老包没有这个接口、或原生扫不出来（SCAN_FALLBACK）时，当次退回 netFetch 全量解析。 */
var _LIST_WAIT = Object.create(null);
window.__listDone = function (id, err, payload) {
  var w = _LIST_WAIT[id];
  if (!w) return;
  delete _LIST_WAIT[id];
  try { clearTimeout(w.timer); } catch (e) {}
  if (err && err !== 'SCAN_FALLBACK') { w.reject(new Error(err)); return; }
  if (err === 'SCAN_FALLBACK' || !payload) { w.resolve(null); return; }   /* null = 请走老路径 */
  w.resolve(payload);
};

/* 返回 {scan} 或 {html}：scan 是后台扫好的名字原料，html 是退回老路径时的整份页面 */
function netListFetch(method, p, body, type) {
  var url = /^https?:/i.test(p) ? p : BASE + p;
  if (!window.Android || !Android.requestListAsync) {
    return netFetch(method, p, body).then(function (html) { return { html: html }; });
  }
  return new Promise(function (resolve, reject) {
    var id = 'L' + (++_NET_SEQ);
    var timer = setTimeout(function () {
      if (_LIST_WAIT[id]) { delete _LIST_WAIT[id]; reject(new Error('网络请求超时')); }
    }, _NET_TIMEOUT);
    _LIST_WAIT[id] = { resolve: resolve, reject: reject, timer: timer };
    try {
      Android.requestListAsync(id, method, url, body || '');
    } catch (e) {
      delete _LIST_WAIT[id];
      clearTimeout(timer);
      reject(e);
    }
  }).then(function (payload) {
    if (payload === null) return netFetch(method, p, body).then(function (html) { return { html: html }; });
    return { scan: payload };
  }).catch(function () {
    /* 名录通道任何异常都不让功能断掉：退回整份 HTML 的老路径 */
    return netFetch(method, p, body).then(function (html) { return { html: html }; });
  });
}

/* 统一的名录解析入口：后台扫过就只补语义，否则整份解析 */
function netList(method, p, body, type) {
  return netListFetch(method, p, body, type).then(function (r) {
    if (r.scan) {
      var out = parseListFromScan(r.scan, type);
      if (out) return out;
      return netFetch(method, p, body).then(function (html) { return parseList(html, type); });
    }
    return parseList(r.html, type);
  });
}

/* 教务系统会话失效时不会给 401/302，而是 HTTP 200 直接回登录页（实测约 19KB，
   含 name="userAccount"）；正常的课表/名录页都是几百 KB 到几 MB。
   所以只在小响应上做特征匹配，绝不 DOMParser 整页（3MB 解析一次要 190ms）。 */
function looksLikeAuthPage(body, url) {
  if (typeof body !== 'string') return false;
  if (/Logon\.do/i.test(url || '')) return false;
  if (body.length > 80000) return false;
  return /name="userAccount"|name=userAccount|userPassword/.test(body);
}

/* 静默重登：全局只跑一份，避免并发请求把登录接口打爆 */
var _RELOGIN = null;
var _RELOGIN_FAIL_AT = 0;   /* 上次静默重登失败的时刻 */
function reloginSilently() {
  if (_RELOGIN) return _RELOGIN;
  var sc = readSavedCreds();
  if (!rememberPwdOn() || !sc.account || !sc.password) return Promise.resolve(false);
  /* 失败后冷却 60 秒：密码改过时如果每次请求都试一次登录，
     连续失败会被教务系统判成撞库并锁账号——宁可不登，也不能把号试死。 */
  if (_RELOGIN_FAIL_AT && Date.now() - _RELOGIN_FAIL_AT < 60000) return Promise.resolve(false);
  _RELOGIN = doLogin(sc.account, sc.password).then(function () {
    _RELOGIN_FAIL_AT = 0;
    return true;
  }).catch(function () {
    _RELOGIN_FAIL_AT = Date.now();
    return false;
  });
  _RELOGIN.then(function () { _RELOGIN = null; }, function () { _RELOGIN = null; });
  return _RELOGIN;
}

/* 拿到响应后统一过一道：是登录页就标记失效 → 静默重登 → 重放一次。
   _noAuthRetry=true 的请求（重登自身、重放）不再触发，防止递归。 */
function guardAuthResponse(body, url, method, reqBody, noAuthRetry) {
  if (noAuthRetry || !looksLikeAuthPage(body, url)) return Promise.resolve(body);
  S.loggedIn = false;
  try { localStorage.removeItem('jwxt_login'); } catch (e) {}
  try { refreshAccountUI(); } catch (e) {}
  return reloginSilently().then(function (ok) {
    if (!ok) {
      var err = new Error('登录状态已失效，请重新登录');
      err.auth = true;
      throw err;
    }
    return netFetch(method, url, reqBody, true);
  });
}

function netFetch(method, p, body, noAuthRetry) {
  var url = /^https?:/i.test(p) ? p : BASE + p;
  if (!window.Android || !Android.httpRequest) return Promise.reject(new Error('当前环境不支持教务系统网络请求'));
  if (Android.requestAsync) {
    return new Promise(function (resolve, reject) {
      var id = 'n' + (++_NET_SEQ);
      var timer = setTimeout(function () {
        if (_NET_WAIT[id]) { delete _NET_WAIT[id]; reject(new Error('网络请求超时')); }
      }, _NET_TIMEOUT);
      _NET_WAIT[id] = { resolve: resolve, reject: reject, timer: timer };
      try {
        Android.requestAsync(id, method, url, body || '');
      } catch (e) {
        /* 原生异步通道不可用（旧包 / Java 侧异常）：当次退回同步接口，保证能查到数据 */
        delete _NET_WAIT[id];
        clearTimeout(timer);
        try { resolve(Android.httpRequest(method, url, body || '')); }
        catch (e2) { reject(e2); }
      }
    }).then(function (d) {
      if (typeof d !== 'string') throw new Error('教务系统返回了无效响应');
      return guardAuthResponse(d, url, method, body, noAuthRetry);
    });
  }
  return new Promise(function (resolve, reject) {
    var result = Android.httpRequest(method, url, body || '');
    if (typeof result !== 'string') { reject(new Error('教务系统返回了无效响应')); return; }
    if (result.indexOf('ERROR:') === 0) { reject(new Error(result.substring(6) || '网络请求失败')); return; }
    resolve(guardAuthResponse(result, url, method, body, noAuthRetry));
  });
}
function netGet(p) { return netFetch('GET', p, ''); }
function netPost(p, body) { return netFetch('POST', p, body); }

/* 旧同步接口，只留给还没迁到 async 的冷路径；新代码不要用 */
function checkedHttpRequest(method, p, body) {
  if (!window.Android || !Android.httpRequest) throw new Error('当前环境不支持教务系统网络请求');
  var result = Android.httpRequest(method, BASE + p, body || '');
  if (typeof result !== 'string') throw new Error('教务系统返回了无效响应');
  if (result.indexOf('ERROR:') === 0) throw new Error(result.substring(6) || '网络请求失败');
  return result;
}
function httpGet(p) { return checkedHttpRequest('GET', p, ''); }
function httpPost(p, body) { return checkedHttpRequest('POST', p, body); }

/* ===== 登录口令编码（协议兼容，不是安全加密）=====
 * 来源：强智教务系统（jwxt.cicp.edu.cn）登录页前端 JS 的逆向复刻，2026-09 抓包核对。
 * 流程：先 GET /Logon.do?method=logon&flag=sess，服务端下发一个 "scode#sxh" 串：
 *   - scode：本次登录专用的一次性随机填充串（密钥由服务端下发，客户端不持有长期密钥）
 *   - sxh  ：数字序列，第 i 位表示在明文第 i 个字符后插入多少个 scode 字符
 * 编码：明文 = 账号 + '%%%' + 密码；前 20 个字符逐位穿插 scode 片段，其余原样拼接。
 * 提交：userPassword 置空，编码结果放 encoded 字段。服务端按同一 sess 逆推校验。
 * 性质：可逆的混淆编码，只为兼容教务协议；不提供任何保密性（https 才是保密层）。
 * ⚠️ 禁改：这是全工程唯一「改了必登录失败」的函数。要动它必须先抓真实登录包比对。 */
function encodePwd(acc, pwd, scode, sxh) {
  const code = acc + '%%%' + pwd;
  let out = '', rem = scode;
  for (let i = 0; i < code.length; i++) {
    if (i < 20 && i < sxh.length) {
      let n = parseInt(sxh[i]) || 0;
      out += code[i] + rem.substring(0, n);
      rem = rem.substring(n);
    } else { out += code.substring(i); break; }
  }
  return out;
}

async function doLogin(accIn, pwdIn) {
  /* 账号密码只从系统登录框来（原生侧回调 __nativeLogin 传参），页面上没有输入框 */
  const acc = String(accIn || '').trim();
  const pwd = String(pwdIn || '');
  if (!acc || !pwd) throw new Error('请输入学号和密码');
  /* noAuthRetry：登录接口自己的响应当然是登录页，不能再触发重登，否则递归 */
  const data = await netFetch('GET', '/Logon.do?method=logon&flag=sess', '', true);
  if (data.indexOf('#') < 0) throw new Error('获取密钥失败');
  const parts = data.trim().split('#');
  const enc = encodePwd(acc, pwd, parts[0], parts[1]);
  const html = await netFetch('POST', '/Logon.do?method=logon',
    'userAccount=' + encodeURIComponent(acc) + '&userPassword=&encoded=' + encodeURIComponent(enc), true);
  if (typeof html === 'string' && html.indexOf('ERROR:') !== 0 && html.length > 0 && !looksLikeLoginPage(html)) {
    S.loggedIn = true;
    refreshAccountUI();
    // 账号必存（下次回填）；密码只在用户打开「记住密码」开关时明文存本机（V302 起，
    // 设置页有明示文案）。开关关闭时这里绝不写 password 字段——有回归断言盯着。
    localStorage.setItem('jwxt_creds', JSON.stringify(rememberPwdOn() ? {account: acc, password: pwd} : {account: acc}));
    localStorage.setItem('jwxt_login', '1');
    localStorage.setItem('jwxt_active_account', accountScope(acc));
    /* 查询时因登录失效被弹登录：登录成功后自动重跑那次查询 */
    if (S.retryAfterLogin) {
      var retry = S.retryAfterLogin;
      S.retryAfterLogin = null;
      setTimeout(function () {
        try {
          if (retry.params && retry.params.semester) applyQuerySemester(retry.params.semester);
          selectType(retry.type);
          if (retry.params && retry.params.week) document.getElementById('queryWeek').value = String(retry.params.week);
          if (retry.params && retry.params.name) document.getElementById('queryName').value = retry.params.name;
          runQuery(true);
        } catch (e) {}
      }, 120);
    }
    // 登录前如果点过官网，登录成功后直接把那个页面打开
    if (window.__pendingOfficialUrl) {
      var pu = window.__pendingOfficialUrl;
      window.__pendingOfficialUrl = '';
      setTimeout(function () {
        try { if (typeof saveReturnState === 'function') saveReturnState(); } catch (e) {}
        try { if (window.Android && Android.openInApp) Android.openInApp(pu); } catch (e) {}
      }, 500);
    }
    return true;
  }
  throw new Error('登录失败');
}

function applyLoggedInUI() {
  try { refreshAccountUI(); } catch (e) {}
}

/* 账号状态只有一个出口：设置页「账号」分组。顶栏不再有登录/退出按钮，
   页面上也不再出现网页登录卡（统一走系统弹窗）。 */
function refreshAccountUI() {
  try {
    var t = document.getElementById('accountStateText');
    var b = document.getElementById('accountActionBtn');
    var on = !!(typeof S !== 'undefined' && S.loggedIn);
    if (t) t.textContent = on ? '已登录，可拉取最新数据' : '未登录，只看已缓存的数据';
    if (b) { b.textContent = on ? '退出登录' : '登录'; b.classList.toggle('danger', on); }
    var sdr = document.getElementById('statusDotResult');
    if (sdr) sdr.style.background = on ? 'var(--green)' : '#b5544f';
  } catch (e) {}
}

/* 设置页那一个按钮：未登录→拉起系统登录框；已登录→退出 */
function accountAction() {
  if (S.loggedIn) { doLogout(); return; }
  showLogin();
}

// 静默校验会话：Cookie 由原生保存，能直接复用就不用重新登录
function silentSessionCheck() {
  try {
    if (!window.Android || !Android.httpRequest) return false;
    if (localStorage.getItem('jwxt_login') !== '1') return false;
    var h = Android.httpRequest('GET', BASE + '/jsxsd/framework/mainV_index.jsp', '');
    if (typeof h !== 'string' || h.length < 500) return false;
    if (looksLikeLoginPage(h)) return false;
    S.loggedIn = true;
    applyLoggedInUI();
    return true;
  } catch (e) { return false; }
}

function looksLikeLoginPage(html) {
  var doc = parseHTML(html);
  var text = (doc.body && doc.body.textContent || '').replace(/\s+/g, '');
  var hasLoginFields = !!(doc.querySelector('input[name="userAccount"],input[name="userPassword"],input[type="password"]'));
  return hasLoginFields || /用户名或密码错误|密码错误|请登录|登录超时|重新登录/.test(text);
}

/* 登录只有一个入口：设置 → 账号。这里不再有网页表单，全部交给原生系统登录框。 */
function hasNativeLogin() {
  return !!(window.Android && Android.showNativeLogin);
}

/* 兼容旧调用点（错误卡上的“重新登录”、官网返回等）：
   有系统登录框就走它；浏览器预览没有原生能力，给一句提示。 */
function showLogin() {
  /* 不能再用 S.loggedIn 早退：它只是本地的「曾经登录过」标记（jwxt_login），
     会话早就失效了它也还是 true —— 这正是用户反复要手动登录的根源之一。 */
  var sc = readSavedCreds();
  if (rememberPwdOn() && sc.account && sc.password) {
    reloginSilently().then(function (ok) {
      if (ok) { try { refreshAccountUI(); } catch (e) {} }
      else { nativeLoginFallback(); }
    });
    return;
  }
  nativeLoginFallback();
}
function nativeLoginFallback() {
  if (hasNativeLogin()) {
    try { Android.showNativeLogin(); return; } catch (e) {}
  }
  try { alert('当前环境没有系统登录框，请在手机上打开本应用登录。'); } catch (e) {}
}
/* 「记住密码」开关：默认关。开启后密码明文存本机（用户知情自选），关闭即删。 */
function rememberPwdOn() {
  try { return localStorage.getItem('jwxt_remember_pwd') === '1'; } catch (e) { return false; }
}
function readSavedCreds() {
  try { return JSON.parse(localStorage.getItem('jwxt_creds') || '{}') || {}; } catch (e) { return {}; }
}
function toggleRememberPwd() {
  var on = !rememberPwdOn();
  try { localStorage.setItem('jwxt_remember_pwd', on ? '1' : '0'); } catch (e) {}
  var sc = readSavedCreds();
  if (!on) {
    try { localStorage.setItem('jwxt_creds', JSON.stringify({account: sc.account || ''})); } catch (e) {}
  } else if (!sc.password) {
    /* 页面上没有密码框，这个开关自己不产生密码：之前是登录完才开开关的人，
       密码永远补不上，开关就一直是空转。这里直接让他补登一次把密码存下来。 */
    try { scheduleTip('再登录一次，密码才会被记住'); } catch (e) {}
    setTimeout(function () { nativeLoginFallback(); }, 350);
  }
  syncRememberPwdUI();
}
function syncRememberPwdUI() {
  var sw = document.getElementById('rememberPwdSwitch');
  var on = rememberPwdOn();
  if (sw) sw.classList.toggle('on', on);
  /* 老用户常见状态：开关是开的，但当年是先登录后开开关，密码根本没存下来，
     开关看着正常其实一直空转。这里直接把原因写在设置页上，不用他猜。 */
  var d = document.getElementById('rememberPwdDesc');
  if (d) {
    var hasPwd = !!readSavedCreds().password;
    d.textContent = !on ? '登录态失效时自动重登，不用反复输密码。开启后密码以明文存于本机'
      : (hasPwd ? '已开启：登录态失效会自动重登。密码以明文存于本机，公共设备请关闭'
                : '已开启，但本机还没有密码——再登录一次才会真正生效');
  }
}

/* 旧接口保留为空实现：页面级登录卡已删除，调用处不会因此报错 */
function showLoginCard() {}
function hideLogin() {}

async function doLoginNow() {
  try {
    await doLogin();
    refreshAccountUI();
  } catch (e) {
    try { alert('登录失败：' + e.message); } catch (_) {}
  }
}

window.__nativeLogin = function (u, p) {
  try {
    doLogin(u, p).then(function () { refreshAccountUI(); })
      .catch(function (e) { try { alert('登录失败：' + e.message); } catch (_) {} });
  } catch (e) { try { alert('登录失败：' + e.message); } catch (_) {} }
};

var ICO_LOGIN = experienceIcon('login');
var ICO_LOGOUT = experienceIcon('logout');

function doLogout() {
  S.loggedIn = false;
  refreshAccountUI();
  // 退出登录：清除本地凭证（无明文密码）并通知原生清除会话 cookie
  try { localStorage.removeItem('jwxt_creds'); } catch (e) {}
  try { localStorage.removeItem('jwxt_login'); } catch (e) {}
  if (window.Android && Android.clearSession) { try { Android.clearSession(); } catch (e) {} }
  /* 退出后回到首页；缓存还在，课表照旧能看 */
  try { if (typeof showView === 'function') showView('main'); } catch (e) {}
  try { if (typeof window.__gotoSchedule === 'function') window.__gotoSchedule(); } catch (e) {}
}

function accountScope(account) {
  var h = 2166136261, s = String(account || '');
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function activeAccountScope() {
  try {
    var scope=localStorage.getItem('jwxt_active_account');if(scope)return scope;
    var saved=JSON.parse(localStorage.getItem('jwxt_creds')||'{}');
    if(saved.account){scope=accountScope(saved.account);localStorage.setItem('jwxt_active_account',scope);return scope;}
  }catch(e){}return '';
}
/* 当前选中的学期（可切换）。S.semester 才是查询真正使用的学期；
   currentSemester() 永远返回“真实当前学期”，用于判断今天/本周和缓存新鲜度。 */
function selectedSemester() {
  try {
    var s = (typeof S !== 'undefined' && S.semester) || localStorage.getItem('jwxt_sem_sel') || '';
    if (/^\d{4}-\d{4}-\d{1,2}$/.test(s)) return s;
  } catch (e) {}
  return currentSemester();
}
/* 没有抓过校历时的兜底：秋季取 9 月 1 日所在那一周的周一，春季取 3 月 1 日所在那一周的周一。
   比一个固定的 SEM_START 可靠：切到春季不会再显示秋季的日期行。 */
function defaultSemesterStart(sem) {
  var m = String(sem || '').match(/^(\d{4})-(\d{4})-(\d)/);
  if (!m) return SEM_START;
  var year = m[3] === '1' ? parseInt(m[1], 10) : parseInt(m[2], 10);
  var month = m[3] === '1' ? 9 : 3;
  var d = new Date(year, month - 1, 1);
  var wd = d.getDay();                       /* 0=周日 */
  d.setDate(d.getDate() - (wd === 0 ? 6 : wd - 1));  /* 回退到本周周一 */
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function savedSemesterStart(sem) {
  var saved = '';
  try { saved = localStorage.getItem('jwxt_sem_start_' + sem) || ''; } catch (e) {}
  if (!saved) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(saved)) return '';
  /* 校验：学期码前半/后半决定开学年份；秋季不可能在 1-7 月开学，春季不可能在 8-12 月开学。
     以前把“默认秋季校历”写进春季 key 的脏数据会在这里被丢弃。 */
  var m = String(sem || '').match(/^(\d{4})-(\d{4})-(\d)/);
  var wantYear = m ? parseInt(m[3] === '1' ? m[1] : m[2], 10) : 0;
  var gotYear = parseInt(saved.slice(0, 4), 10), gotMonth = parseInt(saved.slice(5, 7), 10);
  if (wantYear && gotYear !== wantYear) return '';
  if (m && m[3] === '1' && gotMonth < 7) return '';
  if (m && m[3] === '2' && gotMonth > 7) return '';
  return saved;
}
function semesterStartDate(sem = selectedSemester()) {
  var saved = savedSemesterStart(sem);
  try {
    /* 兼容旧键名：只有当前学期才认这份手工配置 */
    if (!saved && sem === currentSemester()) {
      var legacy = localStorage.getItem('jwxt_semester_start') || '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(legacy)) saved = legacy;
    }
  } catch (e) {}
  return saved || defaultSemesterStart(sem);
}
function semesterWeekCount(sem = selectedSemester()) {
  var n = NaN;
  try {
    n = parseInt(localStorage.getItem('jwxt_sem_weeks_' + sem) || '', 10);
    if (!isFinite(n) && sem === currentSemester()) n = parseInt(localStorage.getItem('jwxt_semester_weeks') || '', 10);
  } catch (e) {}
  return Math.max(1, Math.min(30, isFinite(n) && n ? n : 20));
}

/* ============ 学期列表与校历 ============ */
/* 学期列表来自教务系统「教学周历」页的下拉（xnxq01id），带“2026-秋季”这种友好标签 */
function semesterLabel(sem) {
  var t = String(sem || ''), m = t.match(/^(\d{4})-(\d{4})-(\d)/);
  if (!m) return t;
  /* 教务系统的叫法：秋季算学年开头那年，春季算后一年。2025-2026-2 就是“2026-春季” */
  return (m[3] === '1' ? m[1] : m[2]) + (m[3] === '1' ? '-秋季' : '-春季');
}
/* 顶栏左上角用的长格式：2026-2027学年 第1学期。
   短格式 semesterLabel 适合选择器与提示（窄、扫一眼就懂），长格式适合顶栏当标题用
   ——学年跨度写全，才不会把“2026-秋季”和“2026-2027 第1学期”看成两个东西。 */
function semesterLongLabel(sem) {
  var m = String(sem || '').match(/^(\d{4})-(\d{4})-([12])$/);
  if (!m) return semesterLabel(sem);
  return m[1] + '-' + m[2] + '学年 第' + m[3] + '学期';
}
function fetchSemesterList(cb) {
  /* v3：学期列表以「我的课表」页（xskb_list.do）的下拉为准——那里只有本人上过的学期，
     和官网查询弹窗完全一致。v2 用的教学周历页含全校所有学期（11 个），口径不对，弃用。 */
  /* v4：只信任「我的课表」页(xskb)抓到的列表。之前 v3 可能把周历页的全校 11 项
     缓存进去并锁定 30 天，导致明明改了源仍显示 11。带 src 标记，非 xskb 一律重抓。 */
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem('jwxt_semesters_v4') || 'null'); } catch (e) {}
  var fresh = cached && cached.src === 'xskb' && Array.isArray(cached.list) && cached.list.length && (Date.now() - (cached.t || 0) < 30 * 86400000);
  if (fresh) { cb(cached.list); return; }
  var fallback = function () {
    var out = [], y0 = parseInt(currentSemester().slice(0, 4), 10);
    /* 纯离线兜底也不能造出官网没有的“未来学期”：从当前学年往回推 3 年 */
    for (var y = y0; y >= y0 - 3; y--) {
      out.push({ v: y + '-' + (y + 1) + '-1', label: semesterLabel(y + '-' + (y + 1) + '-1') });
      out.push({ v: y + '-' + (y + 1) + '-2', label: semesterLabel(y + '-' + (y + 1) + '-2') });
    }
    cb(out);
  };
  if (!window.Android || !Android.httpRequest) { fallback(); return; }
  var curYear = parseInt(currentSemester().slice(0, 4), 10);
  var clean = function (list) {
    return list.filter(function (x) { return parseInt(x.v.slice(0, 4), 10) <= curYear; });
  };
  /* 首选「我的课表」页：下拉里就是官网弹窗那 5 个本人学期；只有它写缓存 */
  netGet('/jsxsd/xskb/xskb_list.do').then(function (html) {
    var mine = clean(parseSemesterOptions(html));
    if (mine.length) {
      try { localStorage.setItem('jwxt_semesters_v4', JSON.stringify({ t: Date.now(), src: 'xskb', list: mine })); } catch (e) {}
      cb(mine);
      return true;
    }
    return false;
  }).catch(function () {
    return false;
  }).then(function (done) {
    if (done) return null;
    /* 兜底才用教学周历页（全校学期）；不写缓存，下次开面板仍会重试 xskb */
    return netGet('/jsxsd/jxzl/jxzl_query').then(function (html2) {
      var all = clean(parseSemesterOptions(html2));
      if (all.length) { cb(all); return true; }
      return false;
    }).catch(function () { return false; });
  }).then(function (done2) {
    if (done2 !== true) fallback();
  });
}
function parseSemesterOptions(html) {
  var out = [];
  try {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var sel = doc.querySelector('select[name="xnxq01id"]') || doc.querySelector('select[name="xnxq02id"]');
    if (!sel) return out;
    sel.querySelectorAll('option').forEach(function (o) {
      var v = (o.getAttribute('value') || '').trim();
      if (/^\d{4}-\d{4}-\d{1,2}$/.test(v) && !out.some(function (x) { return x.v === v; })) {
        out.push({ v: v, label: (o.textContent || '').trim() || semesterLabel(v) });
      }
    });
  } catch (e) {}
  return out;
}
/* 某个学期的校历（第 1 周周一是哪天、共几周）：周历页每行第一格就是周次，后面跟 7 个日期 */
function ensureSemesterCal(sem, cb) {
  var done = function () { cb && cb(); };
  try {
    if (savedSemesterStart(sem)) { done(); return; }
  } catch (e) {}
  if (!window.Android || !Android.httpRequest) { done(); return; }
  netGet('/jsxsd/jxzl/jxzl_query?xnxq01id=' + encodeURIComponent(sem)).then(function (html) {
  try {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    /* 服务端可能无视 xnxq01id 直接回当前学期的周历：先核对页面上的“已选学期”，
       不匹配就当没抓到，免得把秋季日期写进春季的 key 里长期生效。 */
    var sel = doc.querySelector('select[name="xnxq01id"] option[selected]');
    var pageSem = sel ? (sel.getAttribute('value') || '') : '';
    if (pageSem && pageSem !== sem) { done(); return; }
    var table = doc.querySelector('#kbtable') || doc.querySelector('table');
    if (table) {
      var rows = table.querySelectorAll('tr'), first = '', count = 0;
      for (var i = 0; i < rows.length; i++) {
        var td = rows[i].querySelector('td');
        if (!td || !/^\d{1,2}$/.test(td.textContent.trim())) continue;
        var cells = rows[i].querySelectorAll('td');
        if (!first && cells.length >= 2) {
          var t = cells[1].getAttribute('title') || '';
          var m = t.match(/(\d{4})年(\d{2})月(\d{2})/);
          if (m) first = m[1] + '-' + m[2] + '-' + m[3];
        }
        count++;
      }
      if (first) {
        /* 第 1 周第一天必须是周一，否则说明不是周历首页/解析错位 */
        var d = new Date(first + 'T00:00:00');
        if (d.getDay() === 1) {
          var m2 = String(sem || '').match(/^(\d{4})-(\d{4})-(\d)/);
          var wantYear = m2 ? parseInt(m2[3] === '1' ? m2[1] : m2[2], 10) : 0;
          var okYear = !wantYear || parseInt(first.slice(0, 4), 10) === wantYear;
          var okMonth = !m2 || (m2[3] === '1' ? parseInt(first.slice(5, 7), 10) >= 7
                                                  : parseInt(first.slice(5, 7), 10) <= 7);
          if (okYear && okMonth) { try { localStorage.setItem('jwxt_sem_start_' + sem, first); } catch (e) {} }
        }
      }
      if (count) { try { localStorage.setItem('jwxt_sem_weeks_' + sem, String(count)); } catch (e) {} }
    }
  } catch (e) {}
  done();
  }).catch(function () { done(); });
}
function currentSemester() {
  var now = new Date(), y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return y + '-' + (y + 1) + '-' + (now.getMonth() >= 7 && now.getMonth() <= 11 ? '1' : '2');
}
