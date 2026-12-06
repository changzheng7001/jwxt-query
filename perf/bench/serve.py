#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""闪电测速台：把 jwxt-webapp 起成本地站点，用真实 fetch 喂教务样本。

要点：
- 样本走 HTTP（/fixture），所以网络限速对它同样生效，不会出现「本地不限速」的假收益。
- 桥按真实异步协议实现：requestAsync → 后台 fetch → window.__netDone。
- ?perf=browse&type=teacher 会在页面就绪后自动发起「全校名录浏览」，
  让导航起点≈操作起点，便于用统一的 ready 判定。
用法：python3 perf/bench/serve.py --port 8080 [--web <目录>]
"""
import argparse
import http.server
import json
import os
import socketserver
import threading
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parent.parent.parent
FIX = ROOT / 'tests' / 'fixtures'

FIXMAP = {
    'teacher': 'kbxx-teacher-all.html',
    'class': 'kbxx-class.html',
    'classroom': 'kbxx-classroom.html',
    'course': 'kbxx-class.html',
    'theory': 'theory-2026f.html',
}

INJECT = """
<script>
(function () {
  var Q = new URLSearchParams(location.search);
  window.__perfFreeze = { maxGap: 0, last: performance.now(), beats: 0 };
  (function beat() {
    var n = performance.now();
    var f = window.__perfFreeze;
    if (f.beats > 0) f.maxGap = Math.max(f.maxGap, n - f.last);
    f.last = n; f.beats++;
    setTimeout(beat, 16);
  })();
  function fixtureKey(url, body) {
    var u = String(url);
    if (u.indexOf('kbxx_teacher_ifr') >= 0) return 'teacher';
    if (u.indexOf('kbxx_xzb_ifr') >= 0) return 'class';
    if (u.indexOf('kbxx_classroom_ifr') >= 0) return 'classroom';
    if (u.indexOf('kbxx_kc_ifr') >= 0) return 'course';
    if (u.indexOf('xskb_list') >= 0) return 'theory';
    return '';
  }
  /* __SCAN_ROWS__ 由服务端从被测 js/03-parse.js 里原样抽出后替换进来，
     保证测速台后台线程用的扫描逻辑与 App 完全同源。 */
  var __workerSrc = '__SCAN_ROWS__' +
    'self.onmessage=function(e){' +
    'fetch(e.data.href).then(function(r){return r.arrayBuffer();}).then(function(buf){' +
    'var t=new TextDecoder("utf-8").decode(buf);' +
    'if(e.data.list){var s=(typeof scanRows==="function")?scanRows(t):null;' +
    'self.postMessage({id:e.data.id,list:true,payload:s?JSON.stringify(s):""});}' +
    'else{self.postMessage({id:e.data.id,t:t});}' +
    '}).catch(function(err){self.postMessage({id:e.data.id,list:e.data.list,err:String(err&&err.message||err)});});};';
  var __decWorker = new Worker(URL.createObjectURL(new Blob([__workerSrc], { type: 'text/javascript' })));
  __decWorker.onmessage = function (e) {
    if (e.data.err) {
      if (e.data.list) window.__listDone(e.data.id, e.data.err, '');
      else window.__netDone(e.data.id, e.data.err, '');
      return;
    }
    if (e.data.list) {
      window.__perfNet.bytes += (e.data.payload || '').length;
      window.__perfRecvAt = performance.now();
      window.__listDone(e.data.id, e.data.payload ? '' : 'SCAN_FALLBACK', e.data.payload || '');
      return;
    }
    window.__perfNet.bytes += e.data.t.length;
    window.__perfRecvAt = performance.now();
    window.__netDone(e.data.id, '', e.data.t);
  };
  window.__perfNet = { calls: 0, bytes: 0 };
  window.Android = {
    requestAsync: function (id, method, url, body) {
      var k = fixtureKey(url, body);
      window.__perfNet.calls++;
      if (!k) { setTimeout(function(){ window.__netDone(id, '', '<html><body></body></html>'); }, 0); return; }
      /* 口径对齐真机：Android 侧是在 Java 后台线程下载+解码，JS 主线程只负责接过成品字符串。
         所以这里 fetch 仍走页面（受同一网络限速），但把 3MB 的 UTF-8 解码放进 Worker，
         不让「本不该记在 JS 主线程头上」的解码时间冒充成界面冻结。 */
      __decWorker.postMessage({ id: id, href: location.origin + '/fixture?k=' + k });
    },
    requestListAsync: function (id, method, url, body) {
      var k = fixtureKey(url, body);
      window.__perfNet.calls++;
      if (!k) { setTimeout(function () { window.__listDone(id, 'SCAN_FALLBACK', ''); }, 0); return; }
      __decWorker.postMessage({ id: id, href: location.origin + '/fixture?k=' + k, list: true });
    },
    httpRequest: function (method, url, body) { return '<html><body></body></html>'; },
    getStatusBarHeight: function () { return 84; },
    getSystemDarkMode: function () { return false; },
    setStatusTheme: function () {},
    showNativeLogin: function () {},
    showNotification: function () { return true; },
    openInApp: function () {},
    openBrowser: function () {},
    clearSession: function () {}
  };
  window.addEventListener('load', function () {
    try { localStorage.setItem('jwxt_login', '1'); } catch (e) {}
    setTimeout(function () {
      try { if (typeof S !== 'undefined') S.loggedIn = true; } catch (e) {}
      var mode = Q.get('perf');
      if (mode === 'settings') {
        /* 复现真机操作：先建缓存（模拟以前查过一次），进设置页，再点「全校教师」（不带刷新）
           —— 这条路径走缓存命中，是同步渲染，与主页面首次查询完全不是同一条 */
        window.__perfFreeze = { maxGap: 0, last: performance.now(), beats: 0 };
        openBrowse(Q.get('type') || 'teacher', true).then(function () {
          setTimeout(function () {
            closeBrowse && closeBrowse();
            showTab('settings');
            setTimeout(function () {
              window.__perfT0 = performance.now();
              window.__perfFreeze = { maxGap: 0, last: performance.now(), beats: 0 };
              openBrowse(Q.get('type') || 'teacher');
            }, 700);
          }, 800);
        });
        return;
      }
      if (mode === 'browse') {
        window.__perfT0 = performance.now();
        /* 冻结只统计操作窗口内的，不含首屏加载 */
        window.__perfFreeze = { maxGap: 0, last: performance.now(), beats: 0 };
        try { openBrowse(Q.get('type') || 'teacher', true); } catch (e) { window.__perfErr = String(e); }
      }
    }, 1500);   /* 真机上用户是看完首屏几秒后才点名录，不是加载完 120ms 就点；
                   这里留出空闲预热的窗口，A/B 双方一致 */
  });
})();
</script>
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    web = None

    def log_message(self, *a):
        pass

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/fixture':
            k = (parse_qs(u.query).get('k') or [''])[0]
            name = FIXMAP.get(k)
            if not name:
                self.send_error(404)
                return
            data = (FIX / name).read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(data)
            return
        rel = u.path.lstrip('/') or 'index.html'
        p = (self.web / rel).resolve()
        if not str(p).startswith(str(self.web.resolve())) or not p.is_file():
            self.send_error(404)
            return
        data = p.read_bytes()
        if rel == 'index.html':
            text = data.decode('utf-8')
            src = ''
            try:
                js = (self.web / 'js' / '03-parse.js').read_text(encoding='utf-8')
                a = js.index('function scanRows(html) {')
                b = js.index('\n}\n', a) + 3
                src = js[a:b].replace('\\', '\\\\').replace("'", "\\'").replace('\n', '\\n')
            except Exception:
                src = ''
            text = text.replace('</head>', INJECT.replace('__SCAN_ROWS__', src) + '</head>', 1)
            data = text.encode('utf-8')
        ctype = 'text/html; charset=utf-8'
        if rel.endswith('.js'):
            ctype = 'application/javascript; charset=utf-8'
        elif rel.endswith('.css'):
            ctype = 'text/css; charset=utf-8'
        elif rel.endswith('.png'):
            ctype = 'image/png'
        elif rel.endswith('.gif'):
            ctype = 'image/gif'
        elif rel.endswith('.jpg') or rel.endswith('.jpeg'):
            ctype = 'image/jpeg'
        elif rel.endswith('.webp'):
            ctype = 'image/webp'
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8080)
    ap.add_argument('--web', default=str(ROOT / 'jwxt-webapp'))
    args = ap.parse_args()
    Handler.web = Path(args.web)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(('127.0.0.1', args.port), Handler) as httpd:
        print('serving', Handler.web, 'on', args.port, flush=True)
        httpd.serve_forever()


if __name__ == '__main__':
    main()