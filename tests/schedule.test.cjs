// Run with: node --test tests/schedule.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const rawHtml = fs.readFileSync(path.join(__dirname,'../jwxt-webapp/index.html'),'utf8');
const html = (() => {
  const dir = path.join(__dirname,'../jwxt-webapp/js');
  const parts = fs.existsSync(dir)
    ? fs.readdirSync(dir).sort().map(f => fs.readFileSync(path.join(dir,f),'utf8'))
    : [];
  return rawHtml + '\n' + parts.join('\n');
})();
const code = html;
function fn(name) {
  const start = code.indexOf('function '+name+'(');
  assert.ok(start >= 0, name+' exists');
  let i=html.indexOf('{',start)+1,depth=1;
  for (;depth;i++) { if(html[i]==='{')depth++;if(html[i]==='}')depth--; }
  return code.slice(start,i);
}
function context() {
  const elements={queryWeek:{value:''},queryWeekday:{value:''},querySemester:{value:'2026-2027-1'},queryName:{value:''},weekPicker:{style:{}},weekPickerMask:{style:{}}};
  const handlers={}, windowHandlers={}, cache=new Map();
  const el={style:{},clientWidth:390,parentElement:{style:{},appendChild(){}},addEventListener:(name,handler)=>handlers[name]=handler};
  elements.resultContent=el;
  const ctx={console,Date,Number,Map,Array,String,parseInt,clearTimeout,setTimeout,requestAnimationFrame:cb=>setTimeout(cb,0),S:{queryType:'self',scheduleForm:'grid'},NEEDS_NAME:[],NEEDS_SEM:[],currentWeek:()=>8,SEMESTER_START:new Date('2026-08-31T00:00:00'),getCache:k=>cache.get(k),document:{body:{classList:{contains:()=>true}},getElementById:id=>elements[id],createElement:()=>({style:{}})},window:{innerWidth:390,addEventListener:(name,handler)=>windowHandlers[name]=handler}};
  ctx.hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 ctx.lastOf=a=>(a&&a.length)?a[a.length-1]:undefined;
 vm.createContext(ctx);
  // 结尾取启动调用之前：兼容 `init();`、`try { init(); } finally {...}`、
  // 以及分步兜底的 `bootStep('init', init);` 三种写法
  let endAt = -1;
  ['\ninit();', 'try { init(); }', "/* 启动流程"].forEach(function (m) {
    endAt = Math.max(endAt, html.lastIndexOf(m));
  });
  if (endAt < 0) endAt = html.length;
  ctx.selectedSemester=()=>elements.querySemester.value;
  ctx.isExamCourse=()=>false;
  const helpers=html.slice(html.indexOf('const SCHEDULE_COLORS'), endAt);
  vm.runInContext(fn('cacheKey')+'\n'+fn('courseSpan')+'\n'+fn('esc')+'\n'+fn('courseNameKey')+'\n'+fn('courseNameParts')+'\n'+fn('unionTeachers')+'\n'+fn('joinUnique')+'\n'+fn('splitNamedList')+'\n'+fn('coalesceCoTeachers')+'\n'+helpers+'\n'+fn('initWeekSwipe'),ctx);
  ctx.messages=[];ctx.scheduleTip=m=>ctx.messages.push(m);ctx.renderResult=(type,data,options)=>{ctx.rendered={type,data,options}};
  return {ctx,elements,handlers,cache};
}
test('uncached week switches to an empty week with a tip',()=>{
  const {ctx,elements}=context();elements.queryWeek.value='8';
  // 无缓存也直接切过去显示空课表，比停在上一周更直观
  assert.equal(ctx.switchScheduleWeek(9),true);
  assert.equal(elements.queryWeek.value,'9');
  assert.equal(ctx.rendered.data.courses.length,0);assert.equal(ctx.rendered.data.emptyWeek,true);
  assert.equal(ctx.rendered.options.preserveFloats,true);
  assert.equal(ctx.messages.length,1);
});
test('a cached empty week is a valid destination; blank selection defaults to current week',()=>{
  const {ctx,elements,cache}=context();assert.equal(ctx.scheduleWeek(),8);
  cache.set('self_w9',{data:{courses:[]}});
  assert.equal(ctx.switchScheduleWeek(9),true);assert.equal(elements.queryWeek.value,'9');assert.equal(ctx.rendered.data.courses.length,0);
});
test('first week swipe and cancelled swipe reset safely',()=>{
  const {ctx,elements,handlers}=context();elements.queryWeek.value='1';ctx.initWeekSwipe();
  handlers.touchstart({touches:[{clientX:100,clientY:100}]});
  assert.doesNotThrow(()=>handlers.touchmove({touches:[{clientX:200,clientY:100}],cancelable:true,preventDefault(){}}));
  handlers.touchcancel();assert.equal(elements.resultContent.style.transform,'');assert.equal(elements.queryWeek.value,'1');
  handlers.click({preventDefault:()=>assert.fail('取消后应响应下一次课程点击'),stopPropagation(){}});
});
test('swipe preview resolves a blank week against current week and commits cached destination',async()=>{
  const {ctx,elements,handlers,cache}=context();cache.set('self_w9',{data:{courses:[]}});ctx.initWeekSwipe();
  handlers.touchstart({touches:[{clientX:300,clientY:100}]});handlers.touchmove({touches:[{clientX:100,clientY:100}],cancelable:true,preventDefault(){}});handlers.touchend();
  // 切换在滑出动画结束后（250ms）才落地，等动画收尾再断言
  await new Promise(r=>setTimeout(r,350));
  assert.equal(elements.queryWeek.value,'9');assert.equal(ctx.rendered.type,'self');
  assert.equal(ctx.rendered.options.preserveFloats,true);
});
test('other week has no today marker; unsafe course names are escaped',()=>{
  const {ctx}=context();
  const pane=ctx.buildSchedulePane({courses:[{name:'<img src=x onerror=alert(1)>',weekday:1,period:'0102',classroom:'A"B'}]},1,false,false);
  assert.ok(!pane.includes('demo-day today'));assert.ok(!pane.includes('<img src=x'));assert.ok(pane.includes('&lt;img'));
});
test('grid course names wrap in groups of four while retaining the full accessible name',()=>{
  const {ctx}=context();const pane=ctx.buildSchedulePane({courses:[{name:'刑事诉讼法学',weekday:1,period:'0102'}]},8,false,false);
  assert.ok(pane.includes('<div class="cn"><span>刑事诉讼</span><span>法学</span></div>'));assert.ok(pane.includes('aria-label="刑事诉讼法学 第1-2节"'));
});
test('whole-semester cache wins over a stale per-week entry',()=>{
  const {ctx,elements,cache}=context();ctx.S.queryType='teacher';
  const all={courses:[{name:'第一周课',weekday:1,period:'0102',week:'1-6周'},{name:'第十二周课',weekday:2,period:'0304',week:'10-15周'}]};
  cache.set('teacher_2026-2027-1_all',{data:all,t:1});
  cache.set('teacher_2026-2027-1_w5',{data:{courses:[{name:'旧按周缓存',weekday:3,period:'0102'}]},t:2});
  const hit=ctx.scheduleCache(5);
  // 必须拿整学期那份，不能退回老的按周缓存
  assert.equal(hit.data.courses.length,2);
  assert.equal(hit.data.week,5);
  assert.ok(!hit.data.courses.some(c=>c.name==='旧按周缓存'));
  elements.queryWeek.value='5';
  ctx.switchScheduleWeek(12);
  assert.equal(ctx.rendered.data.courses.length,2);
});
function emptyRoomContext(t) {
  const {JSDOM} = require('jsdom');
  const {window:w} = new JSDOM(
    '<body class="empty-result"><input id="queryWeek" value="5"><div id="resultContent"></div>' +
    '<div id="weekPicker"></div><div id="weekPickerMask"></div>',
    {runScripts:'outside-only'}
  );
  t.after(()=>w.close());
  const result = w.document.getElementById('resultContent');
  const semester = '2026-2027-1';
  const messages = [], cache = new Map(), timers = new Map();
  let nextTimer = 0;
  const roomsFor = (week, ids=['1','2','3']) => ({
    week, semester,
    buildings:ids.map(id=>{
      const rooms = [id+'-101'];
      return {building:id,label:id+'教',rooms,grid:Array.from({length:6},()=>Array.from({length:5},()=>rooms))};
    })
  });
  w.S = {lastType:'empty', lastData:roomsFor(5), emptyBuilding:'1', loggedIn:true};
  Object.assign(w,{
    currentWeek:()=>5, semesterWeekCount:()=>20, selectedSemester:()=>semester, currentSemester:()=>semester, esc:String,
    semesterStartDate:()=>'2026-08-31',
    Date:class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-09-30T12:00:00'])); } },
    sheetOpen:()=>{}, closeWeekPicker:()=>{},
    SCHEDULE_TIMES:Array.from({length:12},()=>['08:00','08:45']),
    cacheKey:(type,params)=>type+'_'+params.semester+'_w'+params.week,
    getCache:key=>cache.get(key),
    setCache:(key,data)=>cache.set(key,{data}),
    scheduleTip:message=>messages.push(message),
    setTimeout:callback=>{timers.set(++nextTimer,callback);return nextTimer;},
    clearTimeout:id=>timers.delete(id)
  });
  w.eval(fs.readFileSync(path.join(__dirname,'../jwxt-webapp/js/05-render.js'),'utf8'));
  w.refreshCacheList = ()=>{};
  w.renderEmptyPane(result,w.S.lastData);
  w.initEmptySwipe();
  const stage = result.querySelector('#ebStage');
  Object.defineProperty(stage,'offsetWidth',{value:380});
  const swipe = (dx, dy, end='touchend')=>{
    for (const [type,x,y] of [['touchstart',190,300],['touchmove',190+dx,300+dy],[end,190+dx,300+dy]]) {
      const event = new w.Event(type,{bubbles:true,cancelable:true});
      Object.defineProperty(event,'touches',{value:type==='touchend'||type==='touchcancel' ? [] : [{clientX:x,clientY:y}]});
      stage.dispatchEvent(event);
    }
  };
  const settle = ()=>{
    for (const [id,callback] of [...timers]) {
      if (timers.delete(id)) callback();
    }
  };
  return {w, result, semester, roomsFor, messages, swipe, settle};
}
test('rapid empty-room swipes and a cancelled touch leave a complete building grid',t=>{
  const {w,result,swipe,settle} = emptyRoomContext(t);
  swipe(-32,0);  // 回弹还没有结束
  swipe(-190,0);
  swipe(-190,0); // 上一次切楼动效还没有结束
  settle();
  assert.equal(w.S.emptyBuilding,'3');
  assert.equal(result.querySelectorAll('#ebCur .eb-cell').length,30);
  swipe(155,0,'touchcancel');
  settle();
  assert.equal(w.S.emptyBuilding,'3');
  assert.equal(result.querySelector('#ebGhost').children.length,0);
});
test('an uncached week keeps the displayed empty-room grid on failure and can be retried',async t=>{
  const {w,result,semester,roomsFor,messages} = emptyRoomContext(t);
  w.doQuery = async ()=>{throw new Error('network unavailable');};
  await w.changeEmptyWeek(6);
  assert.equal(w.S.emptyWeek,5);
  assert.equal(result.querySelectorAll('#ebCur .eb-cell').length,30);
  assert.match(messages.at(-1),/加载失败/);
  w.doQuery = async (type,params)=>{
    assert.equal(type,'empty');
    assert.equal(params.semester,semester);
    assert.equal(params.week,'6');
    return roomsFor(6,['1','4']);
  };
  await w.changeEmptyWeek(6);
  assert.equal(w.S.emptyWeek,6);
  assert.equal(w.getCache('empty_'+semester+'_w6').data.week,6);
  assert.equal(result.querySelector('.eb-bbtn.on').textContent,'1教');
  assert.equal(result.querySelectorAll('#ebCur .eb-cell').length,30);
});
test('past weeks are disabled for empty-room selection and stop backward swipes',async t=>{
  const {w,result,swipe,settle} = emptyRoomContext(t);
  let requests = 0;
  w.doQuery = async ()=>{requests++;};
  w.showEmptyWeekPicker();
  assert.deepEqual(Array.from(w.document.querySelectorAll('#weekPicker .demo-week:disabled'),button=>button.textContent),['1','2','3','4']);
  assert.equal(w.pickWeek(4),false);
  await w.changeEmptyWeek(4);
  swipe(0,140);
  settle();
  assert.equal(requests,0);
  assert.equal(w.S.emptyWeek,5);
  assert.equal(result.querySelectorAll('#ebCur .eb-cell').length,30);
});
test('front-end, packaged HTML and all bundled assets stay identical',()=>{
  const root=path.join(__dirname,'..');assert.equal(rawHtml,fs.readFileSync(path.join(root,'cicp-jwxt-android/app/src/main/assets/index.html'),'utf8'));
  for(const name of fs.readdirSync(path.join(root,'jwxt-webapp/schedule-assets')))assert.deepEqual(fs.readFileSync(path.join(root,'jwxt-webapp/schedule-assets',name)),fs.readFileSync(path.join(root,'cicp-jwxt-android/app/src/main/assets/schedule-assets',name)));
});

test('previewing a week leaves the visible course index and semester teacher assignments intact',()=>{
  const {ctx}=context();
  ctx.weekInRange=(expr,w)=>expr.split(',').includes(String(w));
  const first={name:'警体',period:'0102',weekday:1,week:'1,2',teacher:'甲'};
  const data={courses:[first,{...first,week:'2',teacher:'乙'}]};
  ctx.buildSchedulePane(data,1,false);
  const committed=ctx.S.gridCourses;
  const preview=ctx.buildSchedulePane(data,2,true);
  assert.match(preview,/甲、乙/);
  assert.equal(ctx.S.gridCourses,committed);
  assert.equal(first.teacher,'甲');
  ctx.buildSchedulePane(data,2,false);
  assert.equal(ctx.S.gridCourses[0].teacher,'甲、乙');
  ctx.buildSchedulePane({...data,courses:[{...first,teacher:'新教师'}]},2,false);
  assert.equal(ctx.S.gridCourses[0].teacher,'新教师');
});

test('exam blocks are positioned by real start/end clock time, not snapped to a period',()=>{
  const {ctx}=context();
  const y9=ctx.examClockY(9*60), y11=ctx.examClockY(11*60);
  // 09:00 落在第2小节(08:55-09:40)内 5/45 处；11:00 落在第4小节(10:55-11:40)内 5/45 处
  assert.equal(Math.round(y9*10)/10, 86.7);
  assert.equal(Math.round(y11*10)/10, 242.7);
  assert.equal(Math.round((y11-y9)*10)/10, 156);
  // 课间空档归到下一节行首
  assert.equal(ctx.examClockY(9*60+45), 2*78);
});

test('class enumeration punctuation inside parentheses is not a separator',()=>{
  const {ctx}=context();
  const split = v => ctx.splitNamedList(v).join('|');
  assert.equal(split('2026级法学班（一、二区队）'), '2026级法学班（一、二区队）');
  assert.equal(split('法学一班25、数据警务技术四班25'), '法学一班25|数据警务技术四班25');
  assert.equal(split('心理矫治班24,涉外法治班24'), '心理矫治班24|涉外法治班24');
});

/* 学习进度：分类以「学习完成情况」为准，并隐藏未选过的选修 */
function progressFns(){
  const ctx={};vm.createContext(ctx);
  vm.runInContext(['progIsElective','progCourseTaken','filterProgressCourses','mergeProgressCourses','buildProgressCourseGroups'].map(n=>fn(n)).join('\n'),ctx);
  return ctx;
}
test('progress course category follows the study-completion page when the two pages disagree',()=>{
  const fns=progressFns();
  const merged=fns.mergeProgressCourses({
    topy:[{code:'A1',name:'课一',group:'培养方案分类',attr:'必修',nature:'公共必修课'},{code:'B2',name:'课二',group:'方案分类二',attr:'必修',nature:'公共必修课'}],
    detail:[{code:'A1',name:'课一',group:'学习完成分类',attr:'必修',nature:'公共必修课',status:'已修'}]
  });
  const a=merged.find(c=>c.code==='A1');
  assert.equal(a.group,'学习完成分类');
  assert.equal(a.groupSeq,0);
  assert.equal(merged.find(c=>c.code==='B2').group,'方案分类二');
});
test('progress course list hides unselected electives and keeps required plus taken electives',()=>{
  const fns=progressFns();
  const list=[
    {code:'1',name:'必修未修',attr:'必修',nature:'公共必修课',status:'未修读'},
    {code:'2',name:'专业限选未修',attr:'必修',nature:'专业限选课',status:'未修读'},
    {code:'3',name:'公选没选',attr:'公选',nature:'公共任选课',status:''},
    {code:'4',name:'专选没选',attr:'限选',nature:'专业任选课',status:''},
    {code:'5',name:'公选已修',attr:'公选',nature:'公共任选课',status:'已修',inLearn:false},
    {code:'6',name:'专选在读',attr:'限选',nature:'专业任选课',status:'修读中',inLearn:false},
    {code:'7',name:'明细有记录',attr:'公选',nature:'公共任选课',status:'',inLearn:true},
    {code:'8',name:'公选挂科',attr:'公选',nature:'公共任选课',status:'不及格',inLearn:false}
  ];
  assert.equal(fns.filterProgressCourses(list).map(c=>c.code).join('|'),'1|2|5|6|7|8');
});
test('progress course groups follow study-completion order and push plan-only electives to the end',()=>{
  const fns=progressFns();
  const g=fns.buildProgressCourseGroups([
    {group:'方案里才有',status:'已修'},
    {group:'政治理论类',status:'已修',groupSeq:1},
    {group:'实践教学环节',status:'修读中',groupSeq:0},
    {group:'政治理论类',status:'不及格',groupSeq:1}
  ]);
  assert.equal(g.groups.map(x=>x.name).join('|'),'实践教学环节|政治理论类|方案里才有');
  assert.equal(g.cnt['已修'],2);assert.equal(g.cnt['修读中'],1);assert.equal(g.cnt['不及格'],1);
});
