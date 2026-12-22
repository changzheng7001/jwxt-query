// V351：官网打开与返回回退旧管线（根因修复）。
// 根因：V347 让前端返回栈接管系统返回键，但官网（应用内打开）加载在主 WebView 里，
// 官网页上没有 __jwxtBack → 一律 'exit' → 一按返回就退 App；
// V349 改独立 WebActivity 又丢了 InAppOpen 的会话预热/手机适配/登录兜底管线
// （二级页跳登录、页面拖不动），独立窗口深色主题还带来黑边。
// 修法：openInApp 回退 InAppOpen.open；返回键按当前 URL 分流；WebActivity/Manifest 回退旧版。
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const act = read('cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/MainActivity.java');
const web = read('cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/WebActivity.java');
const inapp = read('cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/InAppOpen.java');
const cwc = read('cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/CookieWebClient.java');
const man = read('cicp-jwxt-android/app/src/main/AndroidManifest.xml');
const idx = read('jwxt-webapp/index.html');
const render = read('jwxt-webapp/js/05-render.js');
const query = read('jwxt-webapp/js/04-query.js');

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? '✓' : '✗') + ' ' + name); };

// ---------- 打开官网：回退旧管线 ----------
ok('openInApp 回退为 InAppOpen.open（主 WebView 原位加载）', /InAppOpen\.open\(MainActivity\.this, url\)/.test(act));
ok('openInApp 不再启动独立 WebActivity（inapp extra 已删）', !/putExtra\("inapp", true\)/.test(act) && !/WebActivity\.class/.test(act));
ok('openInApp 记原生日志', /diagLog\("openInApp", "InAppOpen url="/.test(act));
ok('InAppOpen 管线完整：会话预热 + 登录兜底 + 手机适配客户端', /xsMain\.jsp/.test(inapp) && /isLoginPage/.test(inapp) && /new CookieWebClient\(CICP_HOST, cookie, top, bottom\)/.test(inapp) && /setUserScript\(userCss, userJs\)/.test(inapp));
ok('CookieWebClient 手机适配注入仍在（隐藏侧栏 / 满宽 / 换行）', /MOBILE_JS/.test(cwc) && /sidebar/.test(cwc));
ok('官网页背景由 CookieWebClient 管（App 页透明），没有硬塞白底/黑底到打开管线', /0x00000000/.test(cwc) && !/setBackgroundColor\(Color\.WHITE\)/.test(act));

// ---------- 返回键：按 URL 分流 ----------
const backSrc = act.slice(act.indexOf('public void onBackPressed()'), act.indexOf('private void exitApp()'));
ok('返回键先看当前 URL 是不是 App 自己的页面', /webView\.getUrl\(\)/.test(backSrc) && /file:\/\/\/android_asset\//.test(backSrc));
ok('官网页：走 WebView 历史回上一页（V347 之前的老办法）', /canGoBack\(\)/.test(backSrc) && /goBack\(\)/.test(backSrc) && /site goBack/.test(backSrc));
ok('官网页没有历史才退出，且不会去问 __jwxtBack', (() => {
  const iSite = backSrc.indexOf('if (!appPage)');
  const iAsk = backSrc.indexOf('evaluateJavascript');
  return iSite > 0 && iAsk > iSite && /site exit/.test(backSrc);
})());
ok('App 页：仍走前端返回栈 __jwxtBack（V347 能力保留）', /__jwxtBack/.test(backSrc) && /backPending/.test(backSrc) && /value\.contains\("exit"\)/.test(backSrc));

// ---------- 回到 App 后落回原页面（既有机制，未被破坏） ----------
ok('打开官网前先 saveReturnState（记录当前页面/查询条件）', /saveReturnState\(\)/.test(render) && /jwxt_return_state/.test(query));
ok('启动时 takeReturnState → restoreReturnState 落回原页面', /takeReturnState\(\)/.test(query) && /restoreReturnState\(_st\)/.test(query));
ok('页面隐藏/被回收前也补记一次返回状态', /pagehide/.test(query) && /visibilitychange/.test(query));

// ---------- WebActivity / Manifest 回退到改动前 ----------
ok('WebActivity 与旧版（git HEAD）完全一致', (() => {
  try {
    const head = execSync('git show HEAD:cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/WebActivity.java', { cwd: ROOT }).toString();
    return head === web;
  } catch (e) { return false; }
})());
ok('WebActivity 主题回退为旧的 Theme.NoTitleBar（仅 native=1 诊断页使用）', /android:name="\.WebActivity"[\s\S]{0,260}android:theme="@android:style\/Theme\.NoTitleBar"/.test(man));
ok('V349/V350 给 WebActivity 加的 inappMode/logDiag/白底全部退场', !/inappMode/.test(web) && !/logDiag/.test(web) && !/Color\.WHITE/.test(web));

// ---------- 版本 ----------
const _vnum = Number((idx.match(/id="appVNum">V(\d+)/) || [])[1] || 0);
ok('版本不低于 V351（当前 V' + _vnum + '）', _vnum >= 351 && new RegExp('v0\\.10\\.\\d+ · V' + _vnum).test(idx));

console.log(`\n${pass} 过 / ${fail} 挂`);
process.exit(fail ? 1 : 0);