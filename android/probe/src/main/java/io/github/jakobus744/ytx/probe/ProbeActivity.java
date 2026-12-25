package io.github.jakobus744.ytx.probe;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

// versuch: dieselbe seite und dasselbe ytx auf der chrome engine
public class ProbeActivity extends Activity {
    private static final String TAG = "ytxprobe";
    private static final Set<String> ORIGINS = Set.of("https://m.youtube.com", "https://www.youtube.com", "https://music.youtube.com");
    private static final Pattern INSIDE = Pattern.compile("([a-z0-9-]+\\.)*youtube\\.com|youtu\\.be|(accounts|consent|myaccount|www)\\.google\\.(com|de)");
    // von anderen apps nur youtube adressen annehmen, sonst liefe fremder code in der seite
    private static final Set<String> START = Set.of("m.youtube.com", "www.youtube.com", "youtube.com", "music.youtube.com", "youtu.be");

    private static boolean allowed(Uri u) {
        return u != null && "https".equals(u.getScheme()) && u.getHost() != null && START.contains(u.getHost().toLowerCase(Locale.ROOT));
    }

    private FrameLayout root;
    private WebView web;
    private View full;
    private WebChromeClient.CustomViewCallback fullDone;

    protected String homeUrl() {
        return "https://m.youtube.com/";
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // nur in der test app: messen ueber den laptop
        WebView.setWebContentsDebuggingEnabled(true);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0F0F0F);
        // die seite soll beim verlassen der app sichtbar bleiben, sonst haelt sie den ton an
        web = new WebView(this) {
            @Override
            protected void onWindowVisibilityChanged(int v) {
                super.onWindowVisibilityChanged(View.VISIBLE);
            }
        };
        web.setBackgroundColor(0xFF0F0F0F);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = full != null ? Insets.NONE : in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String h = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
                if ("https".equals(u.getScheme()) && INSIDE.matcher(h).matches()) return false;
                if (r.hasGesture() && ("https".equals(u.getScheme()) || "http".equals(u.getScheme()))) startActivity(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w(TAG, m.message());
                return true;
            }

            @Override
            public void onShowCustomView(View v, CustomViewCallback cb) {
                full = v;
                fullDone = cb;
                root.addView(v, new FrameLayout.LayoutParams(-1, -1));
                root.requestApplyInsets();
            }

            @Override
            public void onHideCustomView() {
                if (full != null) root.removeView(full);
                full = null;
                root.requestApplyInsets();
            }
        });
        boolean off = getIntent().getBooleanExtra("off", false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "ytxNative", ORIGINS, (v, msg, origin, main, reply) -> onPage(main ? msg.getData() : null));
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) Log.e(TAG, "document start script fehlt");
        else {
            String shim = asset("shim.js");
            WebViewCompat.addDocumentStartJavaScript(web, "(()=>{" + shim + (off ? "" : "\n" + asset("ytx.user.js")) + "\n})()", ORIGINS);
        }
        Log.i(TAG, "kennung " + s.getUserAgentString() + (off ? ", ohne ytx" : ""));
        Uri u = getIntent().getData();
        web.loadUrl(allowed(u) ? u.toString() : homeUrl());
    }

    private void onPage(String data) {
        if (data == null) return;
        try {
            JSONObject o = new JSONObject(data);
            if ("clip".equals(o.optString("t"))) getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("ytx", o.optString("text")));
            else if ("media".equals(o.optString("t"))) {
                Intent i = new Intent(this, ProbeService.class);
                if ("1".equals(o.optString("text"))) startForegroundService(i);
                else stopService(i);
            }
        } catch (Exception e) {
            Log.w(TAG, "nachricht", e);
        }
    }

    private String asset(String name) {
        try (InputStream in = getAssets().open(name)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (allowed(i.getData())) web.loadUrl(i.getDataString());
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (full != null && fullDone != null) fullDone.onCustomViewHidden();
        else if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        stopService(new Intent(this, ProbeService.class));
        web.destroy();
        super.onDestroy();
    }
}
