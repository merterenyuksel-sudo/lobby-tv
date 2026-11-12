package com.lobbytv.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Lobby TV kiosk: tam ekran WebView, TV ekranı web adresini açar.
 * - İlk açılışta (veya GERİ tuşuna 5 kez / MENU tuşuna basınca) ayar penceresi: sunucu adresi.
 * - İnternet giderse "bağlantı bekleniyor" gösterir, kendisi tekrar dener.
 * - Bekçi: sayfa donarsa veya WebView çökerse kendini yeniden yükler.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "tv";
    private static final String KEY_URL = "url";
    private static final long WATCHDOG_EVERY_MS = 60_000;
    private static final long FROZEN_AFTER_MS = 3 * 60_000;
    private static final long RETRY_MS = 20_000;
    private static final long AUTO_TAP_MS = 8_000;

    private final Handler h = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;
    private TextView overlay;
    private SharedPreferences prefs;

    private long lastAlive = 0;
    private boolean offline = false;
    private int backCount = 0;
    private long backFirst = 0;
    private AlertDialog dialog;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        overlay = new TextView(this);
        overlay.setTextColor(0xFFE3D4BD);
        overlay.setTextSize(22);
        overlay.setGravity(Gravity.CENTER);
        overlay.setBackgroundColor(Color.BLACK);
        overlay.setVisibility(View.GONE);
        setContentView(root);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        createWebView();

        if (url().isEmpty()) showSetup();
        else load();
        h.postDelayed(watchdog, WATCHDOG_EVERY_MS);
    }

    private String url() {
        return prefs.getString(KEY_URL, "").trim();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void createWebView() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        root.removeView(overlay);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        web.setFocusable(false);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setTextZoom(100);                 // TV'nin yazı boyutu ayarı tasarımı bozmasın
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " LobbyTV/1.0");

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                // video başlamadan önce gri "oynat" ikonu görünmesin
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                // kiosk: sayfa başka siteye gidemez
                Uri home = Uri.parse(url());
                return home.getHost() == null || !home.getHost().equals(r.getUrl().getHost());
            }

            @Override
            public void onPageFinished(WebView v, String u) {
                if (!offline) hideOverlay();
                lastAlive = SystemClock.elapsedRealtime();
                // kimse tuşa basmasa da müzik başlasın
                h.removeCallbacks(autoTap);
                if (!offline) h.postDelayed(autoTap, AUTO_TAP_MS);
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) goOffline();
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // WebView çöktü: yenisini kur, baştan yükle
                root.removeAllViews();
                v.destroy();
                web = null;
                createWebView();
                load();
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(overlay, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void load() {
        String u = url();
        if (u.isEmpty()) return;
        offline = false;
        lastAlive = SystemClock.elapsedRealtime();
        web.loadUrl(u);
    }

    private void goOffline() {
        offline = true;
        showOverlay("Lobby TV\n\nBağlantı bekleniyor…");
        h.removeCallbacks(retry);
        h.postDelayed(retry, RETRY_MS);
    }

    private final Runnable retry = this::load;
    private final Runnable autoTap = this::tap;

    /**
     * Sayfaya gerçek dokunma gönderir: evaluateJavascript kullanıcı etkinliği sağlamaz,
     * YouTube iframe'i ise sesli oynatmak için bunu ister. Sağ üst köşe boştur (#nav altta).
     */
    private void tap() {
        if (web == null) return;
        long t = SystemClock.uptimeMillis();
        float x = web.getWidth() - 4f, y = 4f;
        MotionEvent d = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0);
        d.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        web.dispatchTouchEvent(d);
        d.recycle();
        MotionEvent u = MotionEvent.obtain(t, t + 40, MotionEvent.ACTION_UP, x, y, 0);
        u.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        web.dispatchTouchEvent(u);
        u.recycle();
    }

    private void music(String call) {
        if (web != null) web.evaluateJavascript("typeof MUSIC!=='undefined'&&MUSIC." + call + "()", null);
    }

    /** Her dakika: sayfa cevap veriyor mu ve slayt dönüyor mu? */
    private final Runnable watchdog = new Runnable() {
        @Override
        public void run() {
            h.postDelayed(this, WATCHDOG_EVERY_MS);
            if (web == null || url().isEmpty() || offline) return;
            web.evaluateJavascript("(function(){return document.querySelectorAll('.slide.on').length})()", v -> {
                if (v != null && !"0".equals(v) && !"null".equals(v)) lastAlive = SystemClock.elapsedRealtime();
            });
            if (SystemClock.elapsedRealtime() - lastAlive > FROZEN_AFTER_MS) {
                createWebView();
                load();
            }
        }
    };

    private void showOverlay(String text) {
        overlay.setText(text);
        overlay.setVisibility(View.VISIBLE);
    }

    private void hideOverlay() {
        overlay.setVisibility(View.GONE);
    }

    // ---- ayar penceresi ----
    private void showSetup() {
        if (dialog != null && dialog.isShowing()) return;
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        TextView hint = new TextView(this);
        hint.setText("TV ekranı adresi (ör. http://192.168.1.20:8080/ veya https://tv.klinigim.com/)");
        EditText in = new EditText(this);
        in.setSingleLine(true);
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        in.setText(url().isEmpty() ? "http://" : url());
        in.setSelection(in.getText().length());
        box.addView(hint);
        box.addView(in);

        AlertDialog.Builder bld = new AlertDialog.Builder(this)
                .setTitle("Lobby TV · Ayarlar")
                .setView(box)
                .setCancelable(!url().isEmpty())
                .setPositiveButton("Kaydet", (d, w) -> {
                    String u = in.getText().toString().trim();
                    if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://" + u;
                    if (!u.endsWith("/") && !u.contains("?")) u = u + "/";
                    prefs.edit().putString(KEY_URL, u).apply();
                    createWebView();
                    load();
                })
                .setNeutralButton("Android ayarları", (d, w) -> {
                    try { startActivity(new Intent(Settings.ACTION_SETTINGS)); } catch (Exception ignored) { }
                });
        if (Build.VERSION.SDK_INT >= 23) {
            bld.setNegativeButton("Açılış izni", (d, w) -> {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
                }
            });
        }
        dialog = bld.create();
        dialog.show();
        in.requestFocus();
    }

    private static boolean isMusicKey(int k) {
        return k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER
                || k == KeyEvent.KEYCODE_MEDIA_PLAY || k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || k == KeyEvent.KEYCODE_MEDIA_NEXT;
    }

    // ---- tuşlar: GERİ çıkmaz; 5 kez GERİ veya MENU = ayarlar; OK/oynat = müziği başlat ----
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (e.getAction() != KeyEvent.ACTION_UP) {
            // medya tuşları başka uygulamanın sesini açmasın
            return k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN || isMusicKey(k) || super.dispatchKeyEvent(e);
        }
        if (k == KeyEvent.KEYCODE_MENU || k == KeyEvent.KEYCODE_SETTINGS) {
            showSetup();
            return true;
        }
        if (k == KeyEvent.KEYCODE_BACK) {
            long now = SystemClock.elapsedRealtime();
            if (now - backFirst > 3000) { backFirst = now; backCount = 0; }
            if (++backCount >= 5) { backCount = 0; showSetup(); }
            return true;
        }
        // yukarı / aşağı: ekran dili (Türkçe / İngilizce)
        if (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN) { web.evaluateJavascript("typeof flipLang==='function'&&flipLang()", null); return true; }
        if (k == KeyEvent.KEYCODE_DPAD_RIGHT) { web.evaluateJavascript("typeof go==='function'&&go(i+1)", null); return true; }
        if (k == KeyEvent.KEYCODE_DPAD_LEFT) { web.evaluateJavascript("typeof go==='function'&&go(i-1)", null); return true; }
        if (isMusicKey(k)) {
            tap();
            if (k == KeyEvent.KEYCODE_MEDIA_NEXT) music("next");
            else if (k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) music("toggle");
            else music("kick");
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        // TV ekranında sayfayı durdurma: arka plana düşse bile çalışmaya devam etsin
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
