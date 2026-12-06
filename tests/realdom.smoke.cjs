// 真 DOM 冒烟（#13）：首启无白屏 / 查询全链路 / 磁贴与设置页 / 状态机 / 密码开关。
// fixtures 缺失时自动 skip（fixtures 含真实师生信息，不入库）。
const { boot, fixturesReady } = require('./helpers/realdom.cjs');

(async () => {
  if (!fixturesReady()) {
    console.log('SKIP: tests/fixtures/ 缺失（真实师生信息不入库）。放置 fixtures 后重跑。');
    process.exit(0);
  }
  const { w, close } = await boot({});
  let pass = 0, fail = 0;
  const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? '✓' : '✗') + ' ' + n); };
  const throws = (code) => { try { w.eval(code); return false; } catch (e) { return true; } };

  // 首启
  ok('首启正文解锁（无白屏遮罩）', !w.document.body.classList.contains('booting'));
  ok('启动链无失败步骤', (w.eval('window.__bootFailed || []')).length === 0);

  // 查询全链路（真实 doQuery → showView → renderResult）
  const res = await w.eval(`doQuery('self', {})`);
  ok('self 解析 24 条', res && res.courses && res.courses.length === 24);
  w.eval(`showView('result', true)`);
  w.eval(`renderResult('self', ${JSON.stringify(res)})`);
  await new Promise(r => setTimeout(r, 300));
  ok('结果区非空', w.document.getElementById('resultContent').innerHTML.trim().length > 0);
  ok('view=result 合法', w.eval('S.view') === 'result');

  // 磁贴与设置页
  ok('右缘磁贴已搬出 main', w.eval(`document.getElementById('settingsTile').parentElement === document.body`));
  w.eval(`showTab('settings')`);
  ok('设置页 main inert', w.document.getElementById('main').inert === true);
  ok('浮层不在 inert 子树内', w.eval(`document.getElementById('browseSection').parentElement === document.body`));
  w.eval(`showTab('main')`);
  ok('回主页 inert 解除', w.document.getElementById('main').inert === false);

  // 状态机
  ok('非法视图抛错', throws(`showView('bogus')`));
  ok('非法 tab 抛错', throws(`showTab(undefined)`));

  // 密码开关（#1 回归）
  w.localStorage.setItem('jwxt_remember_pwd', '0');
  w.eval(`netFetch = function(m, p) { return Promise.resolve(p.indexOf('flag=sess') >= 0 ? 'QRSTUVWXYZabcdef#2103120011223300' : '<html><body>welcome mainV_index</body></html>'); }`);
  await w.eval(`doLogin('20230001', 'secret-X')`);
  ok('开关关闭不写密码', !('password' in JSON.parse(w.localStorage.getItem('jwxt_creds') || '{}')));

  console.log(`\n${pass} 过 / ${fail} 挂`);
  close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });