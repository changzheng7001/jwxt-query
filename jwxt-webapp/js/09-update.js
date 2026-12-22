/* ===== 09-update ===== V362 应用内更新（GitHub Releases）
 *
 * 端点（仓库 changzheng7001/jwxt-query 公开，无需鉴权、不走 GitHub API 限流）：
 *   清单：https://github.com/changzheng7001/jwxt-query/releases/latest/download/update.json
 *   安装包：https://github.com/changzheng7001/jwxt-query/releases/latest/download/<apkName>
 * 清单由 scripts/publish-release.sh 随 Release 上传，字段：
 *   {versionName, versionSeq, vText, tag, apkName, size, sha256, notes, releaseUrl, publishedAt}
 *
 * 原生桥（MainActivity.WebAppInterface → AppUpdater）：
 *   Android.updateInfo()              → '{"versionName":"0.10.79","versionCode":1000}'
 *   Android.updateFetch()             → __updateEvent({type:'manifest', ok, text|error})
 *   Android.updateDownload(apk, sha)  → {type:'download', status:'progress', done, total} / 'done' / 'error'
 *   Android.updateInstall(apk)        → {type:'install', status:'need_permission'|'installing'|'missing'|'error'}
 *   Android.updateFileState(apk)      → '{"exists":true,"size":123}'
 *   Android.updateClearDownloads()    → 清掉没装的旧包
 *   onResume 时原生会发 {type:'resume'}
 *
 * 只在 App 内启用；浏览器打开（没有 Android.updateFetch）时这一组只显示“仅 App 内可用”。
 * 启动静默检查一次：有新版本就在右侧「设置」磁贴上点一个小红点（不弹窗、不打扰）。
 */
var UPD_STORE_KEY = 'jwxt_upd_manifest_v1';
var UPD = {
  supported: false,
  checking: false,
  manual: false,
  phase: 'idle',        /* idle | checking | latest | available | downloading | downloaded | installing | need_permission | error */
  errScope: '',         /* check | download | install */
  manifest: null,
  hasUpdate: false,
  error: '',
  done: 0,
  total: 0,
  checkedAt: 0,
  currentVer: '',
  currentV: ''
};

/* ---------- 纯函数（tests/v362.test.cjs 直接测） ---------- */

function updParseSeq(v) {
  var m = /^V?(\d+)$/i.exec(String(v == null ? '' : v).trim());
  return m ? parseInt(m[1], 10) : 0;
}

/* "0.10.80" vs "0.10.79" → 1 / 0 / -1 */
function updCmpVersion(a, b) {
  var pa = String(a || '').split('.'), pb = String(b || '').split('.');
  var n = Math.max(pa.length, pb.length);
  for (var i = 0; i < n; i++) {
    var x = parseInt(pa[i], 10) || 0, y = parseInt(pb[i], 10) || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function updParseManifest(text) {
  var m;
  try { m = JSON.parse(String(text == null ? '' : text)); } catch (e) { return null; }
  if (!m || typeof m !== 'object') return null;
  var apkName = String(m.apkName || '');
  if (!/^[A-Za-z0-9._-]+\.apk$/.test(apkName)) return null;
  var seq = parseInt(m.versionSeq, 10) || updParseSeq(m.vText);
  var ver = String(m.versionName || '');
  if (!seq && !ver) return null;
  return {
    versionName: ver,
    versionSeq: seq,
    vText: String(m.vText || (seq ? ('V' + seq) : '')),
    tag: String(m.tag || ''),
    apkName: apkName,
    size: parseInt(m.size, 10) || 0,
    sha256: String(m.sha256 || ''),
    notes: String(m.notes || ''),
    releaseUrl: String(m.releaseUrl || '')
  };
}

/* 清单里的版本是否比当前新：优先比构建序号（V 数字），缺序号再比 versionName */
function updIsNewer(curV, curVer, m) {
  if (!m) return false;
  var curSeq = updParseSeq(curV);
  if (curSeq > 0 && m.versionSeq > 0) return m.versionSeq > curSeq;
  if (curVer && m.versionName) return updCmpVersion(m.versionName, curVer) > 0;
  return false;
}

/* ---------- 本机状态 ---------- */

function updCurrent() {
  if (!UPD.currentV) {
    try { UPD.currentV = String((document.getElementById('appVNum') || {}).textContent || '').trim(); } catch (e) {}
  }
  if (!UPD.currentVer) {
    try {
      if (window.Android && Android.updateInfo) {
        var info = JSON.parse(Android.updateInfo() || '{}');
        UPD.currentVer = info.versionName || '';
      }
    } catch (e) {}
    if (!UPD.currentVer) {
      /* 浏览器预览没有原生桥：从「关于」卡的版本文案里取 */
      try {
        var av = document.querySelector('.about-version');
        var mm = /v(\d+\.\d+\.\d+)/.exec((av && av.textContent) || '');
        if (mm) UPD.currentVer = mm[1];
      } catch (e) {}
    }
  }
  return { v: UPD.currentV, ver: UPD.currentVer };
}

function updSaveManifest(m) {
  try { localStorage.setItem(UPD_STORE_KEY, JSON.stringify({ at: Date.now(), m: m })); } catch (e) {}
}

function updLoadSaved() {
  try {
    var raw = JSON.parse(localStorage.getItem(UPD_STORE_KEY) || 'null');
    if (!raw || !raw.m) return null;
    return raw;
  } catch (e) { return null; }
}

function updClearSaved() {
  try { localStorage.removeItem(UPD_STORE_KEY); } catch (e) {}
}

function updFileState(apkName) {
  try {
    if (window.Android && Android.updateFileState) {
      return JSON.parse(Android.updateFileState(apkName) || '{}') || {};
    }
  } catch (e) {}
  return { exists: false };
}

function updFmtSize(n) {
  n = Number(n) || 0;
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  if (n <= 0) return '';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

function updFmtTime(ts) {
  try {
    var d = new Date(ts);
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  } catch (e) { return ''; }
}

/* ---------- 状态文案 ---------- */

function updStatusText() {
  var m = UPD.manifest || {};
  switch (UPD.phase) {
    case 'idle': return '尚未检查';
    case 'checking': return '正在检查新版本…';
    case 'latest': return '当前已是最新版本' + (UPD.checkedAt ? '（' + updFmtTime(UPD.checkedAt) + ' 检查）' : '');
    case 'available': return '发现新版本' + (m.size ? '，安装包 ' + updFmtSize(m.size) : '');
    case 'downloading': {
      var pct = UPD.total > 0 ? Math.min(100, Math.floor(UPD.done * 100 / UPD.total)) : 0;
      var s = '正在下载 ' + pct + '%';
      if (UPD.total > 0) s += '（' + updFmtSize(UPD.done) + ' / ' + updFmtSize(UPD.total) + '）';
      return s;
    }
    case 'downloaded': return '下载完成并已校验，点「立即安装」';
    case 'installing': return '已拉起系统安装器，按提示覆盖安装（数据会保留）';
    case 'need_permission': return '请打开「允许来自此来源的应用」，返回后会自动继续安装';
    case 'error': return UPD.error || '出错了';
  }
  return '';
}

function updActionLabel() {
  switch (UPD.phase) {
    case 'available': return '下载并安装';
    case 'downloading': return '下载中…';
    case 'downloaded': return '立即安装';
    case 'installing': return '已拉起安装器';
    case 'need_permission': return '继续安装';
    case 'error':
      if (UPD.errScope === 'download') return '重新下载';
      if (UPD.errScope === 'install') return '重新安装';
      return '重试';
  }
  return '';
}

/* ---------- 渲染 ---------- */

function renderUpdateUI() {
  var cur = updCurrent();
  var curDesc = document.getElementById('updateCurDesc');
  if (curDesc) {
    curDesc.textContent = (cur.ver ? 'v' + cur.ver : '') + (cur.v ? (cur.ver ? ' · ' : '') + cur.v : '');
  }
  var tile = document.getElementById('settingsTile');
  if (tile) tile.classList.toggle('upd-avail', !!(UPD.supported && UPD.hasUpdate));

  var hint = document.getElementById('updateHint');
  if (hint) {
    hint.textContent = UPD.supported
      ? '启动 App 时会静默检查一次，有新版本会在右侧「设置」磁贴上点一个小红点；下载完成后自动拉起系统安装器，覆盖安装即可保留全部数据和登录态。'
      : '应用内更新仅在 App 内可用；浏览器里请到 GitHub Releases 页面下载安装包。';
  }
  var checkBtn = document.getElementById('updateCheckBtn');
  if (checkBtn) {
    checkBtn.disabled = (UPD.phase === 'checking' || !UPD.supported);
    checkBtn.textContent = UPD.phase === 'checking' ? '检查中…' : '检查更新';
  }

  var box = document.getElementById('updateBox');
  if (!box) return;
  var show = UPD.phase !== 'idle' && !(UPD.phase === 'checking' && !UPD.manifest);
  box.classList.toggle('hidden', !show);
  if (!show) return;

  var m = UPD.manifest || {};
  var headline = document.getElementById('updateHeadline');
  var meta = document.getElementById('updateMeta');
  var notes = document.getElementById('updateNotes');
  var status = document.getElementById('updateStatus');
  var action = document.getElementById('updateActionBtn');
  var bar = document.getElementById('updateBar');
  var fill = document.getElementById('updateBarFill');

  if (headline) {
    if (UPD.hasUpdate && (m.vText || m.versionName)) {
      headline.textContent = '发现新版本 ' + (m.vText || '') + (m.versionName ? '（v' + m.versionName + '）' : '');
    } else if (UPD.phase === 'latest') {
      headline.textContent = '已是最新版本 ' + (cur.v || '');
    } else if (UPD.phase === 'error') {
      headline.textContent = '更新未完成';
    } else {
      headline.textContent = '正在检查更新…';
    }
  }
  if (meta) meta.textContent = (UPD.hasUpdate && m.tag) ? m.tag : '';
  if (notes) notes.textContent = UPD.hasUpdate ? (m.notes || '') : '';
  if (status) status.textContent = updStatusText();

  if (bar && fill) {
    var pct = UPD.total > 0 ? Math.min(100, Math.floor(UPD.done * 100 / UPD.total)) : 0;
    var barShow = (UPD.phase === 'downloading' || UPD.phase === 'downloaded');
    bar.classList.toggle('hidden', !barShow);
    fill.style.width = (UPD.phase === 'downloaded' ? 100 : pct) + '%';
  }
  if (action) {
    var label = UPD.hasUpdate ? updActionLabel() : (UPD.phase === 'error' && UPD.errScope === 'check' ? '重试' : '');
    action.classList.toggle('hidden', !label);
    action.textContent = label || '';
    action.disabled = (UPD.phase === 'downloading' || UPD.phase === 'checking' || UPD.phase === 'installing');
  }
}

/* ---------- 动作 ---------- */

function checkAppUpdate(manual) {
  UPD.manual = !!manual;
  if (!UPD.supported) {
    UPD.phase = 'error';
    UPD.errScope = 'check';
    UPD.error = '当前环境不支持应用内更新（请用 App 打开）';
    renderUpdateUI();
    return;
  }
  if (UPD.checking) return;
  if (UPD.phase === 'downloading' || UPD.phase === 'installing') return;
  UPD.checking = true;
  if (manual) {
    UPD.phase = 'checking';
    UPD.error = '';
    UPD.errScope = '';
    renderUpdateUI();
  }
  try {
    Android.updateFetch();
  } catch (e) {
    UPD.checking = false;
    UPD.phase = 'error';
    UPD.errScope = 'check';
    UPD.manual = false;
    UPD.error = '检查更新失败：' + (e && e.message ? e.message : e);
    renderUpdateUI();
  }
}

function startUpdateDownload() {
  if (!UPD.manifest) { checkAppUpdate(true); return; }
  if (!(window.Android && Android.updateDownload)) {
    UPD.phase = 'error';
    UPD.errScope = 'download';
    UPD.error = '当前环境不支持应用内下载';
    renderUpdateUI();
    return;
  }
  UPD.phase = 'downloading';
  UPD.errScope = '';
  UPD.error = '';
  UPD.done = 0;
  UPD.total = UPD.manifest.size || 0;
  renderUpdateUI();
  try {
    Android.updateDownload(UPD.manifest.apkName, UPD.manifest.sha256 || '');
  } catch (e) {
    UPD.phase = 'error';
    UPD.errScope = 'download';
    UPD.error = '下载失败：' + (e && e.message ? e.message : e);
    renderUpdateUI();
  }
}

function updInstallNow() {
  if (!UPD.manifest) return;
  if (!(window.Android && Android.updateInstall)) {
    UPD.phase = 'error';
    UPD.errScope = 'install';
    UPD.error = '当前环境不支持安装';
    renderUpdateUI();
    return;
  }
  try {
    Android.updateInstall(UPD.manifest.apkName);
  } catch (e) {
    UPD.phase = 'error';
    UPD.errScope = 'install';
    UPD.error = '拉起安装器失败：' + (e && e.message ? e.message : e);
    renderUpdateUI();
  }
}

/* 更新结果框里那个主按钮（下载并安装 / 立即安装 / 继续安装 / 重试） */
function onUpdateAction() {
  if (!UPD.supported) return;
  switch (UPD.phase) {
    case 'available': startUpdateDownload(); return;
    case 'downloaded':
    case 'need_permission':
    case 'installing': updInstallNow(); return;
    case 'error':
      if (UPD.errScope === 'download') { startUpdateDownload(); return; }
      if (UPD.errScope === 'install') { updInstallNow(); return; }
      checkAppUpdate(true); return;
  }
}

/* ---------- 原生事件入口 ---------- */

function onUpdateEvent(raw) {
  var ev;
  try { ev = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch (e) { return; }
  if (!ev || !ev.type) return;

  if (ev.type === 'manifest') {
    UPD.checking = false;
    if (ev.ok) {
      var m = updParseManifest(ev.text);
      if (!m) {
        UPD.phase = 'error';
        UPD.errScope = 'check';
        UPD.error = '更新清单格式不对';
      } else {
        UPD.manifest = m;
        UPD.checkedAt = Date.now();
        UPD.error = '';
        UPD.errScope = '';
        UPD.hasUpdate = updIsNewer(UPD.currentV, UPD.currentVer, m);
        if (UPD.hasUpdate) {
          updSaveManifest(m);
          var st = updFileState(m.apkName);
          if (st && st.exists) {
            UPD.phase = 'downloaded';
            UPD.done = UPD.total = m.size || st.size || 0;
          } else {
            UPD.phase = 'available';
            UPD.done = 0;
            UPD.total = m.size || 0;
          }
        } else {
          UPD.hasUpdate = false;
          UPD.phase = 'latest';
          updClearSaved();
          try { if (window.Android && Android.updateClearDownloads) Android.updateClearDownloads(); } catch (e) {}
        }
      }
    } else {
      UPD.error = ev.error || '检查更新失败';
      if (!UPD.hasUpdate) {
        UPD.phase = 'error';
        UPD.errScope = 'check';
      }
    }
    UPD.manual = false;
    renderUpdateUI();
    return;
  }

  if (ev.type === 'download') {
    if (ev.status === 'progress') {
      UPD.phase = 'downloading';
      UPD.done = Number(ev.done) || 0;
      if (Number(ev.total) > 0) UPD.total = Number(ev.total);
      renderUpdateUI();
      return;
    }
    if (ev.status === 'done') {
      UPD.phase = 'downloaded';
      UPD.done = Number(ev.size) || UPD.done;
      if (UPD.total > 0) UPD.done = UPD.total;
      UPD.error = '';
      renderUpdateUI();
      /* 下载完直接拉起系统安装器，少点一次 */
      updInstallNow();
      return;
    }
    if (ev.status === 'error') {
      UPD.phase = 'error';
      UPD.errScope = 'download';
      UPD.error = ev.error || '下载失败';
      renderUpdateUI();
    }
    return;
  }

  if (ev.type === 'install') {
    if (ev.status === 'installing') {
      UPD.phase = 'installing';
      UPD.error = '';
    } else if (ev.status === 'need_permission') {
      UPD.phase = 'need_permission';
      UPD.error = '';
    } else if (ev.status === 'missing') {
      UPD.phase = 'error';
      UPD.errScope = 'download';
      UPD.error = '安装包已不存在，请重新下载';
    } else {
      UPD.phase = 'error';
      UPD.errScope = 'install';
      UPD.error = ev.error || '安装失败';
    }
    renderUpdateUI();
    return;
  }

  if (ev.type === 'resume') {
    /* 从系统安装器返回（用户可能取消或已装完）：把「已拉起安装器」复位成可再次安装 */
    if (UPD.phase === 'installing') {
      var st2 = UPD.manifest ? updFileState(UPD.manifest.apkName) : null;
      if (st2 && st2.exists) UPD.phase = 'downloaded';
      else if (UPD.hasUpdate) UPD.phase = 'available';
      renderUpdateUI();
    }
  }
}

/* ---------- 启动 ---------- */

function initAppUpdate() {
  UPD.supported = !!(window.Android && Android.updateFetch);
  updCurrent();
  try { window.__updateEvent = onUpdateEvent; } catch (e) {}

  var saved = updLoadSaved();
  if (saved && saved.m) {
    var sm = updParseManifest(JSON.stringify(saved.m));
    if (sm) {
      UPD.manifest = sm;
      UPD.checkedAt = saved.at || 0;
      UPD.hasUpdate = updIsNewer(UPD.currentV, UPD.currentVer, sm);
      if (UPD.hasUpdate) {
        var st = updFileState(sm.apkName);
        UPD.phase = (st && st.exists) ? 'downloaded' : 'available';
        UPD.total = sm.size || 0;
      } else {
        UPD.phase = 'latest';
      }
    }
  }
  renderUpdateUI();

  if (!UPD.supported) return;
  /* 启动静默检查：等首屏渲染稳定后再发，不抢资源；失败也不打扰，只记状态 */
  setTimeout(function () {
    try { checkAppUpdate(false); } catch (e) {}
  }, 1500);
}