package com.lobbytv.app;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;

/** Uygulamanın kendi ekranları (kurulum, bağlantı bekleme): TV'deki "Renk alanları" temasıyla aynı düz renk blokları. */
final class Plates {
    static final int CORAL = 0xFFFF6A3D, YELLOW = 0xFFFFD64F, PAPER = 0xFFF6F1E4, INK = 0xFF14130F, MUTED = 0xFF5F5B50;

    private final Context c;
    private final float dp;
    private final Typeface bold, regular;

    Plates(Context c) {
        this.c = c;
        dp = c.getResources().getDisplayMetrics().density;
        bold = font(700);
        regular = font(500);
    }

    private Typeface font(int weight) {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                return new Typeface.Builder(c.getAssets(), "familjen.ttf").setFontVariationSettings("'wght' " + weight).build();
            }
            return Typeface.createFromAsset(c.getAssets(), "familjen.ttf");
        } catch (RuntimeException e) {
            return weight > 600 ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT;
        }
    }

    int px(float v) { return Math.round(v * dp); }

    LinearLayout plate(int color, boolean vertical) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        l.setBackgroundColor(color);
        return l;
    }

    /** Yazılar dp ile ölçülür: TV'nin yazı boyutu ayarı düzeni bozmasın. */
    TextView text(String s, float size, boolean strong) {
        TextView t = new TextView(c);
        t.setText(s);
        style(t, size, strong);
        return t;
    }

    void style(TextView t, float size, boolean strong) {
        t.setTextColor(INK);
        t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP, size);
        t.setTypeface(strong ? bold : regular);
        t.setLetterSpacing(strong ? -0.03f : 0f);
        t.setIncludeFontPadding(false);
        t.setLineSpacing(0, strong ? 0.98f : 1.15f);
    }

    TextView clock(float size) {
        TextClock t = new TextClock(c);
        t.setFormat24Hour("HH:mm");
        t.setFormat12Hour("HH:mm");
        style(t, size, true);
        return t;
    }

    Button button(String s, boolean primary, Runnable run) {
        Button b = new Button(c);
        b.setText(s);
        b.setAllCaps(false);
        style(b, 17, true);
        b.setLetterSpacing(-0.01f);
        b.setGravity(Gravity.CENTER);
        b.setMinHeight(px(50));
        b.setMinimumHeight(px(50));
        b.setPadding(px(22), 0, px(22), 0);
        b.setStateListAnimator(null);
        // kumandada seçili düğme uzaktan belli olmalı: sarı zemin, kalın çerçeve
        StateListDrawable bg = new StateListDrawable();
        bg.addState(new int[]{android.R.attr.state_focused}, shape(YELLOW, INK, 3));
        bg.addState(new int[]{android.R.attr.state_pressed}, shape(YELLOW, INK, 3));
        bg.addState(new int[]{}, primary ? shape(INK, INK, 0) : shape(0, INK, 1.5f));
        b.setBackground(bg);
        b.setTextColor(new ColorStateList(new int[][]{{android.R.attr.state_focused}, {android.R.attr.state_pressed}, {}},
                new int[]{INK, INK, primary ? PAPER : INK}));
        b.setOnClickListener(v -> run.run());
        return b;
    }

    GradientDrawable shape(int fill, int stroke, float width) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(px(4));
        if (width > 0) g.setStroke(px(width), stroke);
        return g;
    }

    LinearLayout.LayoutParams size(int w, int h, float weight) { return new LinearLayout.LayoutParams(w, h, weight); }

    LinearLayout.LayoutParams gap(int w, float top, float left) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = px(top);
        p.leftMargin = px(left);
        return p;
    }

    View spring() {
        View v = new View(c);
        v.setLayoutParams(size(1, 0, 1));
        return v;
    }
}
