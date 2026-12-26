package com.amhub.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * 资产管理中枢 · 单页 WebView 壳。
 *
 * 页面是构建时注入空态数据得到的单文件 HTML，打包时复制为 assets/index.html。
 * 关键配置：
 *  - setDomStorageEnabled(true)：页面的全部数据都在 localStorage，缺这一行数据不落地；
 *  - setAllowFileAccess(true)：targetSdk 30+ 默认关闭，关掉会打不开 file:///android_asset/；
 *  - onShowFileChooser：让页面里的 <input type=file> 能弹出系统选择器（导入备份 JSON）。
 */
public class MainActivity extends Activity {

    private static final int REQ_PICK_FILE = 1001;

    private WebView web;
    private ValueCallback<Uri[]> pendingCallback;
    private float density = 1f;
    private int insetTop, insetBottom;   // 系统栏安全区（px）
    private int lastOrientation = Configuration.ORIENTATION_UNDEFINED;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);

        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(Color.parseColor("#F4F6FA"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            applyEdgeToEdge();   // 须在 web 创建之后：insets 监听挂在 web 上
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage —— 页面的数据全靠它
        s.setAllowFileAccess(true);            // targetSdk 30+ 默认 false，必须显式打开
        s.setAllowContentAccess(true);
        s.setDatabaseEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);                    // 不跟随系统字体缩放，避免布局被撑破
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        // 页面原生桥：坚果云备份（nsRequest）+ 备份导出（exportBackup）+ 状态栏着色（setSystemBars）
        // 接口名必须是 AmhubAndroid，页面里按 window.AmhubAndroid.* 探测
        web.addJavascriptInterface(new AmhubBridge(this, web), "AmhubAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                String scheme = u == null ? "" : u.getScheme();
                if (scheme == null) return false;
                if (scheme.startsWith("http") || scheme.equals("file")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                injectSafeArea();
                pushSystemDark();   // 页面就绪后把当前系统明暗推给页面（「跟随系统」据此定色）
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb,
                                             FileChooserParams params) {
                if (pendingCallback != null) {
                    pendingCallback.onReceiveValue(null);
                }
                pendingCallback = cb;

                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                // 备份文件：JSON
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                        "application/json",
                        "text/plain",
                        "application/octet-stream"
                });
                try {
                    startActivityForResult(Intent.createChooser(i, "选择备份文件"), REQ_PICK_FILE);
                    return true;
                } catch (Exception e) {
                    pendingCallback = null;
                    return false;
                }
            }
        });

        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_PICK_FILE) {
            if (pendingCallback == null) return;
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                Uri u = data.getData();
                if (u != null) out = new Uri[]{u};
            }
            pendingCallback.onReceiveValue(out);
            pendingCallback = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent e) {
        if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, e);
    }

    /** 供 AmhubBridge 调用：屏幕方向三选一（landscape 横屏 / portrait 竖屏 / 其它 跟随系统）。
     *  用 SENSOR 变体允许 180° 翻转，比固定方向更符合平板使用习惯。 */
    void applyOrientation(String mode) {
        if ("landscape".equals(mode)) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        } else if ("portrait".equals(mode)) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    /** 供 AmhubBridge 调用：状态栏/导航条保持透明（edge-to-edge），只按页面色值亮度
     *  调整状态栏图标深浅，并让手势条（小白条）深浅随页面明暗主题。 */
    void applySystemBars(String colorHex, boolean darkHint) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return;
        int c;
        try {
            c = Color.parseColor(colorHex);
        } catch (Exception e) {
            return;
        }
        Window w = getWindow();
        w.addFlags(android.view.WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.clearFlags(android.view.WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);

        // 深色底配浅色图标（清 LIGHT_STATUS_BAR），浅色底反之
        double lum = (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) / 255.0;
        View dv = w.getDecorView();
        int flags = dv.getSystemUiVisibility();
        if (lum > 0.6) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        } else {
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        }
        dv.setSystemUiVisibility(flags);

        // 小白条深浅随页面明暗：浅色页面 → 深色 pill
        if (web != null) {
            web.evaluateJavascript("(document.documentElement.getAttribute('data-theme')==='dark')?1:0",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String v) {
                        boolean night = "1".equals(v);
                        Window ww = getWindow();
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            ww.getInsetsController().setSystemBarsAppearance(
                                    night ? 0 : android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                                    android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            View d2 = ww.getDecorView();
                            int f2 = d2.getSystemUiVisibility();
                            if (night) f2 &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                            else f2 |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                            d2.setSystemUiVisibility(f2);
                        }
                    }
                });
        }
    }

    /** 系统明暗变化：configChanges 里声明了 uiMode，Activity 不会重建，
     *  WebView 的 prefers-color-scheme 在部分机型上也不会跟着更新，
     *  所以由壳把结果主动推给页面（页面在「跟随系统」模式下立即换肤）。 */
    private void pushSystemDark() {
        if (web == null) return;
        boolean night = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        try {
            web.evaluateJavascript("window.__amhubNativeDark&&window.__amhubNativeDark(" + night + ")", null);
        } catch (Exception ignored) { }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        pushSystemDark();
        // 旋转后部分 WebView 不重算 device-width，页面会按旧宽度渲染而整体「变小」：
        // 重新写入 viewport 并派发 resize，强制按新尺寸重排（与 pnl-hub 同法）。
        if (newConfig.orientation != lastOrientation && web != null) {
            lastOrientation = newConfig.orientation;
            web.postDelayed(new Runnable() {
                @Override public void run() {
                    try {
                        web.evaluateJavascript(
                            "(function(){var m=document.querySelector('meta[name=viewport]');"
                          + "if(m){var c=m.getAttribute('content');m.setAttribute('content','');"
                          + "m.setAttribute('content',c);}"
                          + "window.dispatchEvent(new Event('resize'));})()", null);
                    } catch (Exception ignored) { }
                }
            }, 150);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        pushSystemDark();   // 从系统设置里改完明暗返回时补推一次
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.setWebChromeClient(null);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** 小白条（手势导航条）适配：系统栏透明、内容延伸到条后；inset 注入页面 --sat/--sab。 */
    private void applyEdgeToEdge() {
        density = getResources().getDisplayMetrics().density;
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            w.setDecorFitsSystemWindows(false);
        } else {
            w.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    insetTop = insets.getInsets(WindowInsets.Type.statusBars()).top;
                    insetBottom = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                } else {
                    insetTop = insets.getSystemWindowInsetTop();
                    insetBottom = insets.getSystemWindowInsetBottom();
                }
                injectSafeArea();
                return insets;
            }
        });
    }

    /** 把安全区 inset 写进页面 CSS 变量（页面以 var(--sat)/var(--sab) 留白）。
     *  insets 尚未就绪（0）时不写，避免覆盖首帧脚本的兜底值；差值变化后派发 resize 让弹层重排。 */
    void injectSafeArea() {
        if (web == null) return;
        int top = Math.round(insetTop / density);
        int bot = Math.round(insetBottom / density);
        StringBuilder js = new StringBuilder();
        if (top > 0) js.append("document.documentElement.style.setProperty('--sat','").append(top).append("px');");
        if (bot > 0) js.append("document.documentElement.style.setProperty('--sab','").append(bot).append("px');");
        js.append("window.dispatchEvent(new Event('resize'));");
        web.evaluateJavascript(js.toString(), null);
    }

    /** 供桥接层在页面首帧同步读取安全区（CSS 像素）。 */
    String getSafeAreaCss() {
        return Math.round(insetTop / density) + "," + Math.round(insetBottom / density);
    }
}
