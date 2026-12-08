// 真 DOM 测试台（#13）：jsdom 加载真实 index.html + 全部分片脚本，
// Android 桥按路径返回 fixtures。测的是真实调用链，不是字符串切出来的函数。
// fixtures 含真实师生信息，不入库（tests/fixtures/ 已 gitignore）；缺失时冒烟测试自动 skip。
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const FIX = path.join(ROOT, 'tests', 'fixtures');

function fixturesReady() {
  try {
    return ['theory-2026f.html', 'kbxx-class.html', 'kbxx-classroom.html', 'kbxx-teacher.html', 'kbxx-teacher-all.html']
      .every(f => fs.existsSync(path.join(FIX, f)));
  } catch (e) { return false; }
}

function fixtureFor(url, body) {
  let pn = url;
  try { pn = new URL(url).pathname; } catch (e) {}
  const read = f => fs.readFileSync(path.join(FIX, f), 'utf-8');
  if (pn.includes('/xskb/xskb_list.do')) return read('theory-2026f.html');
  if (pn.includes('/kbcx/kbxx_xzb_ifr')) return read('kbxx-class.html');
  if (pn.includes('/kbcx/kbxx_classroom_ifr')) return read('kbxx-classroom.html');
  if (pn.includes('/kbcx/kbxx_teacher_ifr')) {
    const named = /skjs=[^&]+/.test(body || '') && !/skjs=&/.test(body || '');
    return read(named ? 'kbxx-teacher.html' : 'kbxx-teacher-all.html');
  }
  if (pn.includes('mainV_index.jsp') || pn.includes('xsMainV')) return '<html><body>个人中心 欢迎</body></html>';
  if (pn.includes('/Logon.do') && url.includes('flag=sess')) return 'abc#111';
  return '<html><body></body></html>';
}

async function boot(opts = {}) {
  const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf-8');
  const dom = new JSDOM(html, {
    url: 'file://' + WEB + '/index.html',
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(window) {
      // file:// 源下 jsdom 的 localStorage 不可用，用内存版替代
      const store = {};
      const ls = {
        getItem: k => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: k => { delete store[k]; },
        clear: () => { for (const k in store) delete store[k]; },
        key: i => Object.keys(store)[i] || null,
        get length() { return Object.keys(store).length; },
      };
      Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
      window.Android = {
        httpRequest(method, url, body) { return fixtureFor(url, body); },
        requestAsync(id, method, url, body) {
          if (opts.asyncBroken) throw new Error('Error invoking requestAsync: Java exception was raised during method invocation');
          setTimeout(() => {
            let data = '', err = '';
            try { data = fixtureFor(url, body); } catch (e) { err = e.message; }
            try { window.__netDone && window.__netDone(id, err, data); } catch (e) {}
          }, 1);
        },
        requestListAsync(id, method, url, body) {
          if (!opts.listBridge) throw new Error('no requestListAsync');
          setTimeout(() => {
            let payload = '', err = '';
            try {
              const html = fixtureFor(url, body);
              const scan = window.scanRows ? window.scanRows(html) : null;
              if (!scan) err = 'SCAN_FALLBACK';
              else payload = JSON.stringify(scan);
            } catch (e) { err = e.message; }
            try { window.__listDone && window.__listDone(id, err, payload); } catch (e) {}
          }, 1);
        },
        showNativeLogin() {},
        showNotification() {},
        setNotifySound() {},
        openBrowser() {},
        openInApp() {},
        getDeviceInfo() { return '{}'; },
      };
      window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      window.requestIdleCallback = window.requestIdleCallback || (cb => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1));
      window.scrollTo = () => {};
      try { window.localStorage.setItem('jwxt_login', '1'); } catch (e) {}
    },
  });
  const w = dom.window;
  await new Promise(r => setTimeout(r, 3000));
  if (opts.loggedIn !== false) {
    try { w.S.loggedIn = true; } catch (e) {}
  }
  return { w, dom, close: () => dom.window.close() };
}

module.exports = { boot, fixtureFor, fixturesReady, ROOT, WEB, FIX };