package com.cicp.jwxt;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.SSLException;

/**
 * V362 应用内更新：检查 GitHub Release 上的 update.json → 下载 APK（校验 sha256 与签名）→
 * 拉起系统安装器。
 *
 * 网络/IO 都在自带的单线程池里跑；结果通过 Emitter 交给 MainActivity 回传 Web 层
 * （window.__updateEvent(json)）。仓库 changzheng7001/jwxt-query 必须保持公开，
 * 否则 releases/latest/download/update.json 需要鉴权，App 匿名取不到。
 */
public class AppUpdater {
    /** 固定指向「最新 Release」的清单文件；scripts/publish-release.sh 发版时随包上传 */
    static final String MANIFEST_URL =
            "https://github.com/changzheng7001/jwxt-query/releases/latest/download/update.json";
    /** 安装包同样用 latest/download/<apkName> 取，无需 GitHub API（无 60 次/小时限流） */
    static final String APK_BASE_URL =
            "https://github.com/changzheng7001/jwxt-query/releases/latest/download/";
    private static final String UA = "CICP-JWXT-App";
    private static final int CONNECT_TIMEOUT = 15000;
    private static final int READ_TIMEOUT = 30000;

    public interface Emitter {
        void emit(JSONObject ev);
    }

    private final Context ctx;
    private final Emitter emitter;
    private final ExecutorService pool = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "jwxt-update");
        t.setDaemon(true);
        return t;
    });
    private final AtomicBoolean checking = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    /** 等用户去系统设置打开「安装未知应用」的包名；回到 App 时用它续上安装 */
    private volatile String pendingInstall = null;

    public AppUpdater(Context ctx, Emitter emitter) {
        this.ctx = ctx;
        this.emitter = emitter;
    }

    public void shutdown() {
        try {
            pool.shutdownNow();
        } catch (Throwable ignored) {
        }
    }

    /* ===================== 同步信息 ===================== */

    /** 当前版本号，给前端显示与比较用 */
    public String info() {
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            JSONObject o = new JSONObject();
            o.put("versionName", pi.versionName == null ? "" : pi.versionName);
            o.put("versionCode", pi.versionCode);
            return o.toString();
        } catch (Throwable t) {
            return "{}";
        }
    }

    /** 指定安装包是否已经下载在本机（用于重进 App 时恢复「已下载 / 立即安装」） */
    public String fileState(String apkName) {
        try {
            if (!safeName(apkName)) return "{\"exists\":false}";
            File f = new File(updatesDir(), apkName);
            boolean ok = f.exists() && f.isFile() && f.length() > 0;
            return "{\"exists\":" + ok + ",\"size\":" + (ok ? f.length() : 0) + "}";
        } catch (Throwable t) {
            return "{\"exists\":false}";
        }
    }

    /* ===================== 检查更新 ===================== */

    public void check() {
        if (!checking.compareAndSet(false, true)) return;
        pool.execute(() -> {
            JSONObject ev = base("manifest");
            try {
                String text = fetchText(MANIFEST_URL);
                // 原生侧先确认是合法 JSON 对象，JS 拿到的就是可解析文本
                new JSONObject(text);
                ev.put("ok", true);
                ev.put("text", text);
            } catch (Throwable t) {
                try {
                    ev.put("ok", false);
                    ev.put("error", friendlyError(t));
                } catch (Throwable ignored) {
                }
            } finally {
                checking.set(false);
            }
            emit(ev);
        });
    }

    /* ===================== 下载安装包 ===================== */

    /**
     * 下载并在原生侧校验：
     *   1) 字节数 = Content-Length（服务器给了的话）
     *   2) sha256 与 update.json 一致
     *   3) 包名 = com.cicp.jwxt 且签名证书与当前已安装版本一致
     * 任一失败都会删掉残包并回报 error，不让坏包进安装器。
     */
    public void download(final String apkName, final String sha256) {
        if (!safeName(apkName)) {
            emitDownloadError("安装包文件名不合法");
            return;
        }
        if (!downloading.compareAndSet(false, true)) return;
        pool.execute(() -> {
            File tmp = null;
            File out = null;
            HttpURLConnection conn = null;
            try {
                File dir = updatesDir();
                // 清掉上一次下载的旧包（包括上个版本），避免占空间
                File[] old = dir.listFiles();
                if (old != null) {
                    for (File f : old) deleteRec(f);
                }
                tmp = new File(dir, apkName + ".part");
                out = new File(dir, apkName);
                conn = openFollowing(APK_BASE_URL + apkName, 8);
                long total = conn.getContentLengthLong();
                InputStream is = conn.getInputStream();
                FileOutputStream fos = new FileOutputStream(tmp);
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] buf = new byte[16384];
                long done = 0;
                long lastEmit = 0;
                int n;
                emitProgress(0, total);
                while ((n = is.read(buf)) > 0) {
                    fos.write(buf, 0, n);
                    md.update(buf, 0, n);
                    done += n;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit >= 120) {
                        lastEmit = now;
                        emitProgress(done, total);
                    }
                }
                fos.flush();
                fos.close();
                is.close();
                if (total > 0 && done != total) {
                    throw new IOException("下载不完整（" + done + "/" + total + "）");
                }
                if (sha256 != null && sha256.length() == 64) {
                    String got = hex(md.digest());
                    if (!sha256.equalsIgnoreCase(got)) {
                        throw new IOException("安装包校验失败（sha256 不一致）");
                    }
                }
                if (out.exists()) out.delete();
                if (!tmp.renameTo(out)) throw new IOException("保存安装包失败");
                tmp = null;
                String sigErr = verifyApk(out);
                if (sigErr != null) {
                    out.delete();
                    throw new IOException(sigErr);
                }
                JSONObject ev = base("download");
                ev.put("status", "done");
                ev.put("file", apkName);
                ev.put("size", done);
                emit(ev);
            } catch (Throwable t) {
                if (tmp != null) tmp.delete();
                emitDownloadError(friendlyError(t));
            } finally {
                if (conn != null) {
                    try { conn.disconnect(); } catch (Throwable ignored) { }
                }
                downloading.set(false);
            }
        });
    }

    private void emitProgress(long done, long total) {
        try {
            JSONObject ev = base("download");
            ev.put("status", "progress");
            ev.put("done", done);
            ev.put("total", total);
            emit(ev);
        } catch (Throwable ignored) {
        }
    }

    private void emitDownloadError(String msg) {
        try {
            JSONObject ev = base("download");
            ev.put("status", "error");
            ev.put("error", msg);
            emit(ev);
        } catch (Throwable ignored) {
        }
    }

    /* ===================== 拉起安装 ===================== */

    public void install(final String apkName) {
        if (!safeName(apkName)) {
            emitInstall("error", "安装包文件名不合法");
            return;
        }
        final Activity act = (Activity) ctx;
        act.runOnUiThread(() -> {
            try {
                File f = new File(updatesDir(), apkName);
                if (!f.exists() || f.length() <= 0) {
                    emitInstall("missing", "还没有下载安装包");
                    return;
                }
                String sigErr = verifyApk(f);
                if (sigErr != null) {
                    f.delete();
                    emitInstall("error", sigErr);
                    return;
                }
                if (Build.VERSION.SDK_INT >= 26
                        && !ctx.getPackageManager().canRequestPackageInstalls()) {
                    // Android 8+ 要用户先允许「安装未知应用」；授权后回到 App 由 onResume 自动续上
                    pendingInstall = apkName;
                    Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + ctx.getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(i);
                    emitInstall("need_permission", "请允许本应用安装未知应用");
                    return;
                }
                startInstaller(f);
            } catch (Throwable t) {
                emitInstall("error", friendlyError(t));
            }
        });
    }

    /**
     * MainActivity.onResume 调用。
     * pendingInstall 非空 = 刚从「允许安装未知应用」设置页回来：
     *   已授权 → 直接拉安装器；没授权 → 再提示一次。
     * pendingInstall 为空 → 发 resume 事件（比如从系统安装器返回，前端把「安装中」复位）。
     */
    public void onResumeFromOwner() {
        final String name = pendingInstall;
        if (name == null) {
            emit(base("resume"));
            return;
        }
        final Activity act = (Activity) ctx;
        act.runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT < 26
                        || ctx.getPackageManager().canRequestPackageInstalls()) {
                    pendingInstall = null;
                    File f = new File(updatesDir(), name);
                    if (f.exists() && f.length() > 0) {
                        startInstaller(f);
                    } else {
                        emitInstall("missing", "还没有下载安装包");
                    }
                } else {
                    emitInstall("need_permission", "仍未允许安装未知应用");
                }
            } catch (Throwable t) {
                emitInstall("error", friendlyError(t));
            }
        });
    }

    private void startInstaller(File f) throws Exception {
        Uri uri = UpdateProvider.uriFor(f.getName());
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(i);
        emitInstall("installing", "");
    }

    private void emitInstall(String status, String error) {
        try {
            JSONObject ev = base("install");
            ev.put("status", status);
            ev.put("error", error == null ? "" : error);
            emit(ev);
        } catch (Throwable ignored) {
        }
    }

    /* ===================== 清理 ===================== */

    public void clearDownloads() {
        pool.execute(() -> {
            try {
                File[] old = updatesDir().listFiles();
                if (old != null) {
                    for (File f : old) deleteRec(f);
                }
            } catch (Throwable ignored) {
            }
        });
    }

    /* ===================== 内部工具 ===================== */

    private void emit(JSONObject ev) {
        try {
            emitter.emit(ev);
        } catch (Throwable ignored) {
        }
    }

    private static JSONObject base(String type) {
        JSONObject ev = new JSONObject();
        try { ev.put("type", type); } catch (Throwable ignored) { }
        return ev;
    }

    private File updatesDir() {
        File d = new File(ctx.getFilesDir(), "updates");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private static boolean safeName(String name) {
        if (name == null) return false;
        if (name.contains("..") || name.contains("/") || name.contains("\\")) return false;
        return name.matches("[A-Za-z0-9._-]+\\.apk");
    }

    private static void deleteRec(File f) {
        if (f == null) return;
        try {
            if (f.isDirectory()) {
                File[] cs = f.listFiles();
                if (cs != null) {
                    for (File c : cs) deleteRec(c);
                }
            }
            f.delete();
        } catch (Throwable ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private String verifyApk(File apk) {
        try {
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
            if (info == null) return "安装包无法解析";
            if (!ctx.getPackageName().equals(info.packageName)) return "安装包包名不一致";
            PackageInfo self = pm.getPackageInfo(ctx.getPackageName(), PackageManager.GET_SIGNATURES);
            String a = firstCertSha(self);
            String b = firstCertSha(info);
            if (a == null || b == null || !a.equals(b)) return "安装包签名校验失败";
            return null;
        } catch (Throwable t) {
            return "安装包校验失败：" + friendlyError(t);
        }
    }

    @SuppressWarnings("deprecation")
    private static String firstCertSha(PackageInfo pi) throws Exception {
        if (pi == null || pi.signatures == null || pi.signatures.length == 0) return null;
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        return hex(md.digest(pi.signatures[0].toByteArray()));
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) {
            sb.append(Character.forDigit((x >> 4) & 0xf, 16));
            sb.append(Character.forDigit(x & 0xf, 16));
        }
        return sb.toString();
    }

    /* V363：改 static 包内可见，InviteVerifier 复用同一套「跟随重定向 / 超时 / 错误文案」 */
    static HttpURLConnection openFollowing(String urlStr, int maxHops) throws Exception {
        String cur = urlStr;
        for (int i = 0; i <= maxHops; i++) {
            URL url = new URL(cur);
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(CONNECT_TIMEOUT);
            c.setReadTimeout(READ_TIMEOUT);
            c.setRequestProperty("User-Agent", UA);
            c.setRequestProperty("Accept", "application/json, application/octet-stream, */*");
            c.setRequestProperty("Accept-Encoding", "identity");
            int code = c.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc == null || loc.isEmpty()) throw new IOException("重定向缺少地址");
                if (loc.startsWith("//")) loc = "https:" + loc;
                else if (loc.startsWith("/")) {
                    loc = url.getProtocol() + "://" + url.getHost() + loc;
                }
                cur = loc;
                continue;
            }
            if (code >= 400) {
                c.disconnect();
                throw new IOException("HTTP " + code);
            }
            return c;
        }
        throw new IOException("重定向次数过多");
    }

    static String fetchText(String urlStr) throws Exception {
        HttpURLConnection c = openFollowing(urlStr, 6);
        try {
            InputStream is = c.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            int total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > 256 * 1024) throw new IOException("清单过大");
                bos.write(buf, 0, n);
            }
            is.close();
            return new String(bos.toByteArray(), "UTF-8");
        } finally {
            try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }

    static String friendlyError(Throwable t) {
        if (t == null) return "未知错误";
        String m = t.getMessage();
        if (t instanceof UnknownHostException) return "无法连接 GitHub（域名解析失败）";
        if (t instanceof SocketTimeoutException) return "连接 GitHub 超时";
        if (t instanceof ConnectException) return "连接 GitHub 失败";
        if (t instanceof SSLException) return "与 GitHub 的安全连接失败";
        if (m != null && m.startsWith("HTTP ")) return "GitHub 返回 " + m;
        if (m != null && !m.isEmpty()) return m;
        return t.getClass().getSimpleName();
    }
}