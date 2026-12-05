package com.cicp.jwxt;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.os.Build;
import android.text.InputType;
import android.view.View;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.LinearLayout;

import java.lang.reflect.Field;

/**
 * 原生登录弹窗：学号/密码在系统对话框输入，确认后回调前端
 * window.__nativeLogin(u,p)。密码不进 WebView 表单、不落明文存储。
 */
public class NativeLogin {

    /** 先反射找 Activity 里的 WebView 字段，找不到再按常见资源 id 兜底。 */
    private static WebView findWebView(Activity a) {
        try {
            for (Class<?> c = a.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
                for (Field f : c.getDeclaredFields()) {
                    if (WebView.class.isAssignableFrom(f.getType())) {
                        f.setAccessible(true);
                        Object v = f.get(a);
                        if (v instanceof WebView) return (WebView) v;
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        String[] names = {"webview", "webView", "wv"};
        for (int i = 0; i < names.length; i++) {
            try {
                int id = a.getResources().getIdentifier(names[i], "id", a.getPackageName());
                if (id != 0) {
                    View v = a.findViewById(id);
                    if (v instanceof WebView) return (WebView) v;
                }
            } catch (Throwable ignored) {
            }
        }
        return null;
    }

    /** 转义成 JS 单引号字符串字面量（防注入）。 */
    private static String js(String s) {
        if (s == null) return "''";
        StringBuilder sb = new StringBuilder("'");
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '\\' || ch == '\'') sb.append('\\').append(ch);
            else if (ch == '\n') sb.append("\\n");
            else if (ch == '\r') sb.append("\\r");
            else if (ch == '<') sb.append("\\u003c");
            else sb.append(ch);
        }
        return sb.append('\'').toString();
    }

    public static void show(Activity a) {
        final WebView wv = findWebView(a);
        LinearLayout box = new LinearLayout(a);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (a.getResources().getDisplayMetrics().density * 24);
        box.setPadding(pad, pad / 2, pad, 0);

        final EditText user = new EditText(a);
        user.setHint("学号");
        user.setSingleLine(true);
        user.setInputType(InputType.TYPE_CLASS_TEXT);
        if (Build.VERSION.SDK_INT >= 26) {
            user.setAutofillHints("username");
            user.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        box.addView(user, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        final EditText pass = new EditText(a);
        pass.setHint("密码");
        pass.setSingleLine(true);
        pass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (Build.VERSION.SDK_INT >= 26) {
            pass.setAutofillHints("password");
            pass.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        box.addView(pass, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        new AlertDialog.Builder(a)
                .setTitle("登录教务系统")
                .setView(box)
                .setPositiveButton("登录", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int w) {
                        final String u = user.getText().toString().trim();
                        final String p = pass.getText().toString();
                        if (wv != null) {
                            wv.post(new Runnable() {
                                @Override
                                public void run() {
                                    wv.evaluateJavascript(
                                            "window.__nativeLogin&&window.__nativeLogin("
                                                    + js(u) + "," + js(p) + ");", null);
                                }
                            });
                        }
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }
}