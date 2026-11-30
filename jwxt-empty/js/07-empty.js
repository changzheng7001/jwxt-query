/* ==== 空教室独立版：只保留「空教室」一条查询链路 ====
   做法是把主版本的 UI 裁掉，逻辑、解析、缓存、登录全部复用，
   保证两个版本查出来的数据完全一致。 */
(function () {
  function trimUi() {
    document.body.classList.add('empty-only');
    /* 类型按钮只留空教室 */
    var grid = document.getElementById('typeGrid');
    if (grid) {
      Array.prototype.forEach.call(grid.querySelectorAll('.type-btn'), function (b) {
        if (b.dataset.v !== 'empty') b.style.display = 'none';
      });
      Array.prototype.forEach.call(grid.querySelectorAll('.entry-heading'), function (h) {
        h.style.display = 'none';
      });
    }
    /* 一次性磁贴只留设置（改校历、清缓存还要用） */
    var site = document.getElementById('siteSection');
    if (site) site.style.display = 'none';
    /* 首页其它区块与导航 */
    ['bottomNav', 'todaySection', 'cacheInfoSection', 'browseNav', 'skinGroup', 'homeTileGroup', 'floatPanelGroup'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    /* 顶栏文案 */
    var title = document.querySelector('.topbar-title');
    if (title) title.textContent = '空教室';
  }

  function bootQuery() {
    try {
      if (typeof runQueryTile === 'function') { runQueryTile('empty'); return; }
      if (typeof selectType === 'function' && typeof runQuery === 'function') {
        selectType('empty');
        var wk = document.getElementById('queryWeek');
        if (wk) wk.value = String(currentWeek());
        runQuery(false);
      }
    } catch (e) {}
  }

  function start() {
    try { if (typeof setSkin === 'function') setSkin('plain'); } catch (e) {}
    trimUi();
    /* 等 init() 把类型按钮、学期列表都建好再裁 */
    setTimeout(function () {
      trimUi();
      try { if (typeof S !== 'undefined' && !S.loggedIn) { if (typeof showLogin === 'function') showLogin(); return; } } catch (e) {}
      bootQuery();
    }, 60);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
