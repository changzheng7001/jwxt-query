'use strict';
// V362：应用内更新
//   清单：GitHub Release 固定附件 releases/latest/download/update.json；安装包同 Release 的 <apkName>。
//   前端 09-update.js 负责解析清单、比构建序号、状态机与设置页 UI；原生 AppUpdater 负责取清单/下载/校验/拉起安装器。
//   这里用 jsdom + 假 Android 桥把前端整条链路（检查 → 下载 → 安装 → 授权续装 → 重进恢复）跑一遍，
//   并对原生/清单/发布脚本做静态断言。
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const indexHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const updateSrc = fs.readFileSync(path.join(WEB, 'js', '09-update.js'), 'utf8');
const manifestSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/AndroidManifest.xml'), 'utf8');
const mainSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/MainActivity.java'), 'utf8');
const updaterSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/AppUpdater.java'), 'utf8');
const providerSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/UpdateProvider.java'), 'utf8');
const publishSrc = fs.readFileSync(path.join(ROOT, 'scripts/publish-release.sh'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

const HTML = `<!doctype html><html><body>
<span id="appVNum">V361</span>
<div id="settingsTile"><div class="fd-tab">设置</div></div>
<span id="updateCurDesc"></span>
<button id="updateCheckBtn"></button>
<div id="updateBox" class="hidden">
  <strong id="updateHeadline"></strong><span id="updateMeta"></span>
  <div id="updateNotes"></div>
  <div id="updateBar" class="hidden"><i id="updateBarFill"></i></div>
  <span id="updateStatus"></span><button id="updateActionBtn" class="hidden"></button>
</div>
<div id="updateHint"></div>
<div class="about-version">v0.10.79 · V361</div>
</body></html>`;

const MANIFEST = {
  versionName: '0.10.80', versionSeq: 362, vText: 'V362', tag: 'v0.10.80-v362',
  apkName: 'cicp-jwxt-v0.10.80-V362.apk', size: 1300000, sha256: 'a'.repeat(64),
  notes: 'V362 更新说明：应用内检查更新', releaseUrl: 'https://github.com/changzheng7001/jwxt-query/releases/tag/v0.10.80-v362'
};

function makeEnv(opts = {}) {
  const dom = new JSDOM(HTML, { url: 'https://example.test/', runScripts: 'outside-only' });
  const w = dom.window;
  w.eval('window.setTimeout = function(){ return 0; };'); // 掐掉 1.5s 静默检查定时器，手动驱动
  const calls = { fetch: 0, download: [], install: [], clear: 0 };
  const state = { fileExists: !!opts.fileExists };
  if (opts.android !== false) {
    w.Android = {
      updateInfo: () => JSON.stringify({ versionName: '0.10.79', versionCode: 1000 }),
      updateFetch: () => { calls.fetch++; },
      updateDownload: (name, sha) => { calls.download.push([name, sha]); },
      updateInstall: (name) => { calls.install.push(name); },
      updateFileState: () => JSON.stringify({ exists: state.fileExists, size: state.fileExists ? MANIFEST.size : 0 }),
      updateClearDownloads: () => { calls.clear++; }
    };
  }
  if (opts.saved) w.localStorage.setItem('jwxt_upd_manifest_v1', JSON.stringify({ at: Date.now(), m: opts.saved }));
  w.eval(updateSrc);
  w.eval('initAppUpdate()');
  return { w, calls, state };
}

const $ = (w, id) => w.document.getElementById(id);
const ev = (w, o) => w.__updateEvent(JSON.stringify(o));
const manifestEvt = (w, m) => ev(w, { type: 'manifest', ok: true, text: JSON.stringify(m) });

// ---------- 1. 纯函数 ----------
{
  const { w } = makeEnv();
  const m = w.eval('updParseManifest(' + JSON.stringify(JSON.stringify(MANIFEST)) + ')');
  ok('清单解析：字段齐全', m && m.versionSeq === 362 && m.apkName === MANIFEST.apkName && m.notes.indexOf('应用内检查更新') >= 0);
  ok('清单解析：缺 apkName 返回 null', w.eval('updParseManifest(JSON.stringify({versionName:"0.10.80",versionSeq:362}))') === null);
  ok('清单解析：apkName 带路径返回 null', w.eval('updParseManifest(JSON.stringify({versionName:"0.10.80",versionSeq:362,apkName:"../x.apk"}))') === null);
  ok('清单解析：非 JSON 返回 null', w.eval('updParseManifest("not json")') === null);
  ok('版本比较：V362 > V361', w.eval('updIsNewer("V361","0.10.79",{versionSeq:362,versionName:"0.10.80"})') === true);
  ok('版本比较：V362 不比 V362 新', w.eval('updIsNewer("V362","0.10.80",{versionSeq:362,versionName:"0.10.80"})') === false);
  ok('版本比较：缺序号时退回 versionName', w.eval('updIsNewer("","0.10.79",{versionSeq:0,versionName:"0.10.80"})') === true && w.eval('updIsNewer("","0.10.80",{versionSeq:0,versionName:"0.10.80"})') === false);
  ok('versionName 数值比较', w.eval('updCmpVersion("0.10.80","0.10.79")') === 1 && w.eval('updCmpVersion("0.10.79","0.10.80")') === -1 && w.eval('updCmpVersion("0.10.79","0.10.79")') === 0);
  ok('初始状态：未检查、没有红点、结果框隐藏', w.eval('UPD.phase') === 'idle' && !$(w, 'settingsTile').classList.contains('upd-avail') && $(w, 'updateBox').classList.contains('hidden'));
  ok('当前版本展示用原生 versionName + 页内 V', $(w, 'updateCurDesc').textContent === 'v0.10.79 · V361');
}

// ---------- 2. 发现新版 → 下载 → 自动拉起安装 → 返回复位 ----------
{
  const { w, calls, state } = makeEnv();
  manifestEvt(w, MANIFEST);
  ok('发现新版：phase=available、hasUpdate、设置磁贴出红点', w.eval('UPD.phase') === 'available' && w.eval('UPD.hasUpdate') === true && $(w, 'settingsTile').classList.contains('upd-avail'));
  ok('发现新版：标题/说明/按钮', /V362/.test($(w, 'updateHeadline').textContent) && /应用内检查更新/.test($(w, 'updateNotes').textContent) && $(w, 'updateActionBtn').textContent === '下载并安装' && !$(w, 'updateActionBtn').classList.contains('hidden'));
  ok('发现新版：写入本地清单（下次启动先亮红点）', !!w.localStorage.getItem('jwxt_upd_manifest_v1'));

  w.eval('onUpdateAction()');
  ok('点下载并安装：调 Android.updateDownload(apkName, sha256)', calls.download.length === 1 && calls.download[0][0] === MANIFEST.apkName && calls.download[0][1] === MANIFEST.sha256);
  ok('下载中：按钮置灰、显示进度条', w.eval('UPD.phase') === 'downloading' && $(w, 'updateActionBtn').disabled === true && !$(w, 'updateBar').classList.contains('hidden'));
  ev(w, { type: 'download', status: 'progress', done: 650000, total: 1300000 });
  ok('进度 50%：文案与进度条同步', /50%/.test($(w, 'updateStatus').textContent) && $(w, 'updateBarFill').style.width === '50%');
  ev(w, { type: 'download', status: 'done', file: MANIFEST.apkName, size: 1300000 });
  ok('下载完成自动拉起安装器（少点一次）', calls.install.length === 1 && calls.install[0] === MANIFEST.apkName && w.eval('UPD.phase') === 'downloaded');
  ev(w, { type: 'install', status: 'installing' });
  ok('安装器已拉起：按钮变“已拉起安装器”并置灰', w.eval('UPD.phase') === 'installing' && $(w, 'updateActionBtn').textContent === '已拉起安装器' && $(w, 'updateActionBtn').disabled === true);
  state.fileExists = true;
  ev(w, { type: 'resume' });
  ok('从系统安装器返回（未装）：复位为“立即安装”', w.eval('UPD.phase') === 'downloaded' && $(w, 'updateActionBtn').textContent === '立即安装');
}

// ---------- 3. 未授权「安装未知应用」→ 授权后续装 ----------
{
  const { w, calls } = makeEnv({ saved: MANIFEST, fileExists: true });
  ok('重进 App：本地清单 + 安装包还在 → 直接是“已下载 / 立即安装”', w.eval('UPD.phase') === 'downloaded' && $(w, 'settingsTile').classList.contains('upd-avail') && $(w, 'updateActionBtn').textContent === '立即安装');
  w.eval('onUpdateAction()');
  ok('点立即安装：调 Android.updateInstall', calls.install.length === 1);
  ev(w, { type: 'install', status: 'need_permission' });
  ok('未授权：phase=need_permission，提示去系统设置授权', w.eval('UPD.phase') === 'need_permission' && /允许/.test($(w, 'updateStatus').textContent) && $(w, 'updateActionBtn').textContent === '继续安装');
  w.eval('onUpdateAction()');
  ok('授权后回来点继续安装：再次调 Android.updateInstall', calls.install.length === 2);
  ev(w, { type: 'install', status: 'installing' });
  ok('续装成功拉起安装器', w.eval('UPD.phase') === 'installing');
}

// ---------- 4. 失败分支 ----------
{
  const { w, calls } = makeEnv();
  ev(w, { type: 'manifest', ok: false, error: '连接 GitHub 超时' });
  ok('检查失败：phase=error、状态文案显示原因、按钮=重试', w.eval('UPD.phase') === 'error' && w.eval('UPD.errScope') === 'check' && /连接 GitHub 超时/.test($(w, 'updateStatus').textContent) && $(w, 'updateActionBtn').textContent === '重试');
  w.eval('onUpdateAction()');
  ok('点重试：重新调 Android.updateFetch', calls.fetch === 1 && w.eval('UPD.phase') === 'checking');

  manifestEvt(w, MANIFEST);
  w.eval('onUpdateAction()');
  ev(w, { type: 'download', status: 'error', error: '安装包校验失败（sha256 不一致）' });
  ok('下载失败：errScope=download、按钮=重新下载', w.eval('UPD.phase') === 'error' && w.eval('UPD.errScope') === 'download' && $(w, 'updateActionBtn').textContent === '重新下载' && /sha256/.test($(w, 'updateStatus').textContent));
  w.eval('onUpdateAction()');
  ok('点重新下载：再次调 Android.updateDownload', calls.download.length === 2);

  ev(w, { type: 'download', status: 'done', size: MANIFEST.size });
  calls.install.length = 0;
  ev(w, { type: 'install', status: 'error', error: '安装包签名校验失败' });
  ok('安装失败：errScope=install、按钮=重新安装', w.eval('UPD.phase') === 'error' && w.eval('UPD.errScope') === 'install' && $(w, 'updateActionBtn').textContent === '重新安装');
  w.eval('onUpdateAction()');
  ok('点重新安装：再次调 Android.updateInstall', calls.install.length === 1);
}

// ---------- 5. 已是最新 / 本地记录过期 ----------
{
  const { w, calls } = makeEnv({ saved: MANIFEST, fileExists: false });
  ok('重进 App：清单有新版但包不在了 → 回到“下载并安装”', w.eval('UPD.phase') === 'available' && $(w, 'updateActionBtn').textContent === '下载并安装');
  const latest = Object.assign({}, MANIFEST, { versionName: '0.10.79', versionSeq: 361, vText: 'V361', apkName: 'cicp-jwxt-v0.10.79-V361.apk', tag: 'v0.10.79-v361' });
  manifestEvt(w, latest);
  ok('已是最新：无红点、phase=latest、清掉本地清单与旧安装包', w.eval('UPD.phase') === 'latest' && w.eval('UPD.hasUpdate') === false && !$(w, 'settingsTile').classList.contains('upd-avail') && !w.localStorage.getItem('jwxt_upd_manifest_v1') && calls.clear === 1);
  ok('已是最新：标题显示当前版本、主按钮隐藏', /已是最新版本/.test($(w, 'updateHeadline').textContent) && $(w, 'updateActionBtn').classList.contains('hidden'));
}

// ---------- 6. 浏览器环境（无原生桥） ----------
{
  const { w } = makeEnv({ android: false });
  ok('无 Android.updateFetch：supported=false', w.eval('UPD.supported') === false);
  w.eval('checkAppUpdate(true)');
  ok('浏览器里点检查：提示仅 App 内可用', w.eval('UPD.phase') === 'error' && /仅在 App 内可用/.test($(w, 'updateHint').textContent) && /不支持应用内更新/.test($(w, 'updateStatus').textContent));
  ok('浏览器里版本号从「关于」文案兜底读取', w.eval('UPD.currentVer') === '0.10.79');
}

// ---------- 7. 静态检查：页面/脚本/原生/发布 ----------
{
  ok('index.html：设置页有 #updateGroup 与更新结果框', /id="updateGroup"/.test(indexHtml) && /id="updateBox"/.test(indexHtml) && /id="updateActionBtn"/.test(indexHtml));
  ok('index.html：09-update.js 在 06-ui.js 之前加载（bootStep 才调得到 initAppUpdate）', indexHtml.indexOf('js/09-update.js') > 0 && indexHtml.indexOf('js/09-update.js') < indexHtml.indexOf('js/06-ui.js'));
  ok('index.html：设置磁贴红点样式 .upd-avail', /#settingsTile\.upd-avail > \.fd-tab::after/.test(indexHtml));
  ok('06-ui.js：启动链里有 update 步骤', /bootStep\('update'/.test(fs.readFileSync(path.join(WEB, 'js/06-ui.js'), 'utf8')));
  ok('02-state.js：进设置页会重画更新状态', /renderUpdateUI\(\)/.test(fs.readFileSync(path.join(WEB, 'js/02-state.js'), 'utf8')));
  ok('09-update.js：不含老 WebView(Chrome84) 不支持的语法', !/\|\|=|\?\?=|\.replaceAll\(|Object\.hasOwn|\.replaceChildren|\.at\(/.test(updateSrc));
  ok('AndroidManifest：REQUEST_INSTALL_PACKAGES + UpdateProvider + queries', /REQUEST_INSTALL_PACKAGES/.test(manifestSrc) && /android:name="\.UpdateProvider"/.test(manifestSrc) && /android:authorities="com\.cicp\.jwxt\.updates"/.test(manifestSrc) && /package-archive/.test(manifestSrc));
  ok('MainActivity：JS 桥 6 个 update 方法齐全', ['updateInfo', 'updateFetch', 'updateDownload', 'updateInstall', 'updateFileState', 'updateClearDownloads'].every(n => new RegExp('@JavascriptInterface\\s+public [^\\n]+ ' + n + '\\(').test(mainSrc)));
  ok('MainActivity：onResume 调 onResumeFromOwner（授权后自动续装）', /appUpdater\.onResumeFromOwner\(\)/.test(mainSrc));
  ok('AppUpdater：清单/安装包都走 releases/latest/download（不走 GitHub API 限流）', /releases\/latest\/download\/update\.json/.test(updaterSrc) && /releases\/latest\/download\//.test(updaterSrc) && !/api\.github\.com/.test(updaterSrc));
  ok('AppUpdater：下载后校验 sha256 + 包名 + 签名', /sha256/.test(updaterSrc) && /verifyApk/.test(updaterSrc) && /安装包签名校验失败/.test(updaterSrc));
  ok('AppUpdater：Android 8+ 未授权时跳「允许安装未知应用」', /ACTION_MANAGE_UNKNOWN_APP_SOURCES/.test(updaterSrc) && /canRequestPackageInstalls/.test(updaterSrc));
  ok('UpdateProvider：只读打开 files/updates 下的 apk', /ParcelFileDescriptor\.MODE_READ_ONLY/.test(providerSrc) && /MODE_READ_ONLY/.test(providerSrc) && /getFilesDir\(\), "updates"/.test(providerSrc));
  ok('publish-release.sh：上传 APK + update.json 到 Release', /update\.json/.test(publishSrc) && /gh release (create|upload|edit)/.test(publishSrc) && /sha256/.test(publishSrc));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);