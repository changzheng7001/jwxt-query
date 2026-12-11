/* Shared appearance, panel docking and offline cache presentation. */
var themePreference = 'system';
var systemAppearance;
var floatingLayoutFrame = 0;

function experienceIcon(name) {
  var paths = {
    book:'<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Z"/><path d="M12 6v14M6 8h3M15 8h3M6 11h3M15 11h3"/>',
    self:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/><circle cx="12" cy="15" r="2"/>',
    teacher:'<path d="M10 4h11v12H10M14 8h4M14 11h3M15 16v5M12 21h6"/><circle cx="5" cy="7" r="2"/><path d="M2 20v-7a3 3 0 0 1 6 0v7M8 13l4-3"/>',
    classroom:'<path d="M4 21h16M6 21V4l12-2v19M14 12h.01M9 6v15"/>',
    class:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5"/>',
    course:'<path d="M6 3h13v18H6a3 3 0 0 1 0-6h13M6 3a3 3 0 0 0-3 3v12M8 7h7M8 10h4"/>',
    score:'<path d="m8 3 4 5 4-5M7 3h10M8 16l-2 6 6-3 6 3-2-6"/><circle cx="12" cy="12" r="5"/><path d="m10 12 1.5 1.5L14 11"/>',
    gpa:'<path d="M3 3v18h18M7 16v-4M12 16V8M17 16V5"/>',
    progress:'<path d="M12 3a9 9 0 1 1-6.4 2.6M12 3v9l-6.4-6.4"/><path d="m8 16 2 2 5-5"/>',
    exam:'<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 2h6v4H9zM8 11h8M8 15h4M8 18h6"/>',
    electives:'<path d="m3 6 2 2 3-4M11 6h10M3 13h5M11 13h10M3 20h5M11 20h10"/>',
    empty:'<path d="M6 3h12v10H6zM4 13h16v4H4zM6 17v4M18 17v4M3 10v3M21 10v3"/>',
    light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
    dark:'<path d="M20.5 14A8.7 8.7 0 0 1 10 3.5 8.7 8.7 0 1 0 20.5 14Z"/>',
    system:'<rect x="3" y="4" width="18" height="13" rx="3"/><path d="M8 21h8M12 17v4M12 7v7"/><path d="M12 7a3.5 3.5 0 0 1 0 7" fill="currentColor" stroke="none"/>',
    login:'<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M3 12h12M10 7l5 5-5 5"/>',
    logout:'<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M9 12h12M16 7l5 5-5 5"/>',
    arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
    restore:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>'
  };
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.book)+'</svg>';
}

function systemIsDark() {
  try { if(window.Android && typeof Android.getSystemDarkMode === 'function') return !!Android.getSystemDarkMode(); } catch(e) {}
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function applyThemePreference() {
  var dark = themePreference === 'system' ? systemIsDark() : themePreference === 'dark';
  var wasDark=document.documentElement.getAttribute&&document.documentElement.getAttribute('data-theme')==='dark';
  document.documentElement.setAttribute('data-theme',dark?'dark':'');
  document.documentElement.style.colorScheme=dark?'dark':'light';
  /* 主题切换入口在设置页「外观模式」 */
  ['system','light','dark'].forEach(function(mode){var b=document.getElementById('theme-'+mode);if(b){b.classList.toggle('on',themePreference===mode);b.setAttribute('aria-pressed',String(themePreference===mode));}});
  try {if(window.Android && Android.setStatusTheme)Android.setStatusTheme(dark);}catch(e){}
  if(wasDark!==dark&&typeof S!=='undefined'&&S.view==='result'&&S.lastData&&typeof renderResult==='function')renderResult(S.queryType,S.lastData);
  return dark;
}
window.onSystemThemeChanged=function(){if(themePreference==='system')applyThemePreference();};

function syncFloatingPanels() {
  FLOAT_PANEL_IDS.forEach(function(id){
    var el=document.getElementById(id);if(!el)return;
    /* 面板永远保持磁贴态（panel-floating 是“窄条磁贴”的样式来源，去掉会让卡片铺满屏），
       open 时才展开；磁贴点开即弹出 */
    el.classList.add('panel-floating');
    if (typeof isOneShotTile === 'function' && isOneShotTile(id)) {
      el.classList.add('tile-once');
      el.classList.remove('open');
    }
    var tab=el.querySelector('.fd-tab');if(tab)tab.setAttribute('aria-expanded',String(el.classList.contains('open')));
  });
}
// 触摸双击识别（标题与收起标签都绑），双击时屏蔽单击
function bindPanelDoubleTap(node,id){
  var el=document.getElementById(id);if(!node||!el)return;
  var lastTap=0,sx=0,sy=0;
  node.addEventListener('pointerdown',function(e){sx=e.clientX;sy=e.clientY;});
  node.addEventListener('pointerup',function(e){
    if(e.pointerType!=='touch'||Math.hypot(e.clientX-sx,e.clientY-sy)>8)return;
    if(e.target&&e.target.closest&&e.target.closest('button,input,select,a'))return;
    var now=Date.now();
    if(now-lastTap<330){
      e.preventDefault();
      clearTimeout(el._headerClickTimer);clearTimeout(el._tabClickTimer);
      el._lastTouchDouble=now;window._dblGuard=now;
      el._justDragged=true;setTimeout(function(){el._justDragged=false;},420);
      doubleTapPanel(id);lastTap=0;
    }else lastTap=now;
  });
}
// 双击：展开 ↔ 收起（面板只存在于课表页）
function doubleTapPanel(id) {
  var el=document.getElementById(id);if(!el)return;
  if(!document.body.classList.contains('in-result'))return;
  /* 和单击走同一条展开/收起路径，动效才一致 */
  if(typeof toggleDockFloat==='function'){toggleDockFloat(id);return;}
  if(el.classList.contains('open')){
    el.classList.remove('open');
  } else {
    el.classList.add('open');
    el.classList.remove('avoid-left','avoid-right','dock-left');
    el.style.transform='';el.style.top='';el.style.height='';el.style.maxHeight='';el.style.transition='';
  }
  layoutOpenFloats();
}
function allocatePanelHeights(desired, available) {
  if(!desired.length)return [];
  var low=0,high=Math.max.apply(Math,desired);
  for(var i=0;i<36;i++){var cap=(low+high)/2;var total=desired.reduce(function(a,h){return a+Math.min(h,cap);},0);if(total>available)high=cap;else low=cap;}
  return desired.map(function(h){return Math.min(h,low);});
}
function queueFloatLayout(){if(floatingLayoutFrame)return;floatingLayoutFrame=requestAnimationFrame(function(){floatingLayoutFrame=0;layoutOpenFloats();});}

var CACHE_LABELS = {
  self:'我的课表', teacher:'教师课表', classroom:'教室课表', class:'班级课表', course:'课程课表',
  score:'成绩查询', gpa:'绩点计算', progress:'学习进度', exam:'考试安排', electives:'选课结果',
  empty:'空闲教室', browse_teacher:'教师名录', browse_class:'班级名录',
  browse_classroom:'教室名录', browse_course:'课程名录'
};
function cacheEntry(key, scope) {
  if (!key || !key.startsWith('jwxt_cache_')) return null;
  var storageKey = key.slice(11);
  var match = storageKey.match(/^(browse_(?:teacher|classroom|class|course)|[^_]+)(?:_(.*))?$/);
  if (!match) return null;
  var aliases = {teachers:'browse_teacher', classes:'browse_class', classrooms:'browse_classroom', courses:'browse_course'};
  var kind = Object.hasOwn(aliases, match[1]) ? aliases[match[1]] : match[1];
  var tail = match[2] || '';
  if (['self','score','gpa','progress','exam','electives'].includes(kind)) {
    var owner = tail.match(/^u([a-z0-9]+)(?:_|$)/);
    if (!owner || owner[1] !== String(scope || 'guest')) return null;
    tail = tail.slice(owner[0].length);
  }
  var fields = tail.match(/(?:^|_)(\d{4}-\d{4}-[12])(?:_w(\d+))?(?:_d([1-7]))?(_all)?$/);
  if (!fields) fields = tail.match(/(?:^|_)w(\d+)(?:_d([1-7]))?$/);
  var withSemester = fields && /^\d{4}-/.test(fields[1]);
  var named = ['teacher','classroom','class','course'].includes(kind);
  var name = named ? (fields ? tail.slice(0, fields.index) : tail) : '';
  var browse = kind.startsWith('browse_') && Object.hasOwn(CACHE_LABELS, kind);
  return {
    key:storageKey, kind:kind, browse:browse, type:browse ? kind.slice(7) : kind,
    name:name, semester:withSemester ? fields[1] : '',
    week:fields ? Number(fields[withSemester ? 2 : 1]) || 0 : 0,
    weekday:fields ? Number(fields[withSemester ? 3 : 2]) || 0 : 0,
    all:!!(withSemester && fields[4]),
    link: Object.hasOwn(CACHE_LABELS, kind) && (!named || !!name)
  };
}
function cacheInventory(storage, scope) {
  var groups = Object.create(null), merged = new Map();
  var total = 0, bytes = 0, hidden = 0;
  for (var i = 0; i < storage.length; i++) {
    var key = storage.key(i);
    if (!key || !key.startsWith('jwxt_cache_')) continue;
    var entry = cacheEntry(key, scope);
    if (!entry) { hidden++; continue; }
    var raw = storage.getItem(key) || '';
    var obj = null;
    try { obj = JSON.parse(raw); } catch (e) {}
    entry.damaged = !obj || obj.data == null || !!obj.data.error;
    entry.time = obj && Number(obj.t) || 0;
    var size = (key.length + raw.length) * 2;
    var category = Object.hasOwn(CACHE_LABELS, entry.kind) ? CACHE_LABELS[entry.kind] : '其他数据';
    var id = JSON.stringify([entry.kind,entry.name,entry.semester,entry.link ? '' : entry.key]);
    var item = merged.get(id);
    if (!item) {
      item = {label:entry.name || category, semester:entry.semester, records:[], bytes:0, time:0, damaged:true};
      merged.set(id, item);
      (groups[category] ||= []).push(item);
    }
    item.records.push(entry);
    item.bytes += size;
    item.time = Math.max(item.time, entry.time);
    item.damaged = item.damaged && entry.damaged;
    total++;
    bytes += size;
  }
  return {groups:groups,total:total,items:merged.size,bytes:bytes,hidden:hidden};
}
function cacheSize(bytes){return bytes<1024?'少于 1 KB':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB';}
function cacheWeekLabel(entry) {
  var day = entry.weekday ? ' · 周' + '一二三四五六日'[entry.weekday - 1] : '';
  return entry.all ? '整学期' : entry.week ? '第' + entry.week + '周' + day : '本地离线数据';
}
function canOpenCacheEntry(entry, ranges) {
  if (!entry.link) return false;
  if (entry.type !== 'empty') return true;
  var semester = entry.semester || currentSemester();
  var range = ranges ? ranges.get(semester) : emptyWeekRange(semester);
  return entry.week >= range.first && entry.week <= range.last;
}
var cacheDateFormatter;
function renderCacheItem(item, ranges) {
  var records = item.records.slice().sort(function (a,b) {
    return Number(a.damaged) - Number(b.damaged) || Number(b.all) - Number(a.all) || b.time - a.time;
  });
  var target = records.find(entry => canOpenCacheEntry(entry, ranges));
  var best = target || records[0];
  if (!cacheDateFormatter) cacheDateFormatter = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  var time = item.time && Number.isFinite(new Date(item.time).getTime()) ? cacheDateFormatter.format(item.time) : '时间未知';
  var detail = cacheWeekLabel(best) + (records.length > 1 ? ' · 已合并 ' + records.length + ' 份' : '');
  var inner = '<div><b>' + esc(item.label) + '</b><small>' + esc(detail) + '</small></div><div class="cache-entry-meta">' +
    '<span>' + cacheSize(item.bytes) + '</span><time>' + esc(item.damaged ? '可重新查询' : time) + '</time></div>';
  var html = target ? '<button type="button" class="cache-entry cache-link" data-cache-key="' + esc(target.key) + '">' + inner + '</button>' :
    '<div class="cache-entry">' + inner + '</div>';
  if (target && !target.all) {
    var weeks = new Map();
    records.forEach(function (entry) {
      var label = cacheWeekLabel(entry);
      if (entry.week && canOpenCacheEntry(entry, ranges) && !weeks.has(label)) weeks.set(label, entry);
    });
    if (weeks.size > 1) {
      html += '<details class="cache-weeks"><summary>选择缓存周次</summary><div>';
      Array.from(weeks.values()).sort(function (a,b) { return a.week - b.week || a.weekday - b.weekday; }).forEach(function (entry) {
        html += '<button type="button" data-cache-key="' + esc(entry.key) + '">' + esc(cacheWeekLabel(entry)) + '</button>';
      });
      html += '</div></details>';
    }
  }
  return html;
}
function renderCacheInventory(info, opts = {}) {
  var html = '<div class="cache-stats"><div><strong>' + info.items + '</strong><span>查询项</span></div>' +
    '<div><strong>' + cacheSize(info.bytes) + '</strong><span>估算占用</span></div></div>';
  if (!info.total) html += '<div class="cache-empty">还没有离线数据<br><small>查询成功后会自动保存，之后可离线查看。</small></div>';
  var order = Object.values(CACHE_LABELS);
  Object.keys(info.groups).sort(function (a,b) {
    return (order.includes(a) ? order.indexOf(a) : 99) - (order.includes(b) ? order.indexOf(b) : 99);
  }).forEach(function (category,index) {
    var items = info.groups[category];
    var open = opts.open ? opts.open.includes(category) : !opts.collapsed && index === 0;
    html += '<details class="cache-category" data-cache-category="' + esc(category) + '"' + (open ? ' open' : '') +
      '><summary><span>' + esc(category) + '</span><span>' + items.length + ' 项</span></summary><div class="cache-entries">';
    var bySemester = new Map();
    items.forEach(function (item) {
      var semester = item.semester || '其他数据';
      if (!bySemester.has(semester)) bySemester.set(semester, []);
      bySemester.get(semester).push(item);
    });
    Array.from(bySemester.keys()).sort().reverse().forEach(function (semester) {
      var rows = bySemester.get(semester).sort(function (a,b) { return b.time - a.time; });
      html += '<div class="cache-semester"><div class="cache-semester-head"><span>' + esc(semester) +
        '</span><span>' + rows.length + ' 项</span></div>' + rows.map(item => renderCacheItem(item, opts.ranges)).join('') + '</div>';
    });
    html += '</div></details>';
  });
  return html + '<p class="cache-local-note">保存在当前设备 · 个人数据按账户隔离</p>';
}

function initExperience() {
  var grid=document.getElementById('typeGrid'),buttons={};grid.querySelectorAll('.type-btn').forEach(function(b){buttons[b.dataset.v]=b;});grid.replaceChildren();
  [['常用课表',['self','teacher','classroom','class','course']],['学习与教务',['score','gpa','progress','exam','electives','empty']]].forEach(function(group){var title=document.createElement('div');title.className='entry-heading';title.textContent=group[0];grid.appendChild(title);group[1].forEach(function(id){if(buttons[id]){var icon=document.createElement('span');icon.className='entry-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML=experienceIcon(id);buttons[id].prepend(icon);grid.appendChild(buttons[id]);}});});
  FLOAT_PANEL_IDS.forEach(function(id){
    var el=document.getElementById(id),header=el.querySelector('.card-header'),tab=el.querySelector('.fd-tab');
    /* 一次性磁贴（设置 / 官网 / 首页查询磁贴）没有面板，不绑任何展开交互：
       之前这里把 tab.onclick 赋成 toggleDockFloat，正好覆盖掉设置磁贴的内联 openSettingsTile()，
       点设置就只剩一张 272px 的空卡片。 */
    if (typeof isOneShotTile === 'function' && isOneShotTile(id)) return;
    header.title='双击收起贴边；再次双击展开并还原默认位置';
    bindPanelDoubleTap(header,id);
    if(tab){
      tab.setAttribute('role','button');tab.setAttribute('tabindex','0');
      tab.setAttribute('aria-label','展开'+header.textContent.trim());
      tab.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleDockFloat(id);}};
      tab.onclick=function(e){e.stopPropagation();clearTimeout(el._tabClickTimer);el._tabClickTimer=setTimeout(function(){if(Date.now()-(window._dblGuard||0)<800)return;toggleDockFloat(id);},360);};
      bindPanelDoubleTap(tab,id);
    }
  });
  var media=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)');if(media){var change=function(){if(themePreference==='system')applyThemePreference();};if(media.addEventListener)media.addEventListener('change',change);else media.addListener(change);}
  window.addEventListener('focus',window.onSystemThemeChanged);document.addEventListener('visibilitychange',function(){document.body.classList.toggle('app-hidden',document.hidden);if(!document.hidden)window.onSystemThemeChanged();});
  document.querySelectorAll('#bottomNav .nav-item').forEach(function(button){button.type='button';button.setAttribute('aria-current',button.classList.contains('active')?'page':'false');});
  applyThemePreference();syncFloatingPanels();layoutOpenFloats();
}
