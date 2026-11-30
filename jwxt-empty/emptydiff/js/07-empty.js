/* ==== 空教室独立版 · 差异层 ====
   这个文件是空教室版唯一需要单独维护的逻辑。内核（01-06、ui）全部来自主版，
   主版更新后跑一遍 scripts/build-empty-web.sh 就会全量继承。

   设计原则：不删 DOM，只隐藏。
   主版以后新增的入口，默认在空教室版是看不见的——要让它出现，得在这里
   把它从 HIDE 清单里拿掉。这就是「可选择性吸收主版新改动」的开关。 */
(function () {

  /* 空教室版不显示的模块：
     querySection  查询参数浮条（空教室没有名称/星期条件要填）
     todaySection / cacheInfoSection / browseNav / bottomNav  与主版首页强相关
     homeTileGroup / floatPanelGroup / skinGroup  主版专属设置
     siteSection 保留：官网跳转是唯一要留的外链入口 */
  var HIDE = [
    'querySection', 'todaySection', 'cacheInfoSection', 'browseNav', 'bottomNav',
    'homeTileGroup', 'floatPanelGroup', 'skinGroup'
  ];

  function trimUi() {
    document.body.classList.add('empty-only');

    HIDE.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });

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

    /* 悬浮磁贴是 JS 克隆出来的副本，不共享 id，只能按“允许清单”反着收：
       空教室版只留「官网」和「设置」两个竖条，其余全部隐藏 */
    Array.prototype.forEach.call(document.querySelectorAll('.panel-floating'), function (el) {
      var keep = /siteSection|settingsTile/.test(el.id || '');
      if (!keep) el.style.display = 'none';
    });

    /* 网格/列表切换对空教室无意义，收掉 */
    var tg = document.getElementById('tbToggleForm');
    if (tg) tg.style.display = 'none';

    var title = document.querySelector('.topbar-title');
    if (title) title.textContent = '空教室';

    /* 关于页里的版本号与简介按空教室版改写 */
    var about = document.querySelector('.about-brand h3');
    if (about) about.textContent = 'CICP 空教室';
    var aboutVer = document.querySelector('.about-version');
    if (aboutVer) aboutVer.textContent = '空教室版';
    var aboutCopy = document.querySelector('.about-copy');
    if (aboutCopy) aboutCopy.textContent = '从 CICP 教务查询里拆出来的单功能版本，只做空教室。数据来源与主版一致，所需登录态、缓存规则也一致。';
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
    /* init() 会重建类型按钮与学期列表，等它跑完再裁一次 */
    setTimeout(function () {
      trimUi();
      bootQuery();
    }, 60);
  }

  /* 官网跳转：空教室在教务系统里没有带条件的入口，所以只打开页面，不注入查询参数 */
  if (typeof window !== 'undefined') {
    window.officialUrl = function () {
      return BASE + '/jsxsd/kbcx/kbxx_classroom';
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
