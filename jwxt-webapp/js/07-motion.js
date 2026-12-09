/* ===== 07-motion：动效与点击反馈层 =====
   只加动效，不改任何业务逻辑；所有函数都 try/catch 包住，出错不影响原有交互。
   覆盖：点击涟漪、列表项错峰入场、分组收起动画、数量数字滚动、字母导航联动、
        面板收起动画、列表滚动边缘渐隐、结果区内容淡入。 */
(function () {
  'use strict';

  var FX = window.FX = window.FX || {};

  /* ---------- 1. 点击涟漪（全局委托）---------- */
  /* 只对白名单元素生效，并临时补 position/overflow；带 .no-fx 的元素跳过。 */
  var RIPPLE_SEL = [
    'button', '.btn-chip', '.set-btn', '.bl-btn', '.bl-chip', '.bl-tcell', '.bl-rcell',
    '.demo-course', '.today-course-chip', '.today-list-course', '.demo-week', '.demo-sem',
    '.es-btn', '.tb-icon-btn', '.type-item', '.fd-tab', '.bl-ln.on'
  ].join(',');

  function ripple(e) {
    var t = e.target && e.target.closest ? e.target.closest(RIPPLE_SEL) : null;
    if (!t || t.disabled || t.classList.contains('no-fx')) return;
    try {
      var r = t.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var cx = (typeof e.clientX === 'number' && e.clientX) ? e.clientX : (r.left + r.width / 2);
      var cy = (typeof e.clientY === 'number' && e.clientY) ? e.clientY : (r.top + r.height / 2);
      var size = Math.max(r.width, r.height) * 1.2;
      var cs = getComputedStyle(t);
      if (cs.position === 'static') t.style.position = 'relative';
      if (cs.overflow === 'visible') t.style.overflow = 'hidden';
      var sp = document.createElement('span');
      sp.className = 'fx-ripple';
      sp.style.cssText = 'left:' + (cx - r.left - size / 2) + 'px;top:' + (cy - r.top - size / 2) +
        'px;width:' + size + 'px;height:' + size + 'px;';
      t.appendChild(sp);
      setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 560);
    } catch (err) {}
  }
  document.addEventListener('click', ripple, true);

  /* ---------- 2. 错峰入场：给新插入的列表项写 --i ---------- */
  var STAGGER_SEL = '.bl-chip, .bl-tcell, .bl-rcell, .today-list-course, .today-course-chip, .demo-course';
  var STAGGER_MAX = 26;
  function stagger(root) {
    try {
      var list = (root || document).querySelectorAll(STAGGER_SEL);
      for (var i = 0, n = 0; i < list.length && n < STAGGER_MAX; i++) {
        var el = list[i];
        if (el._fxStaggered) continue;
        el._fxStaggered = true;
        if (el.offsetParent === null) continue;      // 不可见的不参与
        el.style.setProperty('--i', String(n));
        el.classList.add('fx-rise');
        n++;
      }
    } catch (err) {}
  }
  FX.stagger = stagger;

  /* ---------- 3. 分组收起动画 ----------
     06-ui.js 的 browseToggle 是直接切 class，收起没有过渡。
     这里在捕获阶段记下被点的分组头，冒泡结束后若它刚被收起，
     就先把内容重新撑开、播放收起动画，播完再真正关掉。 */
  document.addEventListener('click', function (e) {
    var head = e.target && e.target.closest ? e.target.closest('#browseSection .bl-gh') : null;
    if (!head) return;
    var wasOpen = head.classList.contains('open');
    if (!wasOpen) return;
    setTimeout(function () {
      try {
        if (head.classList.contains('open')) return;       // 没关成
        var body = head.nextElementSibling;
        if (!body) return;
        body.classList.add('open', 'fx-folding');
        setTimeout(function () {
          body.classList.remove('open', 'fx-folding');
        }, 190);
      } catch (err) {}
    }, 0);
  }, true);

  /* ---------- 4. 数量数字滚动 ----------
     由 renderBrowse 主动调用 FX.setCount(数字, 单位)，不用 MutationObserver
     （自己改 textContent 会再触发观察器，容易自激）。 */
  var countEl = null, countVal = 0, countRaf = 0;
  FX.setCount = function (n, unit) {
    try {
      countEl = countEl || document.getElementById('browseCount');
      if (!countEl) return;
      n = parseInt(n, 10);
      if (!(n >= 0)) { countVal = 0; return; }
      unit = unit || '';
      if (countVal === 0 || countVal === n) {
        countVal = n; countEl.textContent = n + unit; return;
      }
      cancelAnimationFrame(countRaf);
      var from = countVal, t0 = performance.now(), dur = 420;
      countEl.innerHTML = '<span class="fx-num">' + from + '</span>' + unit;
      var span = countEl.querySelector('.fx-num');
      (function step(now) {
        var p = Math.min(1, (now - t0) / dur);
        var ease = 1 - Math.pow(1 - p, 3);
        span.textContent = String(Math.round(from + (n - from) * ease));
        if (p < 1) countRaf = requestAnimationFrame(step);
        else { countVal = n; countEl.textContent = n + unit; }
      })(t0);
    } catch (err) {}
  };

  /* ---------- 5. 字母导航联动：滚到哪个分组，哪个字母高亮并自动滚进可视区 ---------- */
  function syncLetter() {
    try {
      var body = document.getElementById('browseContent');
      var nav = document.querySelector('#browseSection .bl-lnav');
      if (!body || !nav) return;
      var groups = body.querySelectorAll('.bl-grp');
      if (!groups.length) return;
      var top = body.getBoundingClientRect().top + 8;
      var cur = groups[0];
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].getBoundingClientRect().top <= top) cur = groups[i];
        else break;
      }
      var head = cur.querySelector('.bl-gh');
      var letter = head ? (head.querySelector('.bl-gt') || {}).textContent : '';
      if (!letter) return;
      var cells = nav.querySelectorAll('.bl-ln');
      for (var j = 0; j < cells.length; j++) {
        var on = cells[j].textContent === letter;
        cells[j].classList.toggle('cur', on);
        if (on) {
          var left = cells[j].offsetLeft - nav.clientWidth / 2 + cells[j].offsetWidth / 2;
          nav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
        }
      }
    } catch (err) {}
  }
  FX.syncLetter = syncLetter;
  function bindLetterSync() {
    var body = document.getElementById('browseContent');
    if (!body || body._fxLetterBound) return;
    body._fxLetterBound = true;
    var ticking = false;
    body.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; syncLetter(); });
    }, { passive: true });
    syncLetter();
  }

  /* ---------- 6. 列表滚动边缘渐隐 ---------- */
  function bindEdgeFade() {
    var body = document.getElementById('browseContent');
    if (!body || body._fxEdgeBound) return;
    body._fxEdgeBound = true;
    function upd() {
      try {
        body.classList.toggle('fx-top', body.scrollTop > 6);
        body.classList.toggle('fx-bottom', body.scrollTop + body.clientHeight < body.scrollHeight - 6);
      } catch (err) {}
    }
    body.addEventListener('scroll', upd, { passive: true });
    FX.updateEdge = upd;
    upd();
  }

  /* ---------- 7. 列表面板收起动画 ---------- */
  function wrapCloseBrowse() {
    if (typeof window.closeBrowse !== 'function' || window.closeBrowse._fxWrapped) return;
    var orig = window.closeBrowse;
    var wrapped = function () {
      var sec = document.getElementById('browseSection');
      var ov = document.getElementById('browseOverlay');
      if (!sec || sec.classList.contains('hidden')) { return orig.apply(this, arguments); }
      try {
        sec.classList.add('fx-closing');
        if (ov) ov.classList.add('fx-closing');
        setTimeout(function () {
          sec.classList.remove('fx-closing');
          if (ov) ov.classList.remove('fx-closing');
          orig.apply(window, arguments);
        }, 210);
      } catch (err) { orig.apply(this, arguments); }
    };
    wrapped._fxWrapped = true;
    window.closeBrowse = wrapped;
  }

  /* ---------- 8. 结果区内容淡入 ---------- */
  function bindResultFade() {
    var el = document.getElementById('resultContent');
    if (!el || el._fxFadeBound) return;
    el._fxFadeBound = true;
    var raf = 0;
    new MutationObserver(function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        /* 课表页不做整块淡入：横向滑动切周时 #resultContent 每次换内容都会重播这段动画，
           看上去就是「滑完课表往上飘一下」，把原本的手感改掉了。其它页面保留。 */
        if (document.body.classList.contains('schedule-result')) return;
        try {
          el.classList.remove('fx-in');
          void el.offsetWidth;              // 强制重排，动画才会重播
          el.classList.add('fx-in');
          stagger(el);
        } catch (err) {}
      });
    }).observe(el, { childList: true });
  }

  /* ---------- 9. 列表面板内容变化时补 stagger / 边缘渐隐 ---------- */
  function bindBrowseWatch() {
    var el = document.getElementById('browseContent');
    if (!el || el._fxBrowseBound) return;
    el._fxBrowseBound = true;
    var raf = 0;
    new MutationObserver(function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        stagger(el);
        if (FX.updateEdge) FX.updateEdge();
        syncLetter();
      });
    }).observe(el, { childList: true, subtree: true });
  }

  /* ---------- 10. 学期/周次数字切换时的轻微翻转 ---------- */
  function bindWeekFlip() {
    var el = document.querySelector('.tb-r-week');
    if (!el || el._fxFlipBound) return;
    el._fxFlipBound = true;
    new MutationObserver(function () {
      try {
        el.classList.remove('fx-flip');
        void el.offsetWidth;
        el.classList.add('fx-flip');
      } catch (err) {}
    }).observe(el, { childList: true, characterData: true, subtree: true });
  }

  function boot() {
    try { bindLetterSync(); } catch (e) {}
    try { bindEdgeFade(); } catch (e) {}
    try { wrapCloseBrowse(); } catch (e) {}
    try { bindResultFade(); } catch (e) {}
    try { bindBrowseWatch(); } catch (e) {}
    try { bindWeekFlip(); } catch (e) {}
    try { stagger(document); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  /* 面板是懒展开的，过一会儿再兜一次绑定 */
  setTimeout(boot, 800);
})();
