package com.lobbytv.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.InputType;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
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
 * - İlk açılışta (veya GERİ tuşuna 5 kez / MENU tuşuna basınca) kurulum ekranı: sunucu adresi.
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
    private Plates ui;
    private LinearLayout overlay;
    private TextView overlayUrl;
    private SharedPreferences prefs;

    private long lastAlive = 0;
    private boolean offline = false;
    private int backCount = 0;
    private long backFirst = 0;
    private Dialog dialog;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        ui = new Plates(this);
        overlay = buildOverlay();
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
        s.setUserAgentString(s.getUserAgentString() + " LobbyTV/2.0");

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
        overlayUrl.setText(url());
        overlay.setVisibility(View.VISIBLE);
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

    /** Sunucuya ulaşılamayınca görünen ekran: salondakiler için saat, kurulumu yapan için adres. */
    private LinearLayout buildOverlay() {
        int fill = ViewGroup.LayoutParams.MATCH_PARENT, wrap = ViewGroup.LayoutParams.WRAP_CONTENT;
        LinearLayout all = ui.plate(Plates.PAPER, true);
        LinearLayout top = ui.plate(Plates.CORAL, true);
        top.setPadding(ui.px(48), ui.px(40), ui.px(48), ui.px(36));
        top.addView(ui.text("Lobby TV", 20, true));
        top.addView(ui.spring());
        top.addView(ui.text("Bağlantı bekleniyor", 72, true));
        top.addView(ui.text("Bağlantı gelince ekran kendiliğinden açılır.", 20, false), ui.gap(wrap, 14, 0));
        all.addView(top, ui.size(fill, 0, 63));
        LinearLayout low = ui.plate(Plates.PAPER, false);
        LinearLayout time = ui.plate(Plates.YELLOW, true);
        time.setPadding(ui.px(48), 0, ui.px(20), ui.px(30));
        time.addView(ui.spring());
        time.addView(ui.clock(92));
        low.addView(time, ui.size(0, fill, 42));
        LinearLayout info = ui.plate(Plates.PAPER, true);
        info.setPadding(ui.px(36), ui.px(30), ui.px(48), ui.px(30));
        info.addView(ui.text("Sunucu adresi", 16, false));
        overlayUrl = ui.text("", 24, true);
        info.addView(overlayUrl, ui.gap(wrap, 6, 0));
        info.addView(ui.spring());
        TextView hint = ui.text("Adresi değiştirmek için kumandada geri tuşuna 5 kez basın.", 16, false);
        hint.setTextColor(Plates.MUTED);
        info.addView(hint);
        low.addView(info, ui.size(0, fill, 58));
        all.addView(low, ui.size(fill, 0, 37));
        return all;
    }

    private void hideOverlay() {
        overlay.setVisibility(View.GONE);
    }

    // ---- kurulum ekranı ----
    private void showSetup() {
        if (dialog != null && dialog.isShowing()) return;
        int fill = ViewGroup.LayoutParams.MATCH_PARENT, wrap = ViewGroup.LayoutParams.WRAP_CONTENT;
        LinearLayout all = ui.plate(Plates.PAPER, false);

        LinearLayout left = ui.plate(Plates.CORAL, true);
        left.setPadding(ui.px(48), ui.px(40), ui.px(32), ui.px(40));
        left.addView(ui.text("Lobby TV", 20, true));
        left.addView(ui.spring());
        left.addView(ui.text("Ekranı\nbağlayın", 68, true));
        all.addView(left, ui.size(0, fill, 44));

        LinearLayout form = ui.plate(Plates.PAPER, true);
        form.setPadding(ui.px(44), ui.px(40), ui.px(48), ui.px(40));
        form.addView(ui.text("Sunucu adresi", 24, true));
        TextView hint = ui.text("Lobby TV sunucusunun çalıştığı bilgisayarın adresi. Örneğin 192.168.1.20:8080 ya da tv.isletmeniz.com", 16, false);
        hint.setTextColor(Plates.MUTED);
        form.addView(hint, ui.gap(wrap, 8, 0));
        EditText in = new EditText(this);
        ui.style(in, 24, true);
        in.setLetterSpacing(0);
        in.setSingleLine(true);
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        in.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        in.setHint("192.168.1.20:8080");
        in.setHintTextColor(0xFFA39D8C);
        in.setPadding(ui.px(16), ui.px(14), ui.px(16), ui.px(14));
        in.setBackground(ui.shape(Color.WHITE, Plates.INK, 2));
        in.setOnFocusChangeListener((v, on) -> v.setBackground(ui.shape(Color.WHITE, Plates.INK, on ? 4 : 2)));
        in.setText(url());
        in.setSelection(in.getText().length());
        form.addView(in, ui.gap(fill, 20, 0));
        Runnable save = () -> {
            String u = in.getText().toString().trim();
            if (u.isEmpty() || u.equals("http://") || u.equals("https://")) { in.requestFocus(); return; }
            if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://" + u;
            if (!u.endsWith("/") && !u.contains("?")) u = u + "/";
            prefs.edit().putString(KEY_URL, u).apply();
            dialog.dismiss();
            createWebView();
            load();
        };
        in.setOnEditorActionListener((v, id, e) -> {
            if (id != EditorInfo.IME_ACTION_DONE) return false;
            save.run();
            return true;
        });
        form.addView(ui.button("Bağlan", true, save), ui.gap(wrap, 16, 0));
        form.addView(ui.spring());

        TextView auto = ui.text("TV açılınca kendiliğinden başlasın mı? Açılan sayfada Lobby TV'ye izin verin.", 16, false);
        auto.setTextColor(Plates.MUTED);
        form.addView(auto);
        LinearLayout row = ui.plate(0, false);
        row.addView(ui.button("Açılış izni", false, this::openBootPermission));
        row.addView(ui.button("Android ayarları", false, () -> open(new Intent(Settings.ACTION_SETTINGS))), ui.gap(wrap, 0, 12));
        form.addView(row, ui.gap(fill, 12, 0));
        all.addView(form, ui.size(0, fill, 56));

        dialog = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setContentView(all, new ViewGroup.LayoutParams(fill, fill));
        dialog.setCancelable(!url().isEmpty());
        dialog.show();
        in.requestFocus();
    }

    private boolean open(Intent i) {
        try { startActivity(i); return true; } catch (Exception e) { return false; }
    }

    private void openBootPermission() {
        Uri me = Uri.parse("package:" + getPackageName());
        if (!open(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, me))) open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me));
    }

    /** Tuşu sayfadaki menüye verir. Sayfa eski sürümse (tvKey yoksa) yedek komut çalışır. */
    private void key(String name, String old) {
        if (web != null) web.evaluateJavascript("typeof tvKey==='function'?tvKey('" + name + "'):(" + old + ")", null);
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
            key("back", "0");
            long now = SystemClock.elapsedRealtime();
            if (now - backFirst > 3000) { backFirst = now; backCount = 0; }
            if (++backCount >= 5) { backCount = 0; showSetup(); }
            return true;
        }
        // yukarı / aşağı: tema ve dil menüsü. sol / sağ: menüde seçim, menü kapalıyken slayt
        if (k == KeyEvent.KEYCODE_DPAD_UP) { key("up", "typeof flipLang==='function'&&flipLang()"); return true; }
        if (k == KeyEvent.KEYCODE_DPAD_DOWN) { key("down", "typeof flipLang==='function'&&flipLang()"); return true; }
        if (k == KeyEvent.KEYCODE_DPAD_RIGHT) { key("right", "typeof go==='function'&&go(i+1)"); return true; }
        if (k == KeyEvent.KEYCODE_DPAD_LEFT) { key("left", "typeof go==='function'&&go(i-1)"); return true; }
        if (isMusicKey(k)) {
            tap();
            if (k == KeyEvent.KEYCODE_MEDIA_NEXT) music("next");
            else if (k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) music("toggle");
            else { key("ok", "0"); music("kick"); }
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
