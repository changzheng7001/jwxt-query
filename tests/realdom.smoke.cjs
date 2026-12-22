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

  // 理论课表解析：以“实验”开头的课程名不能被当成“实验:34”这类学时备注丢掉
  const synth = '<table id="timetable">' +
    [0,1,2,3,4,5].map(r => '<tr><th>第'+(r+1)+'节</th>' + [0,1,2,3,4,5,6].map(c => {
      if (r !== 2 || c !== 2) return '<td></td>';
      return '<td><div class="kbcontent"><font>实验心理学</font><br><font title="教师">杜梦</font><br><font title="周次(节次)">1-17(周)[03-04节]</font><br><font title="教室">3-306（26劳动改造班）</font><br><font>(讲课:34)</font></div></td>';
    }).join('') + '</tr>').join('') + '</table>';
  const parsedTheory = w.eval('parseTheorySchedule(' + JSON.stringify(synth) + ')');
  ok('“实验心理学”不被备注过滤误杀', parsedTheory.courses.some(c => c.name === '实验心理学' && c.period === '0304' && c.week === '1-17'));
  ok('“讲课:34”学时备注仍被过滤', !parsedTheory.courses.some(c => /讲课/.test(c.name)));

  // V344：考试格改版（去日期、上下虚线时间、点击弹考试详情）与诊断日志
  w.localStorage.setItem(w.eval('CK')+'exam_v344test', JSON.stringify({ pv: w.eval('PARSER_VER'), at: Date.now(), data: { semester: '2026-2027-1', exams: [{ '课程名称': '测试考试', '考场': '3-408（测试班）', '考试时间': '2027-01-05 09:00~11:00', '考试场次': '老生期末考试003', '课程编号': '9999999' }] } }));
  w.eval(`if (typeof _cacheMemClear === 'function') _cacheMemClear();`);
  const exs = w.eval(`examSlotEntries(19, '2026-2027-1')`);
  ok('考试格按周取到且保留原始教务行', exs.length === 1 && exs[0].row && exs[0].row['课程编号'] === '9999999');
  ok('考试格起止钟点正确', exs[0].startLabel === '9:00' && exs[0].endLabel === '11:00');
  const gh = w.eval(`gridButtonsHtml({cells:[]}, false, '2026-2027-1', 'self', 19)`);
  ok('考试格去掉日期、保留上下时间虚线', gh.indexOf('ex-date') < 0 && gh.indexOf('ex-guide-top') >= 0 && gh.indexOf('ex-guide-bottom') >= 0 && gh.indexOf('showGridExam(0)') >= 0);
  w.eval(`window.__capExam = null; window.__origOpenExamRow = openExamDetailRow; openExamDetailRow = function(r){ window.__capExam = r; }; showGridExam(0); openExamDetailRow = window.__origOpenExamRow;`);
  ok('点考试格走考试详情弹层且带原始行', w.eval('window.__capExam && window.__capExam["课程名称"] === "测试考试"'));
  w.localStorage.removeItem(w.eval('CK')+'exam_v344test');
  const beforeLog = w.eval('window.__JSLOG.length');
  w.eval(`__logPush('uncaught', 'V344自测日志')`);
  ok('运行日志落盘且可拼成文本', w.eval('window.__JSLOG.length') === beforeLog + 1 && w.eval(`localStorage.getItem('jwxt_jslog_v1').indexOf('V344自测日志') >= 0`) && w.eval(`buildErrorLogText().indexOf('V344自测日志') >= 0`));
  ok('报错横幅带复制日志按钮', (w.eval(`showErrorBanner('V344自测')`), w.document.getElementById('errorBox').innerHTML.indexOf('复制日志') >= 0 && !w.document.getElementById('errorBox').classList.contains('hidden')));

  // V345：成绩查询 / 选课结果改为玻璃卡片
  const tmp = w.document.createElement('div');
  w.eval(`renderScorePane(document.getElementById('resultContent'), {courses:[{semester:'2024-秋季',name:'课程甲',grade:'82',credit:3,gpa:3.3,courseNature:'公共必修课',code:'1102010'},{semester:'2024-秋季',name:'课程乙',grade:'52',credit:2,gpa:0,courseNature:'专业必修课',code:'1102020'},{semester:'2026-春季',name:'课程丙',grade:'良',credit:1,gpa:3.5,courseNature:'公共任选课',code:'1102030'}]})`);
  const scoreHtml = w.document.getElementById('resultContent').innerHTML;
  ok('成绩查询渲染为卡片列表（无旧表格）', scoreHtml.indexOf('score-list') >= 0 && scoreHtml.indexOf('score-card fail') >= 0 && scoreHtml.indexOf('score-sem') >= 0 && scoreHtml.indexOf('<table') < 0);
  ok('成绩汇总含课程/学分/挂科', w.document.querySelectorAll('.score-summary b').length === 3 && w.document.querySelector('.score-summary b.bad') !== null);
  w.eval(`renderElectivesPane(document.getElementById('resultContent'), {electives:[{'序号':'1','课程名称':'课程甲','考核方式':'考查','课程编号':'1310020','上课教师':'张三,李四','总学时':'60','学分':'2','课程属性':'必修','课程性质':'公共必修课'},{'序号':'2','课程名称':'课程乙','考核方式':'考试','课程编号':'1310021','上课教师':'','总学时':'34','学分':'2','课程属性':'必修','课程性质':'公共必修课'}]})`);
  const elHtml = w.document.getElementById('resultContent').innerHTML;
  ok('选课结果渲染为卡片列表且保留课程页入口', elHtml.indexOf('el-list') >= 0 && elHtml.indexOf('el-card') >= 0 && elHtml.indexOf('openElectiveCourse(0)') >= 0 && elHtml.indexOf('<table') < 0);
  ok('选课卡片教师顿号合并、字段齐全', elHtml.indexOf('张三、李四') >= 0 && elHtml.indexOf('1310020') >= 0 && elHtml.indexOf('60 学时') >= 0 && elHtml.indexOf('公共必修课') >= 0);
  ok('考试课的考核方式标签标红（考查不标）', elHtml.indexOf('<span class="el-tag exam">考试</span>') >= 0 && elHtml.indexOf('<span class="el-tag">考查</span>') >= 0);

  // V348：结果卡片（考试/成绩/选课，含深色与经典皮肤）去掉外部投影，只留内阴影，避免卡片间叠成灰带
  const sheetText = [...w.document.querySelectorAll('style')].map(n => n.textContent).join('\n');
  const outerShadows = [];
  const cardRuleRe = /([^{}]*\.(?:exam|score|el)-card[^{}]*)\{([^{}]*)\}/g;
  let cm;
  while ((cm = cardRuleRe.exec(sheetText))) {
    const decl = (cm[2].match(/box-shadow\s*:([^;}]+)/) || [])[1];
    if (!decl) continue;
    decl.split(/,(?![^()]*\))/).map(x => x.trim()).filter(x => x && !/inset/.test(x)).forEach(x => outerShadows.push(cm[1].trim() + ' → ' + x));
  }
  ok('结果卡片不再带外部投影（只剩 inset）', outerShadows.length === 0, outerShadows.join(' | '));
  w.eval(`renderExamPane(document.getElementById('resultContent'), {exams:[{'课程名称':'刑法学','考场':'3-408','考试时间':'2027-01-05 09:00~11:00','授课教师':'张三'},{'课程名称':'监狱学基础理论','考场':'2-201','考试时间':'2027-01-07 14:30~16:30','授课教师':'李四'}]})`);
  const examHtml = w.document.getElementById('resultContent').innerHTML;
  ok('考试安排渲染为玻璃卡片列表', examHtml.indexOf('exam-list') >= 0 && examHtml.indexOf('exam-card') >= 0 && w.document.querySelectorAll('.exam-card').length === 2 && examHtml.indexOf('<table') < 0);

  console.log(`\n${pass} 过 / ${fail} 挂`);
  close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });