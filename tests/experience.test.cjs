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
 ctx.Android=ctx.window.Android;vm.createContext(ctx);vm.runInContext(experience,ctx);vm.runInContext(fn('setThemeMode')+'\n'+fn('toggleTheme')+'\n'+fn('esc'),ctx);return {ctx,elements,attrs,body,bridge};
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
      id, classList:classes(), style:{}, offsetWidth:258,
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
  ctx.resetFloatLayout();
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
test('inline and external scripts parse before release',()=>{
 for(const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(script[1]);new vm.Script(experience);
});
