package com.cicp.jwxt;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.Map;

/**
 * WebViewClient that replays the app's session cookie for every request to the
 * jwxt host, so pages (and their sub-resources) load as the logged-in user.
 */
public class CookieWebClient extends WebViewClient {

    private final String host;
    private final String cookie;
    /**
     * native 原站会话截止时间戳（实例字段，绝不能加 static）。
     * 之前写成 static，结果打开一次原站页后 120 秒内，主 App 的所有页面请求都会被当成
     * 「原站页」处理（摘 viewport、零注入），造成改造页与原站页互相污染。
     */
    private volatile long nativeUntil = 0L;
    private final int padTop;
    private final int padBottom;
    private String userCss = "";
    private String userJs = "";
    /**
     * 待回填的查询条件（URL 编码的 JSON）。放在字段里而不是只靠 URL：
     * 目标页一旦被服务端重定向，URL 上的 __q 就没了，条件也就跟着丢。
     * 这里在拦截到带 __q 的请求时把它存下来，页面真正加载完再注入一次。
     */
    private volatile String pendingQuery = null;
    private static final String UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

    public CookieWebClient(String host, String cookie) {
        this(host, cookie, 0, 0);
    }

    public CookieWebClient(String host, String cookie, int padTop, int padBottom) {
        this.host = host;
        this.cookie = cookie == null ? "" : cookie;
        this.padTop = padTop;
        this.padBottom = padBottom;
    }

    /** 教务页面：上下留白，避免顶到状态栏；应用自己的页面：去掉留白 */
    private void applyInset(WebView view, String url) {
        try {
            boolean third = url != null && url.contains(host);
            view.setPadding(0, third ? padTop : 0, 0, third ? padBottom : 0);
            view.setBackgroundColor(third ? 0xFFEEF0F4 : 0x00000000);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
        applyInset(view, url);
        super.onPageStarted(view, url, favicon);
    }

    private static final String MOBILE_JS =
        "(function(){try{"
        + "var id='jwxt-mobile-js',old=document.getElementById(id);if(old)old.parentNode.removeChild(old);"
        + "var s=document.createElement('style');s.id=id;"
        + "s.textContent='.sidebar,.new-main .main .sidebar{display:none!important}'"
        + "+'.main,.new-main .main{margin-left:0!important;padding-left:0!important;width:100%!important}'"
        + "+'.iframeClass,#iframeClass{margin-left:0!important;padding-left:0!important;width:100%!important;left:0!important}'"
        + "+'.container,.content,.main-content,.main_content,.mainbody,.mainBody,.wrap,.wrapper,.box,.panel,.contentbox,.new-main,.index-main{width:auto!important;min-width:0!important;max-width:100%!important;margin-left:0!important}'"
        + "+'table{max-width:none!important}'"
        + "+'.kbcontent1,.kbcontent,.kb{white-space:normal!important;word-break:break-all!important}'"
        + "+'img{max-width:100%!important;height:auto!important}'"
        + "+'body{overflow-x:auto!important}'"
        + "+'.top div{width:auto!important}';"
        + "document.documentElement.appendChild(s);"
        + "}catch(e){}})();";

    @Override
    public void onPageFinished(WebView view, String url) {
        applyInset(view, url);
        try {
            if (url != null && url.contains(host)) view.evaluateJavascript(MOBILE_JS, null);
        } catch (Throwable ignored) {
        }
        /* 带参数跳转的兜底：URL 上的 __q 被重定向冲掉时，靠这里再注入一次。
           只对课表查询页生效，且用完即清，避免提交表单后再次触发造成死循环。 */
        try {
            String q = pendingQuery;
            if (q != null && url != null && url.contains("/kbcx/")) {
                pendingQuery = null;
                view.evaluateJavascript(prefillBody(q), null);
            }
        } catch (Throwable ignored) {
        }
        super.onPageFinished(view, url);
    }

    /** 移动端主框架页面，随 APK 打包在 assets 里，避免在 Java 里拼大段 HTML */
    private String mobilePage;

    private String loadMobilePage(WebView view) {
        if (mobilePage != null) return mobilePage;
        InputStream in = null;
        try {
            in = view.getContext().getAssets().open("jwxt-mobile.html");
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            mobilePage = new String(bos.toByteArray(), "UTF-8");
        } catch (Throwable t) {
            mobilePage = null;
        } finally {
            try { if (in != null) in.close(); } catch (Throwable ignored) { }
        }
        return mobilePage;
    }

    /** 主框架是「侧栏菜单 + iframe」，手机上必须整页替换，压 CSS 救不回来 */
    private static boolean isFrameworkPage(String url) {
        if (url == null) return false;
        // mobile=0 / native=1：用户主动要求查看原生官网页面，不替换为移动版
        if (url.contains("mobile=0") || url.contains("native=1")) return false;
        return url.contains("/framework/xsMainV.htmlx") || url.contains("/framework/xsMain.jsp");
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        try {
            String url = request.getUrl().toString();
            String h = request.getUrl().getHost();
            if (h == null || host == null || !h.equals(host)) return null;
            String method = request.getMethod();
            if (method != null && !"GET".equalsIgnoreCase(method)) return null;
            // 主框架整页换成移动端版：抽屉菜单 + 我的桌面，子页面仍走原站
            if (isFrameworkPage(url)) {
                String page = loadMobilePage(view);
                if (page != null) {
                    try {
                        return new WebResourceResponse("text/html", "UTF-8",
                                new ByteArrayInputStream(page.getBytes("UTF-8")));
                    } catch (Throwable ignored) {
                        // 读不到就退回下面的原站 + 注入逻辑
                    }
                }
            }
            // native=1：原站页面彻底原样返回。不删 viewport、不插 viewport、不加 CSS、不加 JS，
            // 一个字节都不改，和外部浏览器打开完全一致；留白只由 InAppOpen 在 WebView 上处理。
            if (url.contains("native=1")) {
                nativeUntil = System.currentTimeMillis() + 120000L;
                // 摘掉页面自带的 device-width viewport，换成固定 1042 版面宽度：
                // 这样 WebView 始终按 1042 布局（侧栏才会显示），再自动缩到屏宽（≈0.374）一屏可见。
                // 页面自己的 CSS/JS/结构一律不动，只补一个 viewport + 一条侧栏保活。
                return fetch(url, nativeInsetStyle(), true);
            }
            // native 会话期内的 iframe 子 frame 同样摘掉自带 viewport，其余原样。
            // 严格限定在 /jsxsd/framework/ 路径：抽屉里点开的其他原站页（成绩、公告等）
            // 在 120 秒窗口内仍然走正常的移动端注入，不会被这里误伤。
            if (System.currentTimeMillis() < nativeUntil && url.contains("/jsxsd/framework/")) {
                return fetch(url, nativeInsetStyle(), true);
            }
            // HTML（含 iframe 子页）都注入适配样式；二进制资源在 fetch 里原样返回，不会损坏
            boolean nativeMode = url.contains("native=1");
            String inject = nativeMode ? nativeInsetStyle() : insetStyle(url);
            // 目标查询页带回填条件：注入脚本把条件填进表单并提交，实现带参数跳转
            String q = nativeMode ? null : extractQuery(url);
            if (q != null) {
                pendingQuery = q;
                inject = inject + prefillScript(q);
            }
            return fetch(url, inject, true);
        } catch (Throwable t) {
            return null;
        }
    }

    /** 外部（例如 InAppOpen）把条件先存进来，页面加载完再注入 */
    public void rememberQuery(String encodedJson) {
        if (encodedJson != null && encodedJson.length() > 0) pendingQuery = encodedJson;
    }

    /** 从 URL 里取出 __q 参数（已 URL 编码的 JSON），做白名单过滤后返回 */
    static String extractQuery(String url) {
        if (url == null) return null;
        int i = url.indexOf("__q=");
        if (i < 0) return null;
        String s = url.substring(i + 4);
        int amp = s.indexOf('&');
        if (amp >= 0) s = s.substring(0, amp);
        int hash = s.indexOf('#');
        if (hash >= 0) s = s.substring(0, hash);
        if (s.length() == 0 || s.length() > 2048) return null;
        StringBuilder ok = new StringBuilder(s.length());
        for (int k = 0; k < s.length(); k++) {
            char c = s.charAt(k);
            if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')
                    || c == '%' || c == '-' || c == '_' || c == '.' || c == '~'
                    || c == '!' || c == '*' || c == '\'' || c == '(' || c == ')') {
                ok.append(c);
            }
        }
        return ok.length() == 0 ? null : ok.toString();
    }

    /** 把查询条件回填到官网表单并自动提交，让「前往官网」带着当前条件进去 */
    private static String prefillScript(String encodedJson) {
        return "<script id=\"jwxt-prefill\">" + prefillBody(encodedJson) + "</script>";
    }

    /* prefillBody 出来的就是纯 JS：轮询等表单出现 → 填条件 → 提交。
       找不到 Form1 时退到页面上的「查询」按钮；页面还没加载出表单就 200ms 一轮重试。 */

    private static String prefillBody(String encodedJson) {
        String js =
            "(function(){"
            + "var raw=\"" + encodedJson + "\";"
            + "var q=null;try{q=JSON.parse(decodeURIComponent(raw));}catch(e){return;}"
            + "if(!q||!q.t)return;"
            + "if(window.__jwxtPrefill)return;window.__jwxtPrefill=true;"
            + "var nameField=null;"
            + "if(q.t==='teacher'||q.t==='classroom')nameField='skjs';"
            + "else if(q.t==='class')nameField='skbj';"
            + "else if(q.t==='course')nameField='kcmc';"
            + "function find(n){return document.querySelector('[name=\"'+n+'\"]')||document.getElementById(n);}"
            + "function setv(n,v){"
            + "if(v==null||v==='')return false;"
            + "var el=find(n);if(!el)return false;"
            + "if(el.tagName==='SELECT'){"
            + "var hit=-1,i,vs=String(v).replace(/\\s+/g,'');"
            + "for(i=0;i<el.options.length;i++){if(el.options[i].value===v){hit=i;break;}}"
            + "if(hit<0&&/^\\d+$/.test(v)){var pad=('0'+v).slice(-2);for(i=0;i<el.options.length;i++){if(el.options[i].value===pad){hit=i;break;}}}"
            + "if(hit<0){for(i=0;i<el.options.length;i++){if((el.options[i].text||'').replace(/\\s+/g,'')===vs){hit=i;break;}}}"
            + "if(hit<0)return false;"
            + "el.selectedIndex=hit;"
            + "}else{el.value=v;}"
            + "try{el.dispatchEvent(new Event('change',{bubbles:true}));}catch(e){}"
            + "try{if(window.jQuery)jQuery(el).trigger('change');}catch(e){}"
            + "return true;"
            + "}"
            + "function submit(){"
            + "var f=document.getElementById('Form1')||document.querySelector('form');"
            + "if(f){try{f.submit();return true;}catch(e){}"
            + "try{if(f.requestSubmit){f.requestSubmit();return true;}}catch(e){}}"
            + "var bs=document.querySelectorAll('button,input[type=button],input[type=submit],a');"
            + "for(var i=0;i<bs.length;i++){"
            + "var t=(bs[i].textContent||bs[i].value||'').replace(/\\s+/g,'');"
            + "if(t==='查询'||t==='搜索'||t==='检索'){try{bs[i].click();return true;}catch(e){}}"
            + "}"
            + "return false;"
            + "}"
            + "var tries=0;"
            + "function run(){"
            + "tries++;"
            + "if(nameField&&!find(nameField)){if(tries<40){setTimeout(run,200);}return;}"
            + "try{setv('xnxqh',q.sem);}catch(e){}"
            + "if(nameField){try{setv(nameField,q.name);}catch(e){}}"
            + "if(q.week){try{setv('zc1',q.week);setv('zc2',q.week);}catch(e){}}"
            + "if(submit())return;"
            + "if(tries<40){setTimeout(run,200);}"
            + "}"
            + "setTimeout(run,300);"
            + "})();";
        return js;
    }

    private String guessMime(String url) {
        String u = url == null ? "" : url.toLowerCase();
        int q = u.indexOf('?');
        if (q > 0) u = u.substring(0, q);
        if (u.endsWith(".css")) return "text/css";
        if (u.endsWith(".js")) return "application/javascript";
        if (u.endsWith(".png")) return "image/png";
        if (u.endsWith(".jpg") || u.endsWith(".jpeg")) return "image/jpeg";
        if (u.endsWith(".gif")) return "image/gif";
        if (u.endsWith(".svg")) return "image/svg+xml";
        if (u.endsWith(".woff") || u.endsWith(".woff2") || u.endsWith(".ttf")) return "font/woff2";
        return "text/html";
    }

    public void setUserScript(String css, String js) {
        this.userCss = css == null ? "" : css;
        this.userJs = js == null ? "" : js;
    }

    /** 把 PC 版教务系统压成手机版：主文档和 iframe 子页都要适配 */
    /** 上下留白 + 用户自定义样式/脚本，一起写进页面 */
    private static final String MOBILE_CSS =
        // 基础：文档宽度跟随屏幕，禁止出现横向溢出
        "html,body{width:auto!important;min-width:0!important;max-width:100%!important;}"
        // 主文档：隐藏侧栏，主区去掉 left 偏移
        + ".new-main .main .sidebar,.sidebar{display:none!important;}"
        + ".main,.new-main .main{margin-left:0!important;padding-left:0!important;width:100%!important;}"
        + ".iframeClass,#iframeClass{padding-left:0!important;margin-left:0!important;width:100%!important;left:0!important;}"
        + ".new-main .main .sidebar.shrink + .iframeClass{padding-left:0!important;}"
        + ".top div{width:auto!important;}"
        // iframe 子页：常见固定宽度容器改为铺满
        + ".container,.content,.main-content,.main_content,.mainbody,.mainBody,.wrap,.wrapper,.box,.panel,.contentbox,.new-main,.index-main{"
        + "width:auto!important;min-width:0!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;}"
        // 表格：保持自然宽度，宽表（如 49 列课表）交给外层横向滚动，避免压缩后无法阅读
        + "table{max-width:none!important;}"
        // 课表/格子内容允许换行，避免单格文字把列宽撑开
        + ".kbcontent1,.kbcontent,.kb,.td,.td1,.td2{white-space:normal!important;word-break:break-all!important;}"
        // 表单控件自适应，不再按固定 px 宽
        + "input[type=text],input[type=password],input[type=search],select,textarea{max-width:100%!important;box-sizing:border-box!important;}"
        // 图片不溢出
        + "img{max-width:100%!important;height:auto!important;}"
        // 横向滚动兜底：子页宽表可在页面内左右拖动
        + "body{overflow-x:auto!important;-webkit-overflow-scrolling:touch;}";

    /** PC 页面普遍没有 viewport，必须补一个，否则 WebView 仍按 980px 逻辑宽度渲染 */
    // 原站模式：只保留状态栏/手势条留白，版面完全交还原站，默认缩到最小、可双指放大
    /** 供外部复用同一个移动 UA */
    public static String UA() {
        return UA;
    }

    private String nativeInsetStyle() {
        // 全部做成页面内的东西，退出原站页时随页面一起消失，不残留到改造页面。
        // viewport 回到与 V218 相同的写法（去掉 minimum-scale，那一条会让 WebView 改用屏幕宽布局、把侧栏收掉）。
        return "<meta name=\"viewport\" content=\"width=1042,initial-scale=0.374,"
            + "maximum-scale=3,user-scalable=yes\">"
            + "<style id=\"jwxt-native\">"
            // 顶部黑条：一条固定定位的黑色色块，不涂整页背景（上一版把 html 背景涂黑，导致大面积黑底）
            + "html::before{content:'';position:fixed;top:0;left:0;width:100%;height:40px;"
            + "background:#000;z-index:2147483647;pointer-events:none;}"
            // 给内容让出这条黑边；背景保持白，不整页涂黑
            + "html{background:#fff!important;}"
            + "body{padding-top:40px!important;box-sizing:border-box!important;}"
            // 侧栏保活
            + ".sidebar{display:block!important;visibility:visible!important;opacity:1!important;"
            + "transform:none!important;width:275px!important;max-width:none!important;position:relative!important;}"
            + "</style>";
    }

    private static final String VIEWPORT_META =
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,maximum-scale=3,user-scalable=yes\">";

    private String insetStyle(String url) {
        StringBuilder sb = new StringBuilder();
        // viewport 必须放在最前面，先于任何样式生效
        sb.append(VIEWPORT_META);
        // 状态栏留白：Android 15 上原生的 status_bar_height 取不到可靠值，
        // 统一在页面侧给 32px 顶部留白，保证任何页面（含原站 PC 页）都不会顶到状态栏下面
        sb.append("<style id=\"jwxt-inset\">")
          .append("html{padding-top:32px!important;box-sizing:border-box!important;background:#EEF0F4!important}")
          .append("body{padding-bottom:26px!important;box-sizing:border-box!important;background:#fff!important}")
          .append("</style>");
        if (padBottom > 0) {
            sb.append("<style id=\"jwxt-inset-b\">html{padding-bottom:").append(padBottom)
              .append("px!important;box-sizing:border-box!important}</style>");
        }
        sb.append("<style id=\"jwxt-mobile\">").append(MOBILE_CSS).append("</style>");
        if (userCss.length() > 0) sb.append("<style id=\"jwxt-user\">").append(userCss).append("</style>");
        if (userJs.length() > 0) {
            // 自定义脚本用 try/catch 包一层：脚本报错不能影响页面本身可用
            sb.append("<script id=\"jwxt-user-js\">try{")
              .append(userJs.replace("</script>", "<\\/script>"))
              .append("}catch(e){(function(){try{console.warn('[jwxt-user-js]',e);}catch(_){}})();}</script>");
        }
        return sb.length() == 0 ? null : sb.toString();
    }

    private WebResourceResponse fetch(String url, String injectCss, boolean stripViewport) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setRequestMethod("GET");
            c.setConnectTimeout(12000);
            c.setReadTimeout(18000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", UA);
            if (cookie.length() > 0) c.setRequestProperty("Cookie", cookie);
            int code = c.getResponseCode();
            if (code >= 400) return null;
            String mime = c.getContentType();
            String enc = "UTF-8";
            if (mime != null) {
                String[] bits = mime.split(";");
                mime = bits[0].trim();
                for (int i = 1; i < bits.length; i++) {
                    String b = bits[i].trim();
                    if (b.toLowerCase().startsWith("charset=")) {
                        enc = b.substring(8).trim();
                        break;
                    }
                }
            }
            if (mime == null || mime.length() == 0 || mime.indexOf('/') < 0) mime = guessMime(url);
            InputStream in = c.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            byte[] raw = bos.toByteArray();
            boolean isHtml = mime != null && mime.toLowerCase().indexOf("html") >= 0;
            if (injectCss != null && isHtml && raw.length > 0) {
                String body = new String(raw, enc);
                if (stripViewport) {
                    // 原站模式：原页面自带的 viewport 会覆盖我们注入的，按 device-width 排版会挤掉侧栏和快捷入口
                    body = body.replaceAll("(?is)<meta[^>]+name\\s*=\\s*[\\\"']viewport[\\\"'][^>]*>", "");
                }
                int at = body.toLowerCase().indexOf("<head");
                int gt = at >= 0 ? body.indexOf('>', at) : -1;
                if (gt > 0) body = body.substring(0, gt + 1) + injectCss + body.substring(gt + 1);
                else body = injectCss + body;
                raw = body.getBytes(enc);
            }
            // 非 HTML（CSS/JS/图片）原样返回，不能解码再编码，否则二进制会被破坏
            return new WebResourceResponse(mime, enc, new ByteArrayInputStream(raw));
        } catch (Throwable t) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
