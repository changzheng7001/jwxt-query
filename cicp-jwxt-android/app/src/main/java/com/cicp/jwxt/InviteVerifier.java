package com.cicp.jwxt;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * V363 内测邀请码：只做「把云端名单文本取回来」这一件事。
 *
 * 为什么校验放在 JS：清单里只有 sha256 哈希，比对就是一次哈希计算，
 * 放前端可以直接用 node 跑测试覆盖；原生只负责网络，不碰任何码的逻辑。
 *
 * 两个端点都试一遍：
 *   1) 最新 Release 的附件（与 update.json 同一个前缀，国内可达性最好）
 *   2) jsDelivr 镜像（Release 漏传附件时兜底）
 * 任一成功即返回文本；都失败才回报错误。
 */
public class InviteVerifier {

    /** 主端点：随 Release 上传的 invites.json（scripts/publish-release.sh 自动带上） */
    static final String LIST_URL_RELEASE =
            "https://github.com/changzheng7001/jwxt-query/releases/latest/download/invites.json";
    /** 备用端点：仓库 master 分支的同一份文件，走 jsDelivr CDN */
    static final String LIST_URL_MIRROR =
            "https://cdn.jsdelivr.net/gh/changzheng7001/jwxt-query@master/invites.json";

    public interface Emitter {
        void emit(JSONObject ev);
    }

    private final Emitter emitter;
    private final ExecutorService pool = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "jwxt-invite");
        t.setDaemon(true);
        return t;
    });

    public InviteVerifier(Emitter emitter) {
        this.emitter = emitter;
    }

    public void shutdown() {
        try {
            pool.shutdownNow();
        } catch (Throwable ignored) {
        }
    }

    public void fetchList() {
        pool.execute(() -> {
            JSONObject ev = new JSONObject();
            String lastError = null;
            String[][] sources = {
                    {"release", LIST_URL_RELEASE},
                    {"mirror", LIST_URL_MIRROR}
            };
            for (String[] src : sources) {
                try {
                    // 复用 AppUpdater 的「跟随重定向抓文本」，同一个 UA、同一套超时
                    String text = AppUpdater.fetchText(src[1]);
                    new JSONObject(text);
                    ev.put("type", "list");
                    ev.put("ok", true);
                    ev.put("source", src[0]);
                    ev.put("text", text);
                    emitter.emit(ev);
                    return;
                } catch (Throwable t) {
                    lastError = AppUpdater.friendlyError(t);
                }
            }
            try {
                ev.put("type", "list");
                ev.put("ok", false);
                ev.put("error", lastError == null ? "名单获取失败" : lastError);
            } catch (Throwable ignored) {
            }
            emitter.emit(ev);
        });
    }
}
