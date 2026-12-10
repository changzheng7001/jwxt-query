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
  vm.createContext(ctx);
  // 结尾取启动调用之前：兼容 `init();`、`try { init(); } finally {...}`、
  // 以及分步兜底的 `bootStep('init', init);` 三种写法
  let endAt = -1;
  ['\ninit();', 'try { init(); }', "/* 启动流程"].forEach(function (m) {
    endAt = Math.max(endAt, html.lastIndexOf(m));
  });
  if (endAt < 0) endAt = html.length;
  const helpers=html.slice(html.indexOf('const SCHEDULE_COLORS'), endAt);
  vm.runInContext(fn('cacheKey')+'\n'+fn('courseSpan')+'\n'+fn('esc')+'\n'+fn('unionTeachers')+'\n'+fn('joinUnique')+'\n'+fn('coalesceCoTeachers')+'\n'+helpers+'\n'+fn('initWeekSwipe'),ctx);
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
  cache.set('teacher_all',{data:all,t:1});
  cache.set('teacher_w5',{data:{courses:[{name:'旧按周缓存',weekday:3,period:'0102'}]},t:2});
  const hit=ctx.scheduleCache(5);
  // 必须拿整学期那份，不能退回老的按周缓存
  assert.equal(hit.data.courses.length,2);
  assert.equal(hit.data.week,5);
  assert.ok(!hit.data.courses.some(c=>c.name==='旧按周缓存'));
  elements.queryWeek.value='5';
  ctx.switchScheduleWeek(12);
  assert.equal(ctx.rendered.data.courses.length,2);
});
test('front-end, packaged HTML and all bundled assets stay identical',()=>{
  const root=path.join(__dirname,'..');assert.equal(rawHtml,fs.readFileSync(path.join(root,'cicp-jwxt-android/app/src/main/assets/index.html'),'utf8'));
  for(const name of fs.readdirSync(path.join(root,'jwxt-webapp/schedule-assets')))assert.deepEqual(fs.readFileSync(path.join(root,'jwxt-webapp/schedule-assets',name)),fs.readFileSync(path.join(root,'cicp-jwxt-android/app/src/main/assets/schedule-assets',name)));
});
