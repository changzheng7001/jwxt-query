package com.cicp.jwxt;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 主界面：纯 WebView 包装，前端 assets/index.html 负责 UI 与查询。
 * 会话由 cookieStore 手动管理并持久化到 SharedPreferences("jwxt","cookies")，
 * httpRequest 手动跟随重定向、解析 Set-Cookie，登录态跨启动保留。
 */
public class MainActivity extends Activity {
    private static final String CH_SILENT = "jwxt_today_silent";
    private static final String CH_SOUND = "jwxt_today_sound";
    /* 通知是否出声。持久化在 SharedPreferences("jwxt","notify_sound")，
       onCreate 就读出来——不能只靠 Web 层的 setNotifySound 桥调用，那个要等页面加载完。 */
    private static volatile boolean notifySoundOn = false;
    private static volatile boolean notifiedOnce = false;
    private static final String PREF_NOTIFY_SOUND = "notify_sound";

    private StringBuilder cookieStore = new StringBuilder();
    private WebView webView;
    /* 系统返回键先问 Web 层（window.__jwxtBack）：正在处理时挡住重复点击 */
    private boolean backPending = false;
    /**
     * 网络请求线程池：查询不再占用 WebView 主线程。
     * 不用 static：Activity 销毁后静态池若被 shutdown，之后所有请求都会
     * RejectedExecutionException（表现为 JS 报 "Java exception was raised"）。
     */
    private java.util.concurrent.ExecutorService netPool;
    /** V362：应用内更新（检查 GitHub Release / 下载 / 拉起安装） */
    private AppUpdater appUpdater;
    /** V363：内测邀请码，只负责把云端名单文本取回来（校验在 JS 里做） */
    private InviteVerifier inviteVerifier;

    private synchronized java.util.concurrent.ExecutorService netPool() {
        if (netPool == null || netPool.isShutdown()) {
            netPool = java.util.concurrent.Executors.newFixedThreadPool(3, new java.util.concurrent.ThreadFactory() {
                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "jwxt-net");
                    t.setDaemon(true);
                    return t;
                }
            });
        }
        return netPool;
    }
    /** cookieStore 会被后台线程读改，短临界区加锁（不能把整个请求包进去） */
    private final Object cookieLock = new Object();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        diagLog("onCreate", "savedState=" + (savedInstanceState != null));
        setContentView(R.layout.activity_main);

        Window w = getWindow();
        w.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(0);
        View dec = w.getDecorView();
        dec.setSystemUiVisibility(dec.getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        if (Build.VERSION.SDK_INT >= 35) {
            // 强制边到边布局下，把输入法占用的区域从 WebView 的高度里扣掉。
            View root = findViewById(R.id.activity_root);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                int ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
                view.setPadding(0, 0, 0, ime);
                return insets;
            });
            root.requestApplyInsets();
        }

        notifySoundOn = getSharedPreferences("jwxt", MODE_PRIVATE).getBoolean(PREF_NOTIFY_SOUND, false);

        webView = findViewById(R.id.webview);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setSaveFormData(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setAllowFileAccessFromFileURLs(false);
        webView.addJavascriptInterface(new WebAppInterface(), "Android");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());
        appUpdater = new AppUpdater(this, new AppUpdater.Emitter() {
            @Override
            public void emit(JSONObject ev) {
                try {
                    diagLog("update", ev.optString("type") + "/" + ev.optString("status"));
                } catch (Throwable ignored) {
                }
                postUpdateEvent(ev);
            }
        });
        inviteVerifier = new InviteVerifier(new InviteVerifier.Emitter() {
            @Override
            public void emit(JSONObject ev) {
                try {
                    diagLog("invite", ev.optString("type") + "/" + (ev.optBoolean("ok") ? "ok" : "fail"));
                } catch (Throwable ignored) {
                }
                postInviteEvent(ev);
            }
        });
        restoreCookies();
        webView.loadUrl("file:///android_asset/index.html");

        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 2001);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        diagLog("onResume", "url=" + (webView == null ? "null" : String.valueOf(webView.getUrl())));
        dispatchSystemTheme();
        /* V362：从「允许安装未知应用」设置页或系统安装器回来时通知更新模块 */
        if (appUpdater != null) {
            try {
                appUpdater.onResumeFromOwner();
            } catch (Throwable ignored) {
            }
        }
        String gotoExtra = getIntent().getStringExtra("goto");
        if (gotoExtra != null && gotoExtra.equals("schedule")) {
            new Handler().postDelayed(new Runnable() {
                @Override
                public void run() {
                    gotoSchedule();
                }
            }, 800);
            getIntent().removeExtra("goto");
        }
    }

    /* V349：切后台前把 WebView 的 Cookie 刷盘，降低强停/杀进程后登录态丢失的概率 */
    @Override
    protected void onPause() {
        super.onPause();
        try {
            CookieManager.getInstance().flush();
        } catch (Throwable ignored) {
        }
        diagLog("onPause", "flush cookies");
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        dispatchSystemTheme();
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            exitApp();
            return;
        }
        /* V351：先看主 WebView 现在显示的是谁。
           官网（应用内打开）走的是旧 InAppOpen 管线，页面就加载在主 WebView 里；
           前端返回栈 __jwxtBack 只存在于 index.html，在官网页上问它必然得到 'exit'，
           这正是 V347 之后「官网里一按返回就退出 App」的根源。
           所以：显示官网时按 V347 之前的老办法走 WebView 历史回上一页；
           回到 index.html 后由前端既有的 saveReturnState/restoreReturnState 落回原页面。 */
        String cur = null;
        try { cur = webView.getUrl(); } catch (Throwable ignored) { }
        boolean appPage = cur == null || cur.startsWith("file:///android_asset/") || cur.startsWith("about:");
        if (!appPage) {
            try {
                if (webView.canGoBack()) {
                    webView.goBack();
                    diagLog("back", "site goBack");
                } else {
                    diagLog("back", "site exit");
                    exitApp();
                }
            } catch (Throwable t) {
                exitApp();
            }
            return;
        }
        if (backPending) return;
        backPending = true;
        /* V347：系统返回键先交给 Web 层的返回栈（关弹层 / 回上一页）；
           只有 Web 层明确回 "exit" 时才真正退出 App */
        webView.evaluateJavascript(
                "(function(){try{return window.__jwxtBack?window.__jwxtBack():'exit'}catch(e){return 'exit'}})()",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        backPending = false;
                        if (value == null || value.contains("exit")) exitApp();
                    }
                });
    }

    private void exitApp() {
        super.onBackPressed();
    }

    /* V349：原生侧诊断日志，写入 SharedPreferences("jwxt","native_log")，
       导出日志时由 JS 通过 Android.getNativeLogs() 一并带出；最多保留约 8000 字符 */
    private synchronized void diagLog(String tag, String msg) {
        try {
            SharedPreferences p = getSharedPreferences("jwxt", MODE_PRIVATE);
            String old = p.getString("native_log", "");
            String line = new SimpleDateFormat("MM-dd HH:mm:ss", Locale.CHINA).format(new Date())
                    + " [" + tag + "] " + (msg == null ? "" : msg) + "\n";
            String all = old + line;
            if (all.length() > 8000) all = all.substring(all.length() - 8000);
            p.edit().putString("native_log", all).apply();
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 2001 && grantResults.length > 0
                && grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            webView.evaluateJavascript("window.__retryNotif&&window.__retryNotif()", null);
        }
    }

    @Override
    protected void onDestroy() {
        try {
            synchronized (this) {
                if (netPool != null) netPool.shutdownNow();
                netPool = null;
            }
        } catch (Throwable ignored) {
        }
        try {
            if (appUpdater != null) appUpdater.shutdown();
        } catch (Throwable ignored) {
        }
        try {
            if (inviteVerifier != null) inviteVerifier.shutdown();
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }

    /** V362：把更新模块的事件回传给 Web 层（window.__updateEvent(JSON字符串)） */
    private void postUpdateEvent(final JSONObject ev) {
        if (ev == null || webView == null) return;
        final String js = "window.__updateEvent&&window.__updateEvent("
                + JSONObject.quote(ev.toString()) + ")";
        try {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (webView != null) webView.evaluateJavascript(js, null);
                    } catch (Throwable ignored) {
                    }
                }
            });
        } catch (Throwable ignored) {
        }
    }

    /** V363：把内测名单的拉取结果回传 Web 层（window.__inviteEvent(JSON字符串)） */
    private void postInviteEvent(final JSONObject ev) {
        if (ev == null || webView == null) return;
        final String js = "window.__inviteEvent&&window.__inviteEvent("
                + JSONObject.quote(ev.toString()) + ")";
        try {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (webView != null) webView.evaluateJavascript(js, null);
                    } catch (Throwable ignored) {
                    }
                }
            });
        } catch (Throwable ignored) {
        }
    }

    private void dispatchSystemTheme() {
        if (webView != null) {
            webView.evaluateJavascript("window.onSystemThemeChanged&&window.onSystemThemeChanged()", null);
        }
    }

    public void gotoSchedule() {
        webView.evaluateJavascript("window.__gotoSchedule&&window.__gotoSchedule()", null);
    }

    public void restoreCookies() {
        String c = getSharedPreferences("jwxt", MODE_PRIVATE).getString("cookies", "");
        if (c != null && !c.isEmpty()) {
            synchronized (cookieLock) {
                cookieStore = new StringBuilder(c);
            }
        }
    }

    public void saveCookies() {
        String ck;
        synchronized (cookieLock) {
            ck = cookieStore == null ? "" : cookieStore.toString();
        }
        if (!ck.isEmpty()) {
            getSharedPreferences("jwxt", MODE_PRIVATE).edit()
                    .putString("cookies", ck).apply();
        }
    }

    /** JS 桥：前端通过 window.Android.xxx() 调用 */
    private class WebAppInterface {

        @JavascriptInterface
        public void openInApp(String url) {
            /* V351：回退到 V347 之前的旧管线 —— 官网直接加载进主 WebView，
               由 InAppOpen 负责会话预热、手机适配、自定义注入和登录兜底；
               返回键在 onBackPressed 里按 URL 分流走 WebView 历史。
               V349 改独立 WebActivity 的做法丢了预热/适配管线（二级页跳登录、
               页面拖不动），且独立窗口的深色主题带来黑边，全部废弃。 */
            diagLog("openInApp", "InAppOpen url=" + url);
            try {
                InAppOpen.open(MainActivity.this, url);
            } catch (Throwable t) {
                diagLog("openInApp-err", String.valueOf(t));
            }
        }

        @JavascriptInterface
        public boolean getSystemDarkMode() {
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public String httpRequest(String method, String url, String body) {
            try {
                return followRequest(method, url, body, 0);
            } catch (Exception e) {
                return "ERROR:" + e.getMessage();
            }
        }

        /**
         * 异步版 httpRequest：请求在后台线程跑，完成后回 UI 线程调
         * window.__netDone(id, err, data)。同步那版会让整个 WebView 主线程
         * 卡在请求上（页面假死、动画掉帧），查询一律走这个。
         * err 为空串表示成功。
         */
        @JavascriptInterface
        public void requestAsync(final String id, final String method, final String url, final String body) {
            try {
                startAsync(id, method, url, body);
            } catch (Throwable t) {
                reportAsync(id, "异步通道不可用：" + (t.getMessage() == null ? t.toString() : t.getMessage()));
            }
        }

        /**
         * 名录专用异步通道：下载 + 扫标签都在后台线程做完，只把名字数组交给前端。
         * 整份 3MB HTML 不再进 JS 主线程（实测那一下就要 100ms 以上）。
         * 扫不出来时回空串，前端当次退回 requestAsync + 全量解析。
         */
        @JavascriptInterface
        public void requestListAsync(final String id, final String method, final String url, final String body) {
            try {
                netPool().execute(new Runnable() {
                    @Override
                    public void run() {
                        String payload = "";
                        String err = "";
                        try {
                            String data = followRequest(method, url, body, 0);
                            if (data != null && data.startsWith("ERROR:")) {
                                err = data.substring(6);
                            } else {
                                payload = NameScan.scan(data);
                                if (payload.isEmpty() && err.isEmpty()) err = "SCAN_FALLBACK";
                            }
                        } catch (Throwable t) {
                            err = t.getMessage() == null ? t.toString() : t.getMessage();
                        }
                        reportListAsync(id, err, payload);
                    }
                });
            } catch (Throwable t) {
                reportListAsync(id, "异步通道不可用：" + (t.getMessage() == null ? t.toString() : t.getMessage()), "");
            }
        }

        private void reportListAsync(final String id, final String err, final String payload) {
            final String js = "window.__listDone&&window.__listDone("
                    + JSONObject.quote(id == null ? "" : id) + ","
                    + JSONObject.quote(err == null ? "" : err) + ","
                    + JSONObject.quote(payload == null ? "" : payload) + ")";
            try {
                if (webView != null) webView.post(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            if (webView != null) webView.evaluateJavascript(js, null);
                        } catch (Throwable ignored) {
                        }
                    }
                });
            } catch (Throwable ignored) {
            }
        }

        private void startAsync(final String id, final String method, final String url, final String body) {
            netPool().execute(new Runnable() {
                @Override
                public void run() {
                    String data = "";
                    String err = "";
                    try {
                        data = followRequest(method, url, body, 0);
                        if (data != null && data.startsWith("ERROR:")) {
                            err = data.substring(6);
                            data = "";
                        }
                    } catch (Throwable t) {
                        err = t.getMessage() == null ? t.toString() : t.getMessage();
                        data = "";
                    }
                    reportAsync(id, err, data);
                }
            });
        }

        /** 回 UI 线程把结果交给前端；data 为空、err 非空即失败 */
        private void reportAsync(final String id, final String err, final String data) {
            final String js = "window.__netDone&&window.__netDone("
                    + JSONObject.quote(id == null ? "" : id) + ","
                    + JSONObject.quote(err == null ? "" : err) + ","
                    + JSONObject.quote(data == null ? "" : data) + ")";
            Runnable r = new Runnable() {
                @Override
                public void run() {
                    try {
                        if (webView != null) webView.evaluateJavascript(js, null);
                    } catch (Throwable ignored) {
                    }
                }
            };
            try {
                if (webView != null) webView.post(r);
            } catch (Throwable ignored) {
            }
        }

        private void reportAsync(String id, String err) {
            reportAsync(id, err, "");
        }

        /** 手动跟随重定向（最多 5 跳），解析 Set-Cookie 存入 cookieStore。 */
        private String followRequest(String method, String urlStr, String body, int depth) throws Exception {
            if (depth > 5) return "ERROR: too many redirects";
            URL url = new URL(urlStr);
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setRequestMethod(method);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");
            c.setRequestProperty("Referer", "https://jwxt.cicp.edu.cn/");
            c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9");
            c.setRequestProperty("Accept-Encoding", "identity");
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(15000);
            String ck;
            synchronized (cookieLock) {
                ck = cookieStore.toString();
            }
            if (!ck.isEmpty()) {
                c.setRequestProperty("Cookie", ck);
            }
            if ("POST".equals(method)) {
                c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                c.setDoOutput(true);
                if (body != null && !body.isEmpty()) {
                    OutputStream os = c.getOutputStream();
                    os.write(body.getBytes("UTF-8"));
                    os.flush();
                    os.close();
                }
            }
            int code = c.getResponseCode();
            Map<String, List<String>> headers = c.getHeaderFields();
            if (headers != null) {
                for (Map.Entry<String, List<String>> e : headers.entrySet()) {
                    String k = e.getKey();
                    if (k != null && k.equalsIgnoreCase("Set-Cookie")) {
                        for (String raw : e.getValue()) {
                            int semi = raw.indexOf(';');
                            String pair = semi > 0 ? raw.substring(0, semi) : raw;
                            int eq = pair.indexOf('=');
                            if (eq > 0) {
                                addCookie(pair.substring(0, eq).trim(), pair.substring(eq + 1).trim());
                            }
                        }
                    }
                }
            }
            if (code == 302 || code == 301) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc != null) {
                    if (loc.startsWith("/")) {
                        loc = url.getProtocol() + "://" + url.getHost() + loc;
                    }
                    loc = upgradeToHttps(loc);
                    return followRequest("GET", loc, null, depth + 1);
                }
            }
            java.io.InputStream is = code < 400 ? c.getInputStream() : c.getErrorStream();
            BufferedReader in = new BufferedReader(new InputStreamReader(is, "UTF-8"));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = in.readLine()) != null) {
                sb.append(line).append("\n");
            }
            in.close();
            c.disconnect();
            return sb.toString();
        }

        /** 教务偶尔在 302 里给绝对 http 地址；同域改走 https，少一点明文面。
         *  只对教务域名做，其他域名的 http 一律不动（宁可报错也不改写第三方地址）。
         *  注意：这不是"可以删掉 network_security_config 域名例外"的理由——
         *  真机曾因删例外直接登不上，例外必须留着兜底。 */
        private String upgradeToHttps(String loc) {
            try {
                if (loc != null && loc.startsWith("http://jwxt.cicp.edu.cn")) {
                    return "https://" + loc.substring("http://".length());
                }
            } catch (Throwable ignored) {
            }
            return loc;
        }

        /** 同名 Cookie 覆盖，其余保留。 */
        private void addCookie(String name, String value) {
            synchronized (cookieLock) {
            String[] parts = cookieStore.toString().split("; ");
            StringBuilder sb = new StringBuilder();
            for (String p : parts) {
                if (!p.isEmpty()) {
                    int eq = p.indexOf('=');
                    if (eq > 0 && !p.substring(0, eq).equals(name)) {
                        if (sb.length() > 0) sb.append("; ");
                        sb.append(p);
                    }
                }
            }
            if (sb.length() > 0) sb.append("; ");
            sb.append(name).append("=").append(value);
            cookieStore = new StringBuilder(sb.toString());
            }
            saveCookies();
        }

        @JavascriptInterface
        public boolean showNotification(String title, String text, boolean ongoing) {
            try {
                if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                        != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 2001);
                    return false;
                }
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm == null) return false;
                /* 渠道的 sound 一旦创建就改不了（Android 8+ 的硬限制），所以想「能选有声/无声」
                   必须准备两个固定渠道按用户偏好挑一个，不能在同一个渠道上改设置。
                   出不出声完全听设置页的「通知音效」开关，包括冷启动把今日课表挂到通知栏那一次。 */
                /* 冷启动首帧要让它响：进程重启后通知栏里已有同 id 的旧通知，系统会当成「更新」，
                   带 setOnlyAlertOnce 就不出声了。所以首帧不带，之后再带。 */
                boolean firstAlert = !notifiedOnce;
                notifiedOnce = true;
                boolean wantSound = notifySoundOn;
                if (Build.VERSION.SDK_INT >= 26) ensureNotifyChannels(nm);
                Intent i = new Intent(MainActivity.this, MainActivity.class);
                i.putExtra("goto", "schedule");
                PendingIntent pi = PendingIntent.getActivity(MainActivity.this,
                        0x4000000, i, 0x4000000);
                Notification.Builder b;
                if (Build.VERSION.SDK_INT >= 26) {
                    b = new Notification.Builder(MainActivity.this, wantSound ? CH_SOUND : CH_SILENT);
                } else {
                    b = new Notification.Builder(MainActivity.this);
                    b.setSound(wantSound ? Settings.System.DEFAULT_NOTIFICATION_URI : null);
                    b.setDefaults(0);
                }
                /* 通知栏里通常已经挂着同 id 的常驻条。直接 notify 属于“更新已有通知”，
                   多数 ROM（包括华为）不会重新提醒，开了开关也听不到。
                   要出声就先撤掉再发，让系统当成一条新通知。 */
                if (wantSound && !firstAlert) nm.cancel(1);
                b.setSmallIcon(android.R.drawable.ic_menu_agenda)
                        .setContentTitle(title)
                        .setContentText(text)
                        .setContentIntent(pi)
                        .setOngoing(ongoing)
                        .setOnlyAlertOnce(!firstAlert)  /* 首帧允许出声，之后内容更新不重复提醒 */
                        .setStyle(new Notification.BigTextStyle().bigText(text));
                nm.notify(1, b.build());
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public void setNotifySound(boolean on) {
            notifySoundOn = on;
            try {
                getSharedPreferences("jwxt", MODE_PRIVATE).edit()
                        .putBoolean(PREF_NOTIFY_SOUND, on).apply();
            } catch (Throwable ignored) {
            }
        }

        private void ensureNotifyChannels(NotificationManager nm) {
            NotificationChannel silent = new NotificationChannel(CH_SILENT,
                    "CICP教务提醒（静音）", NotificationManager.IMPORTANCE_LOW);
            silent.setSound(null, null);
            silent.enableVibration(false);
            silent.setShowBadge(false);
            nm.createNotificationChannel(silent);
            NotificationChannel sound = new NotificationChannel(CH_SOUND,
                    "CICP教务提醒（提示音）", NotificationManager.IMPORTANCE_DEFAULT);
            sound.enableVibration(false);
            sound.setShowBadge(false);
            nm.createNotificationChannel(sound);
        }

        @JavascriptInterface
        public void setStatusTheme(boolean dark) {
            runOnUiThread(new StatusRunnable(MainActivity.this, dark));
        }

        @JavascriptInterface
        public int getStatusBarHeight() {
            int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
            return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
        }

        @JavascriptInterface
        public void openBrowser(String url) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public boolean openStudyLink(String url) {
            try {
                Uri uri = Uri.parse(url);
                String scheme = uri.getScheme();
                if (scheme == null || uri.getHost() == null ||
                        !scheme.matches("[A-Za-z][A-Za-z0-9+.-]*") ||
                        scheme.matches("(?i)file|content|intent|javascript|data|blob|about|chrome|android-app")) {
                    return false;
                }
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(intent);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        /* ===== V362：应用内更新桥（实现在 AppUpdater；事件回调 window.__updateEvent） ===== */
        @JavascriptInterface
        public String updateInfo() {
            return appUpdater == null ? "{}" : appUpdater.info();
        }

        @JavascriptInterface
        public void updateFetch() {
            if (appUpdater != null) appUpdater.check();
        }

        @JavascriptInterface
        public void updateDownload(String apkName, String sha256) {
            if (appUpdater != null) appUpdater.download(apkName, sha256 == null ? "" : sha256);
        }

        @JavascriptInterface
        public void updateInstall(String apkName) {
            if (appUpdater != null) appUpdater.install(apkName);
        }

        @JavascriptInterface
        public String updateFileState(String apkName) {
            return appUpdater == null ? "{\"exists\":false}" : appUpdater.fileState(apkName);
        }

        @JavascriptInterface
        public void updateClearDownloads() {
            if (appUpdater != null) appUpdater.clearDownloads();
        }

        /* ===== V363：内测邀请码（实现在 InviteVerifier；事件回调 window.__inviteEvent） ===== */
        @JavascriptInterface
        public void inviteFetchList() {
            if (inviteVerifier != null) inviteVerifier.fetchList();
        }

        @JavascriptInterface
        public void clearSession() {
            synchronized (cookieLock) {
                cookieStore = new StringBuilder();
            }
            getSharedPreferences("jwxt", MODE_PRIVATE).edit().remove("cookies").apply();
        }

        @JavascriptInterface
        public void showNativeLogin() {
            NativeLogin.show(MainActivity.this);
        }

        /* 磁贴长按抬起时的震动反馈。WebView 的 navigator.vibrate 在真机上常常静默失败，
           这里直接调系统 Vibrator，调用方（01-foundation.js buzz）优先走这个桥。

           V306 真机反馈“反复试都震不起来”，桥本身是通的（dex 里有 vibrate(I)V），
           三个可能的削弱点都在这里补上：
             1. 时长：18ms 在线性马达上低于感知阈值 → JS 侧已加到 40/22ms；
             2. 幅度：DEFAULT_AMPLITUDE 偏弱 → 固定用 255（满幅）；
             3. 归类：Android 13+ 需要 VibrationAttributes，标成 USAGE_TOUCH（触感反馈），
                部分 ROM 对“触感”类振动不像通知振动那样被严格静音。
           注意：手机开勿扰/静音时系统仍可能整体吞掉振动，App 侧无法绕过。 */
        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                Vibrator v = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                    if (vm != null) v = vm.getDefaultVibrator();
                }
                if (v == null) v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                if (ms < 1) ms = 1;
                if (ms > 200) ms = 200;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    VibrationEffect effect = VibrationEffect.createOneShot(ms, 255);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH));
                    } else {
                        v.vibrate(effect);
                    }
                } else {
                    v.vibrate(ms);
                }
            } catch (Exception e) { }
        }

        /* 界面音效开关（设置页「外观 → 界面音效」）。
           App 里没有任何音频播放，能听到的声音都是 WebView 把点按转成系统「触摸提示音」。
           View 的 soundEffectsEnabled 默认 true，这里对整个 View 树统一关掉，
           WebView 内部那些子 View 也不会再请求系统音效。
           注意：桌面/系统自己的「应用启动音效」不经过 App，这个开关管不到。 */
        @JavascriptInterface
        public void setSoundEffectsEnabled(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (webView != null) applySoundEffects(webView, on);
                }
            });
        }

        /* ===== V349：日志扩围与启动自愈桥 =====
           diagLog：Web 层关键步骤（启动/导航/返回/存储）同步写入原生日志 native_log；
           getNativeLogs / clearNativeLogs：导出日志时附带原生日志、清空时一并清；
           setSessionFlag / getBootFlags：记录“上次是否登录过”，用于强停后
           localStorage 偶发为空时判定这是异常清空，而不是真的退出登录。 */
        @JavascriptInterface
        public void diagLog(String kind, String msg) {
            MainActivity.this.diagLog("js:" + kind, msg);
        }

        @JavascriptInterface
        public String getNativeLogs() {
            try {
                return getSharedPreferences("jwxt", MODE_PRIVATE).getString("native_log", "");
            } catch (Throwable t) {
                return "";
            }
        }

        @JavascriptInterface
        public void clearNativeLogs() {
            try {
                getSharedPreferences("jwxt", MODE_PRIVATE).edit().remove("native_log").apply();
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public void setSessionFlag(boolean on) {
            try {
                getSharedPreferences("jwxt", MODE_PRIVATE).edit().putBoolean("was_logged_in", on).apply();
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public String getBootFlags() {
            try {
                boolean was = getSharedPreferences("jwxt", MODE_PRIVATE).getBoolean("was_logged_in", false);
                return "{\"wasLoggedIn\":" + was + "}";
            } catch (Throwable t) {
                return "{}";
            }
        }
    }

    private static void applySoundEffects(View v, boolean on) {
        v.setSoundEffectsEnabled(on);
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) applySoundEffects(g.getChildAt(i), on);
        }
    }
}
