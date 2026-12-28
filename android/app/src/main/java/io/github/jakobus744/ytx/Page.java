package io.github.jakobus744.ytx;

import android.annotation.SuppressLint;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Set;

// eine seite mit eigenem verlauf, gross oder als kleines fenster unten rechts
// die ansicht wechselt nur groesse und platz, sie wird nie umgehaengt, sonst stockt das video
@SuppressLint({"ViewConstructor", "SetJavaScriptEnabled", "ClickableViewAccessibility"})
final class Page extends FrameLayout {
    private static final Set<String> SITES = Set.of("https://m.youtube.com", "https://www.youtube.com", "https://music.youtube.com");

    final MainActivity app;
    final Web web;
    // verbindung zur seite, neu nach jedem laden
    JavaScriptReplyProxy reply;
    // play, pause oder stop
    String media = "stop";
    String title = "";
    String artist = "";
    String art = "";
    private androidx.webkit.ScriptHandler script;
    private final FrameLayout grip;
    private boolean small;
    private float tx;
    private float ty;
    private float downX;
    private float downY;
    private float baseX;
    private float baseY;
    private boolean dragging;

    // ton laeuft weiter, wenn die app nicht zu sehen ist, darum bleibt eine spielende seite sichtbar gemeldet
    final class Web extends WebView {
        private int real = View.VISIBLE;
        // play aus der benachrichtigung: sichtbar melden, bis die seite spielt, sonst haelt die engine das video gleich wieder an
        private boolean waking;
        private final Runnable wakeEnd = () -> {
            waking = false;
            if (isAttachedToWindow()) app.syncVisible(Page.this);
        };

        Web() {
            super(app);
        }

        @Override
        protected void onWindowVisibilityChanged(int v) {
            real = v;
            super.onWindowVisibilityChanged(playing() ? View.VISIBLE : v);
        }

        void wake() {
            waking = true;
            removeCallbacks(wakeEnd);
            postDelayed(wakeEnd, 10000);
            onResume();
            app.syncVisible(Page.this);
        }

        void sync() {
            super.onWindowVisibilityChanged(playing() ? View.VISIBLE : real);
        }

        boolean playing() {
            return waking || "play".equals(media);
        }
    }

    // antwortet sofort, damit ytx seine werte beim start der seite schon hat
    private final class Sync {
        @JavascriptInterface
        public String values(String token) {
            return Script.TOKEN.equals(token) ? Store.get(app).all() : "{}";
        }
    }

    Page(MainActivity a) {
        super(a);
        app = a;
        web = new Web();
        web.setBackgroundColor(0xFF0F0F0F);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        addView(web, new LayoutParams(-1, -1));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setTextZoom(100);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Sync(), "ytxSync");
        WebViewCompat.addWebMessageListener(web, "ytxNative", SITES, (v, msg, origin, main, r) -> {
            if (!main || msg.getData() == null) return;
            try {
                if (!msg.getData().startsWith(Script.TOKEN)) return;
                JSONObject m = new JSONObject(msg.getData().substring(Script.TOKEN.length()));
                reply = r;
                app.onMessage(this, m);
            } catch (JSONException e) {
                android.util.Log.w("ytx", "nachricht", e);
            }
        });
        WebViewCompat.addDocumentStartJavaScript(web, Script.asset(a, "embed.js"), Set.of("https://www.youtube.com"));
        installScript();
        grip = makeGrip();
        LayoutParams g = new LayoutParams(-1, dp(26), Gravity.TOP);
        // rechts bleibt das kreuz der seite frei
        g.rightMargin = dp(48);
        addView(grip, g);
        grip.setVisibility(GONE);
    }

    // nach einem update gilt der neue code ab dem naechsten laden
    void installScript() {
        if (script != null) script.remove();
        script = WebViewCompat.addDocumentStartJavaScript(web, Script.startScript(app), SITES);
    }

    void send(JSONObject m) {
        if (reply != null) reply.postMessage(m.toString());
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // ---------- kleines fenster ----------

    void setSmall(boolean on, boolean fill) {
        small = on && !fill;
        LayoutParams lp = small ? new LayoutParams(dp(240), dp(135), Gravity.BOTTOM | Gravity.END) : new LayoutParams(-1, -1);
        if (small) lp.setMargins(0, 0, dp(10), dp(86));
        setLayoutParams(lp);
        setElevation(on ? dp(8) : 0);
        setTranslationX(small ? tx : 0);
        setTranslationY(small ? ty : 0);
        grip.setVisibility(small ? VISIBLE : GONE);
        if (on) bringToFront();
    }

    private FrameLayout makeGrip() {
        FrameLayout g = new FrameLayout(getContext());
        View bar = new View(getContext());
        GradientDrawable d = new GradientDrawable();
        d.setColor(0xB0FFFFFF);
        d.setCornerRadius(dp(2));
        bar.setBackground(d);
        LayoutParams lp = new LayoutParams(dp(36), dp(4), Gravity.CENTER_HORIZONTAL | Gravity.TOP);
        lp.topMargin = dp(8);
        g.addView(bar, lp);
        g.setOnClickListener(v -> app.expand());
        return g;
    }

    @Override
    public void requestDisallowInterceptTouchEvent(boolean disallow) {
        if (!small) super.requestDisallowInterceptTouchEvent(disallow);
    }

    @Override
    public boolean onInterceptTouchEvent(MotionEvent e) {
        if (!small) return false;
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
            downX = e.getRawX();
            downY = e.getRawY();
            baseX = tx;
            baseY = ty;
            dragging = false;
        } else if (e.getActionMasked() == MotionEvent.ACTION_MOVE && Math.hypot(e.getRawX() - downX, e.getRawY() - downY) > dp(10)) {
            dragging = true;
        }
        return dragging;
    }

    // im bild bleiben: links und oben nicht ueber den rand, rechts und unten bis zum rand
    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (!small) return super.onTouchEvent(e);
        if (e.getActionMasked() == MotionEvent.ACTION_MOVE) {
            View root = (View) getParent();
            int left = root.getWidth() - root.getPaddingLeft() - root.getPaddingRight() - getWidth() - dp(10);
            int top = root.getHeight() - root.getPaddingTop() - root.getPaddingBottom() - getHeight() - dp(86);
            tx = Math.max(-left, Math.min(dp(10), baseX + e.getRawX() - downX));
            ty = Math.max(-top, Math.min(dp(86), baseY + e.getRawY() - downY));
            setTranslationX(tx);
            setTranslationY(ty);
        }
        return true;
    }
}
