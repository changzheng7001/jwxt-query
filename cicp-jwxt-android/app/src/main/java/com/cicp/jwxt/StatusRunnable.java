package com.cicp.jwxt;

import android.app.Activity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

/** 沉浸式状态栏：透明底 + 内容上延，图标随明暗主题切换（在 UI 线程执行）。 */
class StatusRunnable implements Runnable {
    private final Activity act;
    private final boolean dark;

    StatusRunnable(Activity act, boolean dark) {
        this.act = act;
        this.dark = dark;
    }

    @Override
    public void run() {
        Window w = act.getWindow();
        w.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(0);
        View dec = w.getDecorView();
        int vis = dec.getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
        if (dark) {
            vis &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        } else {
            vis |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        }
        dec.setSystemUiVisibility(vis);
    }
}