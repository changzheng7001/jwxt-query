// V347 返回栈 + 近期缓存：真 DOM 验证“返回回到上一页”和“近期缓存最多 5 条且可跳转”
const { boot, fixturesReady } = require('./helpers/realdom.cjs');

(async () => {
  if (!fixturesReady()) {
    console.log('SKIP: tests/fixtures/ 缺失（真实师生信息不入库）。放置 fixtures 后重跑。');
    process.exit(0);
  }
  const { w, close } = await boot({});
  let pass = 0, fail = 0;
  const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? '✓' : '✗') + ' ' + name); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const cur = () => w.eval('JwxtNav.getCur() && {kind:JwxtNav.getCur().kind,type:JwxtNav.getCur().type,title:document.getElementById("tbResultTitle").textContent}');

  const sem = w.eval('selectedSemester()');
  const scoreKey = w.eval(`cacheKey('score',{semester:'${sem}'})`);
  const elKey = w.eval(`cacheKey('electives',{semester:'${sem}'})`);
  const examKey = w.eval(`cacheKey('exam',{semester:'${sem}'})`);
  w.eval(`setCache(${JSON.stringify(scoreKey)},{courses:[{semester:'${sem}',name:'课程甲',grade:'82',credit:3,gpa:3.3,courseNature:'公共必修课',code:'1102010'}]})`);
  w.eval(`setCache(${JSON.stringify(elKey)},{electives:[{'序号':'1','课程名称':'课程乙','考核方式':'考试','课程编号':'1310021','上课教师':'张三,李四','总学时':'34','学分':'2','课程属性':'必修','课程性质':'公共必修课'}]})`);
  w.eval(`setCache(${JSON.stringify(examKey)},{exams:[{'课程名称':'测试考试','考场':'3-408（测试班）','考试时间':'2027-01-05 09:00~11:00','考试场次':'老生期末考试003','课程编号':'9999999'}]})`);
  w.eval(`setCache(cacheKey('progress',{semester:'${sem}'}),{items:[]})`);
  w.eval(`setCache(cacheKey('gpa',{semester:'${sem}'}),{avg:3.2})`);
  await sleep(50);

  ok('首页再返回才退出 App', w.eval('__jwxtBack()') === 'exit');

  w.eval(`openCacheEntry(${JSON.stringify(scoreKey)})`); await sleep(120);
  ok('进入成绩查询页', cur().type === 'score' && cur().title === '成绩查询');
  w.eval(`openCacheEntry(${JSON.stringify(elKey)})`); await sleep(120);
  ok('再进选课结果页', cur().type === 'electives' && cur().title === '选课结果');
  ok('返回一次回到成绩查询页', w.eval('__jwxtBack()') === 'handled' && cur().type === 'score' && w.document.getElementById('resultContent').textContent.indexOf('课程甲') >= 0);
  ok('再返回回到首页课表', w.eval('__jwxtBack()') === 'handled' && w.document.body.classList.contains('schedule-result') && w.document.getElementById('tbResultTitle').textContent === '我的课表');

  // 从选课结果进设置、进课程页，返回都回到选课结果
  w.eval(`openCacheEntry(${JSON.stringify(scoreKey)})`); await sleep(100);
  w.eval(`openCacheEntry(${JSON.stringify(elKey)})`); await sleep(100);
  w.eval('openSettingsTile()');
  ok('进入设置页', w.document.body.classList.contains('show-settings') && cur().kind === 'settings');
  ok('设置页返回恢复选课结果', w.eval('__jwxtBack()') === 'handled' && !w.document.body.classList.contains('show-settings') && cur().type === 'electives');
  w.eval('openElectiveCourse(0)'); await sleep(100);
  ok('打开课程页', !w.document.getElementById('coursePage').hidden && cur().kind === 'course');
  ok('课程页返回恢复选课结果', w.eval('__jwxtBack()') === 'handled' && w.document.getElementById('coursePage').hidden && cur().type === 'electives' && w.document.getElementById('resultContent').textContent.indexOf('课程乙') >= 0);

  // 详情弹层只关弹层，不动页面
  w.eval(`openDetailSheet('测试详情','<p>内容</p>')`);
  ok('详情弹层已打开', w.document.getElementById('detailSection').classList.contains('sheet-visible'));
  ok('返回先关闭详情弹层', w.eval('__jwxtBack()') === 'handled' && !w.document.getElementById('detailSection').classList.contains('sheet-visible') && cur().type === 'electives');

  // 近期缓存：最多 5 条，点击直接跳结果页
  const recent = w.eval(`JSON.parse(localStorage.getItem(recentCacheStorageKey(activeAccountScope()))||'[]')`);
  ok('近期缓存只保留最近 5 条', recent.length === 5);
  w.eval(`toggleDockFloat('cacheInfoSection', true)`); await sleep(120);
  ok('缓存面板渲染近期缓存 5 条', w.document.querySelectorAll('#cacheList .cache-recent-item').length === 5);
  const targetEl = w.document.querySelector('#cacheList .cache-recent-item[data-cache-key="' + scoreKey + '"]');
  ok('近期缓存里能找到成绩查询条目', !!targetEl);
  if (targetEl) targetEl.click();
  await sleep(150);
  ok('点近期缓存直接跳到成绩查询页', cur().type === 'score' && cur().title === '成绩查询' && w.document.getElementById('resultContent').textContent.indexOf('课程甲') >= 0);
  ok('跳转后浮窗自动收起', !w.document.getElementById('cacheInfoSection').classList.contains('open'));
  ok('从近期缓存跳转后返回选课结果', w.eval('__jwxtBack()') === 'handled' && cur().type === 'electives');

  console.log(`\n${pass} 过 / ${fail} 挂`);
  close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
