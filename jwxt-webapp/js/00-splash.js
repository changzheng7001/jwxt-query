
/* ---- 老 WebView（Chrome 8x）兼容 helper ----
   真机（Android 11 / 系统 WebView 83~84）不认识一批较新的内置方法与运算符；
   这些一旦出现在任何脚本里，整份文件会直接语法失败，表现为某个函数「凭空消失」。
   统一用下面的 helper 代替：hasOwn(obj,key) / lastOf(arr)。 */
function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
function lastOf(arr) { return arr && arr.length ? arr[arr.length - 1] : undefined; }

/* ==== 入场动画控制器 ====
   只在第一次绘制时工作：HTML 本地加载 = 首帧就是品牌层，
   不会出现“先闪一下空白页再播动画”。
   总时长 1.55s：0–0.80s 扫墨写字标，0.80–1.20s 定格，1.20–1.45s 淡出。
   init() 完成后调用 dismissSplash()，按已经过去的时间补齐剩余时长；
   init 慢于动画时直接淡出，不会让用户多等。 */
(function () {
  var el = document.getElementById('appSplash');
  if (!el) { window.dismissSplash = function () {}; return; }
  var t0 = Date.now();
  /* 入场动画只用来盖住“首帧还没排好”的那一下，绝不为动画而多等：
     init 一完成就撤，只保留一个不空屏的下限（MIN_SHOW）。 */
  var MIN_SHOW = 300;
  var OUT = 200;     /* 淡出时长，与 CSS transition 对齐 */
  var done = false;

  function dismiss() {
    if (done) return;
    done = true;
    var wait = Math.max(0, MIN_SHOW - (Date.now() - t0));
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () {
        el.classList.add('gone');
        /* 移除节点，避免它继续参与合成层 */
        if (el.parentNode) el.parentNode.removeChild(el);
      }, OUT + 60);
    }, wait);
  }
  window.dismissSplash = dismiss;
  /* 兜底：init 抛错或网络请求卡住，2.6s 后也必须撤场 */
  setTimeout(dismiss, 1600);
})();
