const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const rawHtml=fs.readFileSync(path.join(root,'jwxt-webapp/index.html'),'utf8');
const html=(()=>{const dir=path.join(root,'jwxt-webapp/js');const parts=fs.existsSync(dir)?fs.readdirSync(dir).sort().map(f=>fs.readFileSync(path.join(dir,f),'utf8')):[];return rawHtml+'\n'+parts.join('\n');})();
const code=html;
const experience=fs.readFileSync(path.join(root,'jwxt-webapp/ui/experience.js'),'utf8');
test('published interface keeps the paper palette and carries no home-dashboard identity',()=>{
 const css=fs.readFileSync(path.join(root,'jwxt-webapp/ui/app.css'),'utf8');
 assert.ok(html.includes('<title>教务查询 · 中央司法警官学院</title>'));
 assert.ok(css.includes('--paper:#f6f3ec'));assert.ok(css.includes('--accent:#a64e32'));
 /* 首页已移除：不允许再出现 claude 面板身份、书本背景或首页文案 */
 assert.ok(!experience.includes('claudeDashboard'));
 assert.ok(!experience.includes('今天，安排从容。'));
 assert.ok(!css.includes('claude-'));
 assert.ok(!css.includes('bookBackdrop'));
 assert.ok(!experience.includes('appleDashboard'));
});
function fn(name){const m=html.match(new RegExp('function '+name+'\\([^]*?^}', 'm'));assert.ok(m,name);return m[0];}
function classes(initial=[]){const set=new Set(initial);return {contains:k=>set.has(k),add:(...v)=>v.forEach(x=>set.add(x)),remove:(...v)=>v.forEach(x=>set.delete(x)),toggle(k,force){const next=force===undefined?!set.has(k):force;next?set.add(k):set.delete(k);return next;}};}
function storage(entries={}){const map=new Map(Object.entries(entries));return {get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
function context(){
 const elements={},attrs={},body={classList:classes()},bridge={dark:false};
 const ctx={console,Set,Array,Math,Date,Number,String,JSON,parseInt,setTimeout,clearTimeout,requestAnimationFrame:()=>1,localStorage:storage(),getComputedStyle:e=>({display:e.display||'block'}),FLOAT_PANEL_IDS:['todaySection','browseNav','querySection','cacheInfoSection'],window:{innerHeight:640,Android:{getSystemDarkMode:()=>bridge.dark,setStatusTheme:d=>bridge.applied=d},matchMedia:()=>({matches:false})},document:{body,documentElement:{style:{},setAttribute:(k,v)=>attrs[k]=v},getElementById:id=>elements[id]}};
 ctx.Android=ctx.window.Android;ctx.hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 ctx.lastOf=a=>(a&&a.length)?a[a.length-1]:undefined;
 vm.createContext(ctx);vm.runInContext(experience,ctx);vm.runInContext(fn('setThemeMode')+'\n'+fn('toggleTheme')+'\n'+fn('esc'),ctx);return {ctx,elements,attrs,body,bridge};
}
test('system appearance follows Android and manual selection survives system changes',()=>{
 const {ctx,attrs,bridge}=context();ctx.setThemeMode('system');assert.equal(attrs['data-theme'],'');bridge.dark=true;ctx.window.onSystemThemeChanged();assert.equal(attrs['data-theme'],'dark');assert.equal(bridge.applied,true);
 ctx.setThemeMode('light');ctx.window.onSystemThemeChanged();assert.equal(attrs['data-theme'],'');assert.equal(ctx.localStorage.getItem('jwxt_theme'),'light');ctx.setThemeMode('system');assert.equal(attrs['data-theme'],'dark');
});
test('web preview can follow media query without a native Android bridge',()=>{
 const {ctx,attrs}=context();delete ctx.window.Android;ctx.window.matchMedia=()=>({matches:true});ctx.setThemeMode('system');assert.equal(attrs['data-theme'],'dark');
});
function floatContext(heights) {
  const {ctx,elements}=context();
  ctx.FLOAT_PANEL_IDS.push('qtile_exam','settingsTile');
  ctx.window.innerWidth=390;
  ctx.FLOAT_PANEL_IDS.forEach((id,index)=>{
    elements[id]={
      id, classList:classes(), style:{removeProperty(name){delete this[name];}}, offsetWidth:258,
      querySelector:selector=>selector==='.card' ? {scrollHeight:heights[index]} : null
    };
  });
  elements.mainTopbar={getBoundingClientRect:()=>({bottom:80})};
  elements.bottomNav={getBoundingClientRect:()=>({top:570,height:70})};
  const constants=html.slice(html.indexOf('const FLOAT_TILE_HEIGHT'),html.indexOf('function resetFloatLayout'));
  const functions=['edgeByDock','placeFloatPanels','layoutFloatColumn','floatColumns','layoutOpenFloats','resetFloatLayout','isOneShotTile'];
  vm.runInContext(constants+functions.map(fn).join('\n'),ctx);
  return {
    ctx, elements,
    top:id=>parseFloat(elements[id].style.top),
    height:id=>parseFloat(elements[id].style.height),
    open:id=>elements[id].classList.add('open')
  };
}
test('expanded panels get their full height before intervening tiles and may push tiles off screen',()=>{
  const {ctx,top,height,open}=floatContext([198,100,227,110]);
  open('todaySection');
  open('querySection');
  ctx.layoutOpenFloats();
  assert.equal(height('todaySection'),200);
  assert.equal(height('querySection'),229);
  assert.equal(top('querySection'),top('todaySection')+200+7);
  assert.ok(top('browseNav')>=top('querySection')+229+7);
  assert.ok(top('qtile_exam')>562);
  assert.equal(height('browseNav'),68);
});
test('expanded panels share the screen when their content is taller than the viewport',()=>{
  const {ctx,elements,top,height,open}=floatContext([120,200,600,450]);
  const ids=['todaySection','browseNav','querySection','cacheInfoSection'];
  ids.forEach(open);
  elements.browseNav.classList.add('dock-left');
  ctx.layoutOpenFloats();
  ids.forEach((id,index)=>{
    if(index) assert.ok(top(id)>=top(ids[index-1])+height(ids[index-1])+6.99);
    assert.ok(height(id)>0 && top(id)+height(id)<=562.01);
  });
  elements.querySection.style.width='258px';
  ctx.resetFloatLayout();
  assert.equal(elements.querySection.style.width,undefined);
  ids.forEach(id=>{
    assert.ok(!elements[id].classList.contains('open'));
    assert.ok(elements[id].classList.contains('panel-floating'));
  });
  assert.ok(elements.browseNav.classList.contains('dock-left'));
});
test('docking mixed tile types compacts each column immediately',()=>{
  const {ctx,elements,top,height}=floatContext([]);
  elements.todaySection.classList.add('dock-left');
  ctx.layoutOpenFloats();
  elements.qtile_exam.classList.add('dock-left');
  ctx.layoutOpenFloats();
  assert.equal(top('qtile_exam'),top('todaySection')+height('todaySection')+7);
  assert.equal(top('settingsTile'),top('cacheInfoSection')+height('cacheInfoSection')+7);
  assert.ok(elements.qtile_exam.classList.contains('edge-l'));
  elements.todaySection.classList.remove('dock-left');
  ctx.layoutOpenFloats();
  assert.equal(top('qtile_exam'),top('todaySection'));
});
test('panels stay in tile state and only expand when open',()=>{
 const {ctx,elements}=context();
 ctx.FLOAT_PANEL_IDS.forEach(id=>elements[id]={classList:classes(),style:{},querySelector:()=>null});
 ctx.syncFloatingPanels();
 assert.equal(elements.querySection.classList.contains('panel-floating'),true,'面板应保持磁贴态（否则卡片会铺满屏）');
 assert.equal(elements.querySection.classList.contains('open'),false,'未点击的磁贴不应展开');
 elements.querySection.classList.add('open');
 ctx.syncFloatingPanels();
 assert.equal(elements.querySection.classList.contains('panel-floating'),true);
 assert.equal(elements.querySection.classList.contains('open'),true,'点击后面板保留展开标记');
});
test('cache grouping isolates accounts, survives damaged data and escapes cache labels',()=>{
 const {ctx}=context();const data=storage({'jwxt_cache_self_u123_2026-2027-1_w8':JSON.stringify({t:100,data:{courses:[]}}),'jwxt_cache_score_u456_2026-2027-1':'{}','jwxt_cache_teacher_<img src=x>_2026-2027-1_w8':'invalid','jwxt_cache_teachers':'{}'});
 const info=ctx.cacheInventory(data,'123');assert.equal(info.total,3);assert.equal(info.hidden,1);assert.equal(info.groups['我的课表'].length,1);assert.equal(info.groups['教师课表'][0].damaged,true);assert.ok(info.groups['教师名录']);const rendered=ctx.renderCacheInventory(info);assert.ok(!rendered.includes('<img'));assert.ok(!rendered.includes('456'));assert.ok(rendered.includes('&lt;img'));
});
test('cache inventory merges duplicate weeks by named query and semester',()=>{
 const {ctx}=context();
 const old=JSON.stringify({t:200,data:{courses:[]}});
 const full=JSON.stringify({t:100,data:{courses:[]}});
 const keys={
  'jwxt_cache_teacher_王_老师_2026-2027-1_w4':old,
  'jwxt_cache_teacher_王_老师_2026-2027-1_w4_d2':old,
  'jwxt_cache_teacher_王_老师_2026-2027-1_all':full,
  'jwxt_cache_teacher_王_老师_2025-2026-2_w3':old,
  'jwxt_cache_teacher_李老师_2026-2027-1_w2':old
 };
 const info=ctx.cacheInventory(storage(keys),'guest');
 assert.equal(info.total,5);
 assert.equal(info.items,3);
 assert.equal(info.groups['教师课表'].find(item=>item.label==='王_老师'&&item.semester==='2026-2027-1').records.length,3);
 assert.match(ctx.renderCacheInventory(info),/data-cache-key="teacher_王_老师_2026-2027-1_all"/);
});
test('a directory selection closes the sheet and submits its named query once',()=>{
 const {ctx,elements}=context();
 elements.browseSection={classList:classes(['sheet-visible'])};
 ctx.S={browseType:'classroom'};
 const actions=[];
 ctx.closeBrowse=()=>{
   actions.push('close');
   elements.browseSection.classList.remove('sheet-visible');
 };
 ctx.openQueryResult=(type,params)=>actions.push([type,params.name]);
 vm.runInContext(fn('pickValue'),ctx);
 const source={classList:classes()};
 ctx.pickValue('2-101（实验室）',source);
 ctx.pickValue('2-101（实验室）',source);
 assert.deepEqual(actions,['close',['classroom','2-101（实验室）']]);
});
test('today list follows the selected week, excludes other weekdays and week-range mismatches',()=>{
 const {ctx}=context();ctx.currentWeek=()=>8;ctx.weekInRange=(range,w)=>range==='1-20周';ctx.listDay=()=>1;ctx.SEMESTER_START=new Date('2026-08-31T00:00:00');vm.runInContext(fn('courseSpan')+'\n'+fn('todayScheduleEntries')+'\n'+fn('formatGridCourseName'),ctx);
 const data={courses:[{name:'late',weekday:1,period:'0304',week:'1-20周'},{name:'Tuesday',weekday:2,period:'0102'},{name:'wrong week',weekday:1,period:'0102',week:'9-10周'},{name:'early',weekday:1,period:'0102'}]};
 const list=ctx.todayScheduleEntries(data,8,new Date('2026-10-19T12:00:00'));assert.deepEqual(Array.from(list,x=>x.c.name),['early','late']);
 /* 单列不再限定“本周”：看第 9 周也要能列出第 9 周这一天的课 */
 assert.deepEqual(Array.from(ctx.todayScheduleEntries(data,9,new Date('2026-10-19T12:00:00')),x=>x.c.name),['early','late']);
 assert.equal(ctx.todayScheduleEntries(data,11,new Date('2026-10-19T12:00:00')).length,2);
 assert.equal(ctx.formatGridCourseName('刑事诉讼法学'),'<span>刑事诉讼</span><span>法学</span>');assert.ok(!ctx.formatGridCourseName('<img>').includes('<img>'));
});
test('today cards show time, room, teacher and class without exposing another day',()=>{
 const {ctx}=context();ctx.currentWeek=()=>8;ctx.weekInRange=()=>true;ctx.scheduleColor=()=>'#336644';ctx.SCHEDULE_TIMES=[['08:00','08:45'],['08:55','09:40']];ctx.listDay=()=>1;ctx.SEMESTER_START=new Date('2026-08-31T00:00:00');ctx.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-10-19T12:00:00']));}};
 vm.runInContext(fn('courseSpan')+'\n'+fn('todayScheduleEntries')+'\n'+fn('renderTodayCards')+'\n'+fn('renderTodayScheduleList')+'\n'+fn('teacherWithTitle'),ctx);
 const view=ctx.renderTodayScheduleList({courses:[{name:'刑事诉讼法',weekday:1,period:'0102',classroom:'一教101',teacher:'测试教师',classes:'测试班级',week:'1-20周'},{name:'不应显示的周二课程',weekday:2,period:'0102'}]},8);
 for(const value of ['08:00','09:40','一教101','测试教师','测试班级','第1–2节'])assert.ok(view.includes(value));assert.ok(!view.includes('不应显示的周二课程'));
});
test('every bundled UI resource matches the source in both Android targets',()=>{
 for(const target of ['cicp-jwxt-android/app/src/main/assets']){assert.equal(rawHtml,fs.readFileSync(path.join(root,target,'index.html'),'utf8'));for(const file of fs.readdirSync(path.join(root,'jwxt-webapp/ui')))assert.deepEqual(fs.readFileSync(path.join(root,'jwxt-webapp/ui',file)),fs.readFileSync(path.join(root,target,'ui',file)));}
});
test('week swipe clears leftover fx-in so the current pane itself moves',()=>{
 const swipe=html.slice(html.indexOf('function initWeekSwipe'),html.indexOf('function showWeekPicker'));
 assert.ok(swipe.includes("el.classList.remove('fx-in')"),'开始拖动前必须摘掉 fx-in，否则动画的 transform 会盖住行内位移');
 const fade=html.slice(html.indexOf('function bindResultFade'),html.indexOf('function bindBrowseWatch'));
 assert.ok(fade.includes("el.classList.remove('fx-in')"),'课表页和空教室页同样要清掉 fx-in');
});
test('course name suffix keeps ordinals but still splits class codes',()=>{
 const {ctx}=context();
 vm.runInContext(fn('splitCourseGroup'),ctx);
 assert.equal(ctx.splitCourseGroup('形势与政策(三)',''),null,'课名序号不能被当班级剥掉');
 assert.equal(ctx.splitCourseGroup('大学英语(三)',''),null);
 const split=ctx.splitCourseGroup('大学英语(三)(25政工三A)','');
 assert.equal(split.name,'大学英语(三)');
 assert.equal(split.group,'25政工三A');
});
test('scripts stay within the syntax the on-device WebView understands',()=>{
 /* 真机是 Android 11 + 系统 WebView（Chrome 8x）。这些写法会让整份脚本语法失败，
    表现成「某个函数凭空不见了」，所以发布前必须扫一遍。 */
 const bad=[/\|\|=/,/&&=/,/\?\?=/,/Object\.hasOwn/,/\.replaceChildren\(/,/\.at\(\s*-?\d/,/\.replaceAll\(/,/structuredClone\(/,/\.findLast\(/,/\.toSorted\(/];
 const files=[['index.html',rawHtml],['ui/experience.js',experience]];
 for(const f of fs.readdirSync(path.join(root,'jwxt-webapp/js')))files.push(['js/'+f,fs.readFileSync(path.join(root,'jwxt-webapp/js',f),'utf8')]);
 for(const [name,src] of files){
   for(const re of bad){
     const hit=src.split('\n').findIndex(l=>re.test(l)&&!/^\s*(\/\/|\*|\/\*)/.test(l));
     assert.equal(hit,-1,name+' 第 '+(hit+1)+' 行用了当前 WebView 不支持的写法：'+re);
   }
 }
});
test('styles stay within the CSS the on-device WebView understands',()=>{
 /* 真机 WebView 是 Chrome 84：inset 简写要 87 才认，被当成无效声明直接丢掉，
    position:fixed 的元素就退化成「留在原位置、宽度按内容撑开」，
    课表整页挤成一条就是它造成的。这里锁住不许再用。 */
 const css=[['index.html',rawHtml],['ui/app.css',fs.readFileSync(path.join(root,'jwxt-webapp/ui/app.css'),'utf8')]];
 for(const f of fs.readdirSync(path.join(root,'jwxt-webapp/js')))css.push(['js/'+f,fs.readFileSync(path.join(root,'jwxt-webapp/js',f),'utf8')]);
 for(const [name,src] of css){
   src.split('\n').forEach((line,i)=>{
     assert.ok(!/(^|[{;\s])inset\s*:/.test(line),name+' 第 '+(i+1)+' 行用了 Chrome 87 才支持的 inset 简写');
   });
 }
});
test('inline and external scripts parse before release',()=>{
 for(const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(script[1]);new vm.Script(experience);
});

test('quota recovery evicts only enough old records and restores them if the new result cannot fit',()=>{
 const {ctx}=context();
 let quota=3, denied=false;
 const store=ctx.localStorage=storage();
 const write=store.setItem;
 store.setItem=(k,v)=>{
   if(denied) throw Object.assign(Error('denied'),{name:'SecurityError'});
   if(v.length>500 || (store.getItem(k)===null && store.length>=quota))
     throw Object.assign(Error('full'),{name:'QuotaExceededError'});
   write(k,v);
 };
 ctx.scheduleTip=()=>{};
 vm.runInContext("const CK='jwxt_cache_', PARSER_VER=1; var _CACHE_MEM=Object.create(null), cacheRevision=0;"+
   ['setCache','writeCacheWithEviction','isQuotaError','readStoredCache'].map(fn).join('\n'),ctx);
 for(let i=0;i<3;i++) {
   write('jwxt_cache_k'+i,JSON.stringify({data:{n:i},pv:1,t:i+1}));
   ctx.readStoredCache('k'+i);
 }
 assert.equal(ctx.setCache('fresh',{n:3}),true);
 assert.equal(ctx.readStoredCache('k0'),null);
 assert.equal(ctx.readStoredCache('k1').data.n,1);
 assert.equal(ctx.setCache('oversized',{s:'x'.repeat(600)}),false);
 for(const k of ['k1','k2','fresh']) assert.ok(ctx.readStoredCache(k),k);
 denied=true;
 assert.equal(ctx.setCache('forbidden',{n:4}),false);
 assert.equal(store.length,quota);
});

test('the lite app opens a cached week offline and distinguishes network failures from an expired login',async t=>{
 const {JSDOM}=require('jsdom');
 const dir=path.join(root,'jwxt-empty');
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'index.html'),'utf8'),{url:'https://offline.invalid/',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window, now=new Date(), y=now.getFullYear()-(now.getMonth()<7?1:0);
 const sem=y+'-'+(y+1)+'-'+(now.getMonth()<7?2:1);
 w.localStorage.setItem('kwxt_login','1');
 w.localStorage.setItem('kwxt_sem_start',now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0'));
 const grid=Array.from({length:6},()=>Array.from({length:5},()=>['1-101']));
 w.localStorage.setItem('kwxt_empty_'+sem+'_w1',JSON.stringify({data:{week:1,buildings:[{building:'1',label:'一教',rooms:['1-101'],grid}]}}));
 let response='ERROR:请求超时';
 const requests=[];
 w.Android={httpRequest:(method,url)=>{requests.push([method,url]);return response;}};
 const ready=new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
 w.eval(fs.readFileSync(path.join(dir,'js/app.js'),'utf8'));
 await ready;
 assert.equal(w.document.querySelectorAll('#grid .cell[data-d]').length,30);
 assert.equal(requests.length,0);
 w.document.getElementById('refreshBtn').click();
 await new Promise(resolve=>w.setTimeout(resolve,50));
 assert.ok(w.document.getElementById('retryInline'));
 assert.equal(w.localStorage.getItem('kwxt_login'),'1');
 response='<form><input name="userPassword" type="password"></form>';
 w.document.getElementById('retryInline').click();
 await new Promise(resolve=>w.setTimeout(resolve,50));
 assert.ok(w.document.getElementById('loginInline'));
 assert.equal(w.localStorage.getItem('kwxt_login'),null);
 assert.deepEqual(requests.map(r=>r[0]),['POST','POST']);
});

test('a failed directory fallback reports the failure after one full-page request',async()=>{
 const {ctx}=context();
 ctx.BASE='https://offline.invalid';
 ctx._NET_SEQ=0;ctx._NET_TIMEOUT=1000;ctx._LIST_WAIT={};
 ctx.Android.requestListAsync=id=>ctx._LIST_WAIT[id].resolve(null);
 let fullRequests=0;
 ctx.netFetch=async()=>{fullRequests++;throw Error('offline');};
 vm.runInContext(fn('netListFetch'),ctx);
 await assert.rejects(ctx.netListFetch('POST','/directory','','teacher'),/offline/);
 assert.equal(fullRequests,1);
 for(const call of Object.values(ctx._LIST_WAIT))clearTimeout(call.timer);
});

test('semester switching through the refresh wrapper uses old offline data in both account states', async t => {
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM(rawHtml,{url:'https://offline.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
 t.after(()=>dom.window.close());
 const w=dom.window;
 const requests=[];
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 w.Android={
   httpRequest(){requests.push('httpRequest');throw Error('unexpected network request');},
   requestAsync(){requests.push('requestAsync');throw Error('unexpected network request');},
 };
 // Run the same script order as index.html in one browser context.
 const scripts=Array.from(rawHtml.matchAll(/<script src="([^"]+)"><\/script>/g),match=>
   fs.readFileSync(path.join(root,'jwxt-webapp',match[1]),'utf8'));
 w.scrollTo=()=>{};
 w.eval(scripts.join('\n')+'\nwindow.setQueryLogin = logged => { S.loggedIn = logged; };\nwindow.__pv = PARSER_VER;');
 const semester='2025-2026-2';
 w.localStorage.setItem('jwxt_cache_self_uguest_'+semester+'_all',JSON.stringify({
   t:1,pv:w.__pv,data:{semester,allWeeks:true,courses:[{name:'缓存课程',weekday:2,period:'0102',week:'1-20周'}]},
 }));
 for (const logged of [true,false]) {
   w.setQueryLogin(logged);
   await w.pickSemester('2025-2026-2');
   assert.match(w.document.querySelector('#resultContent').textContent,/缓存课程/);
   assert.match(w.document.querySelector('#scheduleToast').textContent,/已加载缓存数据/);
 }
 assert.equal(requests.length,0);
});

test('course weeks respect parity and preserve lesson notes across the course timeline', () => {
 const {ctx}=context();
 ctx.URL=URL;
 ctx.courseSpan=()=>({s:1,e:2});
 ctx.activeAccountScope=()=> 'alice';
 ctx.semesterWeekCount=()=>20;
 const study=fs.readFileSync(path.join(root,'jwxt-webapp/js/05-study.js'),'utf8');
 vm.runInContext(fn('weekInRange')+'\n'+fn('unionTeachers')+'\n'+fn('joinUnique')+'\n'+study, ctx);
 const course={name:'实务', weekday:1, week:'第1-6单周', teacher:'孙老师'};
 const lessons=ctx.courseOccurrences([course],'2025-2026-2');
 assert.deepEqual(Array.from(lessons,lesson=>lesson.occurrenceWeek),[1,3,5]);
 const lessonContext={semester:'2025-2026-2',week:3};
 assert.equal(ctx.studyRecordKey(course,lessonContext,'lesson'),ctx.studyRecordKey(lessons[1],lessonContext,'lesson'));
 assert.notEqual(ctx.studyRecordKey(course,lessonContext,'lesson'),ctx.studyRecordKey(course,{...lessonContext,week:5},'lesson'));
 assert.match(ctx.studyLinksHtml('豆包 | doubao://conversation/123'),/豆包/);
 assert.equal(ctx.studyLinksHtml('javascript://example.invalid'), '');
});

test('course metadata and personal timetables match safe name variants and course numbers', () => {
 const {ctx}=context();
 const semester='2026-2027-1';
 const elective={课程名称:'证据法学',课程编号:'LAW01',上课教师:'张老师',学分:'3',总学时:'48',考核方式:'考试'};
 const appointment={name:'证据法学（法学一班）',week:'1-16周'};
 ctx.activeAccountScope=()=> 'alice';
 ctx.cacheRevision=1;
 ctx.cacheKey=(type)=>type;
 ctx.getCache=key=>({
   electives:{data:{electives:[
     elective,
     {课程名称:'形势与政策（三）',课程编号:'POL03',学分:'1'},
     {课程名称:'形势与政策（二）',课程编号:'POL02',学分:'2'}
   ]}},
   self_all:{data:{courses:[appointment]}}
 })[key];
 vm.runInContext(fs.readFileSync(path.join(root,'jwxt-webapp/js/05-study.js'),'utf8'),ctx);
 assert.equal(ctx.studyFields(appointment,semester).hours,'48');
 assert.equal(ctx.studyFields(appointment,semester).teacher,'张老师');
 assert.equal(ctx.isExamCourse(appointment,semester),true);
 assert.equal(ctx.studyFields({name:'证据法专题',code:'LAW01'},semester).credit,'3');
 assert.equal(ctx.studyFields({name:'证据法学',code:'LAW99'},semester).hours,'');
 assert.equal(ctx.studyFields({name:'形势与政策(三)'},semester).credit,'1');
 assert.equal(ctx.studyFields({name:'形势与政策(三)（法学一班）'},semester).credit,'1');
 assert.equal(ctx.studyFields({name:'形势与政策'},semester).credit,'');
 assert.equal(ctx.studyFields({name:'形势与政策(四)'},semester).credit,'');
 const data=ctx.coursePageData({course:ctx.electiveCourse(elective),semester,type:'electives'});
 assert.equal(data.complete,true);
 assert.equal(data.courses[0].name,appointment.name);
});

test('study details fetch missing metadata for the selected semester and reuse it', async () => {
 const {ctx}=context();
 const semester='2026-2027-1';
 const rows=[{课程名称:'证据法学',课程编号:'LAW01',总学时:'48',学分:'3',考核方式:'考试'}];
 const cache=new Map();
 const field={dataset:{studyField:'examType'},textContent:''};
 const status={isConnected:true,parentElement:{querySelectorAll:()=>[field]}};
 let requests=0;
 ctx.activeAccountScope=()=> 'alice';
 ctx.cacheRevision=0;
 ctx.cacheKey=(type,params)=>type+(params?.semester || '');
 ctx.getCache=key=>cache.get(key);
 ctx.setCache=(key,data)=>{cache.set(key,{data});ctx.cacheRevision++;};
 ctx.fetchQuery=async (key,type,params)=>{
   assert.equal(type,'electives');
   assert.equal(params.semester,semester);
   requests++;
   return {electives:rows};
 };
 vm.runInContext(fs.readFileSync(path.join(root,'jwxt-webapp/js/05-study.js'),'utf8'),ctx);
 const course={name:'证据法学'};
 ctx.S={loggedIn:false};
 await ctx.loadStudyMetadata(course,semester,status);
 assert.match(status.textContent,/登录后/);
 assert.equal(requests,0);
 ctx.S.loggedIn=true;
 const pending=ctx.loadStudyMetadata(course,semester,status);
 assert.match(status.textContent,/正在加载/);
 await pending;
 assert.equal(field.textContent,'考试');
 assert.equal(status.textContent,'');
 await ctx.loadStudyMetadata(course,semester,status);
 assert.equal(requests,1);
 assert.equal(ctx.isExamCourse(course,semester,'self'),true);
 for (const type of ['teacher','class','course','classroom']) {
   assert.equal(ctx.isExamCourse(course,semester,type),false);
   assert.equal(ctx.hasStudyDetails(type),false);
 }
});

test('course queries use a cached official title or retry once without the trailing annotation', async () => {
 const {ctx}=context();
 ctx.activeAccountScope=()=> 'alice';
 ctx.cacheRevision=0;
 ctx.cacheKey=type=>type;
 ctx.KBJCMSID='0';
 ctx.semesterWeekCount=()=>20;
 ctx.selectedSemester=()=> '2026-2027-1';
 ctx.ensureTeacherSet=async()=>{};
 ctx.setQueryStage=()=>{};
 ctx.takeLowConf=()=>0;
 const names=[];
 ctx.netPost=async(path,body)=>{
   assert.equal(path,'/jsxsd/kbcx/kbxx_kc_ifr');
   const name=new URLSearchParams(body).get('kcmc');
   names.push(name);
   return name === '法理学' || name === '形势与政策' || name === '证据法学' ? name : '';
 };
 ctx.parseSchedule=async(name)=>({courses:name === '形势与政策' ?
   [{name:'形势与政策（二）'},{name:'形势与政策（三）'}] : name ? [{name}] : []});
 ctx.getCache=key=>key.startsWith('browse_course_') ? {data:{courses:['证据法学']}} : null;
 vm.runInContext(fs.readFileSync(path.join(root,'jwxt-webapp/js/05-study.js'),'utf8'),ctx);
 const queries=fs.readFileSync(path.join(root,'jwxt-webapp/js/04-query.js'),'utf8');
 vm.runInContext(fn('splitCourseGroup')+'\n'+fn('markFullSemester')+'\n'+queries.slice(queries.indexOf('async function doQuery'),queries.indexOf('// 直接读全校教室')),ctx);
 const schedule=await ctx.doQuery('course',{name:'法理学（课程备注）'});
 assert.equal(schedule.courses[0].name,'法理学');
 assert.equal(schedule.queryName,'法理学');
 assert.deepEqual(names.splice(0),['法理学（课程备注）','法理学']);
 const numbered=await ctx.doQuery('course',{name:'形势与政策(三)'});
 assert.deepEqual(Array.from(numbered.courses,c=>c.name),['形势与政策（三）']);
 assert.deepEqual(names.splice(0),['形势与政策(三)','形势与政策']);
 const known=await ctx.doQuery('course',{name:'证据法学（法学一班）'});
 assert.equal(known.allWeeks,true);
 assert.deepEqual(names.splice(0),['证据法学']);
 await ctx.doQuery('course',{name:'法理学（法学一班）'});
 assert.deepEqual(names,['法理学']);
});

test('compact class codes are separated from the title without removing a course sequence', () => {
 const {ctx}=context();
 vm.runInContext(fn('splitCourseGroup'),ctx);
 const course=ctx.splitCourseGroup('大学英语(三)(25政工三A)');
 assert.equal(course.name,'大学英语(三)');
 assert.equal(course.group,'25政工三A');
 assert.equal(ctx.splitCourseGroup('大学英语（三）（25政工三A）').name,'大学英语（三）');
 for (const title of ['形势与政策(三)','大学英语(A)','大学英语（双语）','计算机基础(25GPA)']) {
   assert.equal(ctx.splitCourseGroup(title),null,title);
 }
});

test('a stale result fade cannot override the transform on timetable pages', t => {
 const {JSDOM}=require('jsdom');
 const {window:w}=new JSDOM(rawHtml);
 t.after(()=>w.close());
 const result=w.document.getElementById('resultContent');
 result.classList.add('fx-in');
 assert.equal(w.getComputedStyle(result).animationName,'fxIn');
 for (const type of ['schedule-result','empty-result']) {
   w.document.body.classList.add(type);
   assert.notEqual(w.getComputedStyle(result).animationName,'fxIn',type);
   w.document.body.classList.remove(type);
 }
 assert.equal(w.getComputedStyle(result).animationName,'fxIn');
});
