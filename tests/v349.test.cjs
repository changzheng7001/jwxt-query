// V349（在 V348 基础上只做前六点）：
// ① 进入课程页的文字虚线；② 课程页点标题回课表并画涂鸦手绘圈；
// ③ 考试详情全格可复制、可查询格子点击跳转；④ 选课结果点格子弹课程详情 + 标签配色；
// ⑤ 成绩查询合并同课多次考试 + 详情面板 + 标签配色；⑥ 官网返回、强停空缓存自愈、日志扩围。
const fs = require('fs');
const path = require('path');
const { boot, fixturesReady } = require('./helpers/realdom.cjs');

const ROOT = path.join(__dirname, '..');

(async () => {
  if (!fixturesReady()) { console.log('SKIP: fixtures 缺失'); process.exit(0); }
  const { w, close } = await boot({});
  let pass = 0, fail = 0;
  const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? '✓' : '✗') + ' ' + name); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const text = sel => { const e = w.document.querySelector(sel); return e ? e.textContent : ''; };
  const styles = () => [...w.document.querySelectorAll('style')].map(n => n.textContent).join('\n');

  // ---------- 1. 进入课程页的文字带虚线（不是实线）下划线；课程页标题可点定位 ----------
  const css = styles();
  ok('选课结果课程入口文字带虚线下划线', /\.el-name span[^{]*\{[^}]*text-decoration:\s*underline dashed/.test(css));
  ok('考试/成绩详情课程名与「查看课程」带虚线下划线', /\.exam-dname-btn span/.test(css) && /\.dt-link-text/.test(css) && /underline dashed/.test(css));
  ok('课程页标题按钮可点定位课表', /\.study-title-btn/.test(css) && w.eval('typeof locateCourseInSchedule') === 'function' && w.eval('typeof drawLocateRing') === 'function');
  ok('定位前先给课程页压返回快照（返回先回课程页）', /leaveCourseForJump/.test(w.eval('locateGotoSchedule.toString()')));

  // ---------- 2. 手绘毛笔圈（素材图 + 逐帧画出动画）+ 淡出 ----------
  const ringSrc = w.eval('drawLocateRing.toString()');
  ok('圈用真实毛笔素材 PNG（单圈，不再现画双圈 SVG）', /assets\/locate-ring\.png/.test(ringSrc) && /ring-img/.test(ringSrc) && !/ring-main|ring-echo|ring-tail|ring-pen|doodleRingPoints|handDrawnRingPath/.test(ringSrc));
  ok('圈用 rAF 逐帧揭开 conic-gradient 遮罩（不是 CSS transition）', /requestAnimationFrame/.test(ringSrc) && /conic-gradient/.test(ringSrc) && /webkitMaskImage/.test(ringSrc) && /maskImage/.test(ringSrc) && /SWEEP/.test(ringSrc));
  ok('圈有画出、停留、淡出完整节奏并移除节点', /HOLD/.test(ringSrc) && /FADE/.test(ringSrc) && /classList\.add\('out'\)/.test(ringSrc) && /\.locate-ring\.out/.test(css) && /\.ring-img/.test(css));
  // 分类讨论：跳到该学期「第一个有该门课程的那一周」（晚开课从第 5 周开始 → 第 5 周）
  const locSem = w.eval('selectedSemester()');
  w.eval(`window.__origRunQuery = runQuery; window.__origDrawRing = drawLocateRing; window.__ringNode = null; window.__qState = null;
    window.drawLocateRing = function(n){ window.__ringNode = n; };
    window.runQuery = async function(){
      window.__qState = { type: S.queryType, week: document.getElementById('queryWeek').value, form: S.scheduleForm, view: S.scheduleView };
      var occ = {name:'晚开课程', teacher:'王五', weekday:2, period:'0304', period_label:'第3-4节', week:'第5-12周', classroom:'1-101', code:'5555', classes:'', occurrenceWeek: 5};
      var node = document.createElement('div'); node.className='demo-course'; node.setAttribute('data-grid-index','0'); node.id='fakeCell';
      var rc = document.getElementById('resultContent'); if (rc) rc.innerHTML = '';
      (rc || document.body).appendChild(node);
      S.gridCourses = [occ];
      return true;
    };`);
  await w.eval(`(async function(){
    if (typeof clearLocateRing === 'function') clearLocateRing();
    S.coursePage = {course:{name:'晚开课程', code:'5555'}, semester:'${locSem}', type:'electives', scope:activeAccountScope()};
    setCache(cacheKey('self',{semester:'${locSem}'})+'_all', {courses:[{name:'晚开课程', teacher:'王五', weekday:2, period:'0304', period_label:'第3-4节', week:'第5-12周', classroom:'1-101', code:'5555'}]});
    await locateCourseInScheduleRun();
  })()`);
  await sleep(320);
  const qs = w.eval('window.__qState');
  ok('定位切到该学期我的课表并跳到最早出现的那一周（第 5 周）', !!qs && qs.type === 'self' && qs.week === '5' && qs.form === 'grid' && qs.view === 'week');
  ok('定位后找到课程格子并触发画圈', w.eval('window.__ringNode && window.__ringNode.id') === 'fakeCell');
  w.eval("runQuery = window.__origRunQuery; drawLocateRing = window.__origDrawRing; S.coursePage = null; S.gridCourses = [];");

  // ---------- 3. 成绩查询：多次不及格合并 + 详情 + 标签配色 ----------
  const scoreData = { courses: [
    { semester: '2025-秋季', name: '高等数学', grade: '52', credit: 4, gpa: 0, examType: '考试', courseNature: '公共任选课', code: '1001', examNature: '正常考试', hours: '64' },
    { semester: '2026-春季', name: '高等数学', grade: '78', credit: 4, gpa: 2.8, examType: '考试', courseNature: '公共任选课', code: '1001', examNature: '补考', hours: '64', retakeSemester: '2026-春季' },
    { semester: '2025-秋季', name: '摄影基础', grade: '66', credit: 2, gpa: 2.2, examType: '考查', courseNature: '专业任选课', code: '2002', hours: '32' }
  ] };
  w.eval(`showView('result', true); renderResult('score', ${JSON.stringify(scoreData)});`);
  await sleep(80);
  ok('成绩查询：同一门课的两次成绩合并为一个格子', w.document.querySelectorAll('#resultContent .score-card').length === 2);
  ok('成绩查询：合并格子里列出两次考试（52 / 78）', w.document.querySelectorAll('#resultContent .score-card .score-attempt').length === 2 && text('#resultContent .score-attempts').indexOf('52') >= 0 && text('#resultContent .score-attempts').indexOf('78') >= 0);
  ok('成绩查询：合并格右侧显示最终通过成绩 78', /78/.test(text('#resultContent .score-grade')));
  ok('成绩查询：考试标签标红', !!w.document.querySelector('#resultContent .el-tag.exam') && /考试/.test(text('#resultContent .el-tag.exam')));
  ok('成绩查询：公共任选标黄、专业任选标蓝', /公共任选课/.test(text('#resultContent .el-tag.yellow')) && /专业任选课/.test(text('#resultContent .el-tag.blue')));
  w.eval('openScoreDetail(0)'); await sleep(60);
  ok('点成绩格子弹出成绩详情面板', w.document.getElementById('detailSection').classList.contains('sheet-visible') && w.document.getElementById('detailSection').innerHTML.indexOf('各次成绩') >= 0);
  const scoreFields = [...w.document.querySelectorAll('#detailSection .exam-dfield.dt-field')];
  ok('成绩详情字段都是可长按复制的格子', scoreFields.length >= 6 && scoreFields.every(f => f.getAttribute('data-v')));
  ok('成绩详情各次成绩也是可长按复制的格子', [...w.document.querySelectorAll('#detailSection .score-attempt-row.dt-field')].length === 2 && [...w.document.querySelectorAll('#detailSection .score-attempt-row')].every(f => f.getAttribute('data-v')));
  w.eval('openScoreCourseDetail()'); await sleep(60);
  ok('成绩详情点课程名弹出课程详情面板', w.document.getElementById('detailSection').innerHTML.indexOf('查看课程') >= 0 && w.document.getElementById('detailSection').innerHTML.indexOf('高等数学') >= 0);
  w.eval('closeDetail()');

  // ---------- 4. 选课结果：点格子弹课程详情 + 标签配色 ----------
  const elData = { electives: [
    { '序号': '1', '课程名称': '课程乙', '考核方式': '考试', '课程编号': '1310021', '上课教师': '张三,李四', '总学时': '34', '学分': '2', '课程属性': '选修', '课程性质': '公共任选课' },
    { '序号': '2', '课程名称': '课程丙', '考核方式': '考查', '课程编号': '1310022', '上课教师': '王五', '总学时': '34', '学分': '2', '课程性质': '专业任选课' }
  ] };
  w.eval(`showView('result', true); renderResult('electives', ${JSON.stringify(elData)});`);
  await sleep(80);
  ok('选课结果：考试标签红 / 公共任选黄 / 专业任选蓝', !!w.document.querySelector('#resultContent .el-tag.exam') && /公共任选课/.test(text('#resultContent .el-tag.yellow')) && /专业任选课/.test(text('#resultContent .el-tag.blue')));
  ok('选课卡片整格可点开课程详情', !!w.document.querySelector('#resultContent .el-card[onclick*="openElectiveDetail"]'));
  ok('选课课程名按钮仍进课程页且阻止冒泡', /event\.stopPropagation\(\);openElectiveCourse/.test(w.document.querySelector('#resultContent .el-name').getAttribute('onclick') || ''));
  w.eval('openElectiveDetail(0)'); await sleep(60);
  const ds = w.document.getElementById('detailSection');
  ok('点选课格子弹出和课表同款课程详情面板', ds.classList.contains('sheet-visible') && ds.innerHTML.indexOf('课程乙') >= 0 && ds.innerHTML.indexOf('查看课程') >= 0 && !!ds.querySelector('.dt-field'));
  w.eval('closeDetail()');

  // ---------- 5. 考试详情：所有格子可长按复制，可当查询参数的格子可点跳转 ----------
  w.eval(`S.lastParams = Object.assign({}, S.lastParams || {}, {semester: selectedSemester()});`);
  w.eval(`openExamDetailRow({'课程名称':'刑法学','考场':'3-408（26劳动改造班）','授课教师':'张三','考试时间':'2027-01-05 09:00~11:00','考试场次':'老生期末考试003','课程编号':'9999999'})`);
  await sleep(60);
  const eFields = [...w.document.querySelectorAll('#detailSection .exam-dfield')];
  ok('考试详情所有格子都带可复制 data-v', eFields.length >= 4 && eFields.every(f => f.hasAttribute('data-v') && f.classList.contains('dt-field')));
  const roomEl = eFields.find(f => (f.textContent || '').indexOf('3-408') >= 0);
  const teacherEl = eFields.find(f => (f.textContent || '').indexOf('张三') >= 0);
  ok('考场格子可点查教室课表、教师格子可点查教师课表', !!roomEl && roomEl.getAttribute('data-jump') === 'classroom' && !!teacherEl && teacherEl.getAttribute('data-jump') === 'teacher');
  ok('考试详情课程名可长按复制、可点进课程', (() => { const n = w.document.querySelector('#detailSection .exam-dname-btn.dt-name'); return !!n && n.getAttribute('data-v') === '刑法学' && /openExamCourse/.test(n.getAttribute('onclick') || ''); })());
  w.eval("window.__oj=jumpToQuery; window.__jumped=null; jumpToQuery=function(t,v,p){window.__jumped={t:t,v:v,p:p};};");
  if (roomEl) roomEl.click();
  const jumped = w.eval('window.__jumped');
  ok('点考场格子跳到对应查询界面参数', !!jumped && jumped.t === 'classroom' && /3-408/.test(jumped.v) && !!jumped.p && !!jumped.p.semester);
  w.eval('jumpToQuery=window.__oj; closeDetail();');

  // ---------- 6. 日志扩围 + 启动自愈 + 原生桥 ----------
  ok('__diag 可用并把关键记录写给原生', (() => {
    w.eval("window.__nat=[]; if(!window.Android) window.Android={}; window.Android.diagLog=function(k,m){window.__nat.push(k+'|'+m);}; window.__diag('boot','storageKeys=3');");
    return w.eval("window.__nat.join('\\n').indexOf('boot|storageKeys=3') >= 0");
  })());
  ok('JS 日志上限扩到 200 条', (() => {
    w.eval("window.__JSLOG=[]; for(var i=0;i<210;i++) window.__logPush('t','m'+i);");
    return w.eval('window.__JSLOG.length') === 200 && /m10$/.test(w.eval('window.__JSLOG[0][2]'));
  })());
  ok('导出日志附带原生日志段', (() => {
    w.eval("window.Android.getNativeLogs=function(){ return '12-18 15:59:14 [onCreate] savedState=false'; }; window.Android.clearNativeLogs=function(){ window.__clearedNat=1; }; window.Android.copy=function(){ return true; };");
    const txt = w.eval('buildErrorLogText()');
    w.eval('clearErrorLog()');
    return txt.indexOf('--- 原生日志 ---') >= 0 && txt.indexOf('[onCreate] savedState=false') >= 0 && w.eval('window.__clearedNat') === 1;
  })());
  ok('登录态标记同步给原生（setSessionFlagNative）', (() => {
    w.eval("window.__sf=null; window.Android.setSessionFlag=function(on){window.__sf=on;}; setSessionFlagNative(true);");
    return w.eval('window.__sf') === true;
  })());
  ok('bootDiag 可执行且把 boot 记录写入日志', (() => {
    w.eval("window.Android.getBootFlags=function(){ return '{\"wasLoggedIn\":false}'; }; window.__JSLOG=[]; bootDiag();");
    return /storageKeys=/.test(w.eval("(window.__JSLOG.slice(-1)[0]||[])[2]||''"));
  })());
  const html = fs.readFileSync(path.join(ROOT, 'jwxt-webapp/index.html'), 'utf8');
  ok('设置页文案说明 200 条与原生日志', /最多保存最近 200 条/.test(html) && /原生日志/.test(html));
  const act = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/MainActivity.java'), 'utf8');
  const web = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/WebActivity.java'), 'utf8');
  ok('系统返回键仍先问 Web 返回栈（__jwxtBack）', /__jwxtBack/.test(act) && /backPending/.test(act));
  ok('应用内官网走旧 InAppOpen 管线（主 WebView 原位加载，V351 回退）', /InAppOpen\.open\(MainActivity\.this, url\)/.test(act) && !/putExtra\("inapp", true\)/.test(act));
  ok('返回键按 URL 分流：官网页走 WebView 历史（V351）', /file:\/\/\/android_asset\//.test(act) && /canGoBack\(\)/.test(act) && /site goBack/.test(act));
  ok('onPause 刷 Cookie 到磁盘并在 onCreate/onResume/onPause 记原生日志', /CookieManager\.getInstance\(\)\.flush\(\)/.test(act) && /\["onCreate"\]|"onCreate"/.test(act) && /"onPause", "flush cookies"/.test(act) && /"onResume"/.test(act));
  ok('原生桥提供 diagLog / getNativeLogs / clearNativeLogs / setSessionFlag / getBootFlags', ['diagLog', 'getNativeLogs', 'clearNativeLogs', 'setSessionFlag', 'getBootFlags'].every(n => new RegExp('public [^\\n]*' + n + '\\(').test(act)) && /native_log/.test(act) && /was_logged_in/.test(act));
  ok('没有带回 V350 的 file 同源放宽', !/setAllowFileAccessFromFileURLs\(true\)/.test(act));

  console.log(`\n${pass} 过 / ${fail} 挂`);
  close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });