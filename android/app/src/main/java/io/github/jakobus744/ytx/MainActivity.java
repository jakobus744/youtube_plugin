package io.github.jakobus744.ytx;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import android.view.OrientationEventListener;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// youtube in einer eigenen app auf der chrome engine von android, ytx laeuft immer mit
public class MainActivity extends Activity {

    private static final Pattern RGB = Pattern.compile("rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)");
    // bleibt in der app: youtube und google anmeldung
    private static final Pattern INSIDE = Pattern.compile("([a-z0-9-]+\\.)*youtube\\.com|youtu\\.be|(accounts|consent|myaccount|www)\\.google\\.(com|[a-z]{2}|co\\.[a-z]{2}|com\\.[a-z]{2})");
    private static final Set<String> SITES = Set.of("m.youtube.com", "www.youtube.com", "music.youtube.com");
    private static final int REQ_FILE = 41;

    // youtube und music laufen im selben prozess und teilen den dienst, darum gilt der zustand fuer beide
    private static final Set<Page> pages = new LinkedHashSet<>();
    private static Page lastPlayed;

    private FrameLayout root;
    private Page page;
    // laufendes video im kleinen fenster, daneben laedt die hauptansicht weiter
    private Page mini;
    private String lastBrowse;
    private String freshUrl;
    private ValueCallback<Uri[]> pendingFile;
    private FullBox full;
    private WebChromeClient.CustomViewCallback fullDone;
    // nach einem Screenshot kein kleines Fenster, sonst liegt es vor dem Bild, wenn man es ansieht oder speichert
    private long pipSuppressUntil;
    private boolean pipWanted;
    private Activity.ScreenCaptureCallback shotCallback;
    // die videoseite meldet, ob zurueck sie in den mini player schicken darf
    private int backToMini;
    // offene ytx einstellungen: zurueck geht dort einen schritt zurueck, statt die app zu verlassen
    private boolean panelOpen;
    private boolean fullscreen;
    // die seite sperrt beim vollbild knopf auf quer, wie in der youtube app loest einmal quer und dann hochkant halten die sperre
    private OrientationEventListener orientWatch;
    private boolean pageLocked;
    private boolean seenLand;

    // ---------- was die activity zeigt ----------

    protected String homeUrl() {
        return "https://m.youtube.com/";
    }

    protected String prefsName() {
        return "youtube";
    }

    // gehoert eine seite in diese activity (youtube oder music)
    protected boolean ownsHost(String host) {
        return host != null && !host.startsWith("music.");
    }

    // ---------- lebenszyklus ----------

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.INSPECT);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0F0F0F);
        setContentView(root);
        setupEdgeToEdge();
        setupBack();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED && !prefs().getBoolean("askedNotif", false)) {
            prefs().edit().putBoolean("askedNotif", true).apply();
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 7);
        }
        String url = urlFrom(getIntent());
        if (url == null) url = lastUrl();
        page = newPage();
        page.web.loadUrl(url != null ? url : homeUrl());
    }

    private Page newPage() {
        Page p = new Page(this);
        p.web.setWebViewClient(new Client(p));
        p.web.setWebChromeClient(new Chrome());
        pages.add(p);
        root.addView(p, 0, new FrameLayout.LayoutParams(-1, -1));
        return p;
    }

    private void drop(Page p) {
        if (p == null) return;
        pages.remove(p);
        if (lastPlayed == p) lastPlayed = null;
        p.media = "stop";
        root.removeView(p);
        p.web.destroy();
        updateService();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String url = urlFrom(intent);
        // nur die startseite angefragt: app ist schon offen, nichts neu laden
        if (url == null || plain(url).equals(plain(homeUrl()))) return;
        // music: der verlauf beginnt mit dem neuen titel, sonst laedt zurueck die alte seite neu und die musik ist weg
        if (!ownsHost("m.youtube.com")) freshUrl = plain(url);
        page.web.loadUrl(url);
    }

    @Override
    protected void onStart() {
        super.onStart();
        page.web.onResume();
        if (mini != null) mini.web.onResume();
        if (Build.VERSION.SDK_INT >= 34) {
            if (shotCallback == null) {
                shotCallback = () -> {
                    android.util.Log.i("ytx", "screenshot erkannt, kein kleines Fenster fuer 25 s");
                    pipSuppressUntil = android.os.SystemClock.uptimeMillis() + 25000;
                    updatePip();
                    new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(this::updatePip, 25500);
                };
            }
            try {
                registerScreenCaptureCallback(getMainExecutor(), shotCallback);
                android.util.Log.i("ytx", "screenshot callback angemeldet");
            } catch (RuntimeException e) {
                android.util.Log.w("ytx", "screenshot callback", e);
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        AppUpdater.resume(this);
        AppUpdater.maybeCheck(this);
        Script.maybeUpdate(this, version -> runOnUiThread(() -> {
            for (Page p : pages) p.installScript();
            Toast.makeText(this, getString(R.string.updated, version), Toast.LENGTH_LONG).show();
        }));
    }

    @Override
    protected void onStop() {
        if (Build.VERSION.SDK_INT >= 34 && shotCallback != null) {
            try {
                unregisterScreenCaptureCallback(shotCallback);
            } catch (RuntimeException ignored) {
            }
        }
        // wo medien laufen bleibt die seite aktiv, damit der ton weiterlaeuft
        if (!"play".equals(page.media)) page.web.onPause();
        if (mini != null && !"play".equals(mini.media)) mini.web.onPause();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        drop(mini);
        drop(page);
        if (orientWatch != null) orientWatch.disable();
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int req, int code, Intent data) {
        super.onActivityResult(req, code, data);
        if (req != REQ_FILE || pendingFile == null) return;
        pendingFile.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(code, data));
        pendingFile = null;
    }

    private void watchOrientation(boolean on) {
        pageLocked = on;
        seenLand = false;
        if (!on) {
            if (orientWatch != null) orientWatch.disable();
            return;
        }
        if (orientWatch == null) {
            orientWatch = new OrientationEventListener(this) {
                @Override
                public void onOrientationChanged(int deg) {
                    if (!pageLocked || deg == ORIENTATION_UNKNOWN) return;
                    boolean land = (deg > 60 && deg < 120) || (deg > 240 && deg < 300);
                    boolean upright = deg < 30 || deg > 330;
                    if (land) seenLand = true;
                    else if (upright && seenLand) {
                        // hochkant gedreht: die app beendet das vollbild selbst, sonst sperrt youtube gleich wieder auf quer
                        pageLocked = false;
                        disable();
                        leaveFullscreen();
                        setFullscreen(false);
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                        root.postDelayed(() -> { if (!fullscreen) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); }, 1500);
                    }
                }
            };
        }
        if (orientWatch.canDetectOrientation()) orientWatch.enable();
    }

    // ---------- nachrichten der seite ----------

    void onMessage(Page p, JSONObject m) throws JSONException {
        switch (m.optString("t")) {
            case "set": {
                String k = m.optString("k");
                String v = m.isNull("v") ? null : m.optString("v");
                Store.get(this).set(k, v);
                JSONObject out = new JSONObject().put("t", "changed").put("k", k);
                if (v != null) out.put("v", v);
                for (Page o : pages) if (o != p) o.send(out);
                break;
            }
            case "xhr":
                Script.request(m, r -> runOnUiThread(() -> p.send(r)));
                break;
            case "clip":
                getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("ytx", m.optString("text")));
                break;
            case "log":
                Log.i("ytx-page", m.optString("text"));
                break;
            case "app":
                onApp(p, m.optString("a"));
                break;
            case "theme":
                if (p == page) onTheme(m.optString("bg"), m.optString("host"));
                break;
            case "media":
                p.media = m.optString("s");
                if ("play".equals(p.media)) lastPlayed = p;
                syncVisible(p);
                updateService();
                break;
            case "meta":
                p.title = m.optString("title");
                p.artist = m.optString("artist");
                if (!p.art.equals(m.optString("art"))) {
                    p.art = m.optString("art");
                    PlaybackService.art = null;
                }
                updateService();
                break;
            case "share":
                try {
                    startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT, m.optString("text")).putExtra(Intent.EXTRA_SUBJECT, m.optString("title")), getString(R.string.share)));
                } catch (ActivityNotFoundException ignored) {
                }
                break;
            case "orient":
                orient(m.optString("o"));
                break;
            default:
                break;
        }
    }

    private void onApp(Page p, String action) {
        // die kleine ansicht darf nur schliessen und vergroessern
        if (p != page && !"expand".equals(action) && !"close".equals(action)) return;
        if (action.matches("backMini:[012]")) backToMini = action.charAt(9) - '0';
        else if (action.matches("panel:[01]")) panelOpen = action.endsWith("1");
        else if ("minimize".equals(action)) minimize(null);
        // vom video auf eine andere seite (kanal usw.): video klein weiter, die seite oeffnet sich gross
        else if (action.startsWith("miniTo:") && isInside(action.substring(7))) minimize(action.substring(7));
        else if ("expand".equals(action)) expand();
        else if ("close".equals(action)) closeMini();
        else if ("fsOn".equals(action) && mini == null) setFullscreen(true);
        else if ("fsOff".equals(action) && fullscreen) setFullscreen(false);
        else if (action.startsWith("openyt:")) openInYoutubeApp(action.substring(7));
    }

    private void orient(String o) {
        if (o.isEmpty()) {
            watchOrientation(false);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            return;
        }
        setRequestedOrientation(o.startsWith("landscape") ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : o.startsWith("portrait") ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        watchOrientation(true);
    }

    // ---------- wiedergabe ----------

    // dienst haelt die app am leben solange medien laufen, mit benachrichtigung
    private void updateService() {
        updatePip();
        Intent i = new Intent(this, PlaybackService.class);
        Page p = lastPlayed;
        if (p == null || "stop".equals(p.media)) {
            p = null;
            for (Page o : pages) if (!"stop".equals(o.media)) p = o;
        }
        if (p == null) {
            stopService(i);
            return;
        }
        Page now = p;
        PlaybackService.owner = p.app.getClass();
        PlaybackService.playing = "play".equals(p.media);
        PlaybackService.title = p.title;
        PlaybackService.artist = p.artist;
        PlaybackService.control = what -> now.app.runOnUiThread(() -> now.app.mediaKey(now, what));
        try {
            startForegroundService(i);
        } catch (RuntimeException e) {
            Log.w("ytx", "dienst", e);
        }
        if (PlaybackService.art == null && p.art.startsWith("https://")) loadArt(p, p.art);
    }

    void syncVisible(Page p) {
        p.web.sync();
        if (full != null) full.sync();
    }

    private void mediaKey(Page p, String what) {
        try {
            if (!"play".equals(p.media)) p.web.wake();
            else p.web.onResume();
            p.send(new JSONObject().put("t", "media").put("a", what));
        } catch (JSONException ignored) {
        }
    }

    private void loadArt(Page p, String url) {
        new Thread(() -> {
            try (InputStream in = new URL(url).openStream()) {
                Bitmap b = BitmapFactory.decodeStream(in);
                if (b == null) return;
                if (b.getWidth() > 512) b = Bitmap.createScaledBitmap(b, 512, Math.max(1, 512 * b.getHeight() / b.getWidth()), true);
                Bitmap art = b;
                runOnUiThread(() -> {
                    if (!url.equals(p.art) || "stop".equals(p.media)) return;
                    PlaybackService.art = art;
                    updateService();
                });
            } catch (IOException e) {
                Log.w("ytx", "titelbild", e);
            }
        }).start();
    }

    // ab android 12 geht das bild in bild von selbst beim verlassen der app, nicht schon bei einem screenshot
    private void updatePip() {
        if (page == null) return;
        // bei musik gibt es kein video, dort reicht die benachrichtigung
        boolean on = ownsHost("m.youtube.com") && (mini != null ? "play".equals(mini.media) : "play".equals(page.media) && isWatch(page.web.getUrl()))
                && android.os.SystemClock.uptimeMillis() >= pipSuppressUntil;
        pipWanted = on;
        if (Build.VERSION.SDK_INT < 31 || isDestroyed()) return;
        try {
            setPictureInPictureParams(new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(16, 9)).setAutoEnterEnabled(on).build());
        } catch (RuntimeException ignored) {
        }
    }

    // vor android 12 geht das kleine fenster nicht von selbst auf
    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT < 26 || Build.VERSION.SDK_INT >= 31 || !pipWanted) return;
        try {
            enterPictureInPictureMode(new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(16, 9)).build());
        } catch (RuntimeException ignored) {
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean in, android.content.res.Configuration cfg) {
        super.onPictureInPictureModeChanged(in, cfg);
        if (mini == null) return;
        page.setVisibility(in ? View.INVISIBLE : View.VISIBLE);
        mini.setSmall(true, in);
    }

    // ---------- mini player ----------

    // das video spielt in seiner ansicht klein weiter, eine neue ansicht laedt die vorherige seite
    private void minimize(String target) {
        if (!isWatch(page.web.getUrl())) return;
        if (fullscreen) {
            leaveFullscreen();
            setFullscreen(false);
        }
        // nur ein kleines fenster, ein neues video ersetzt das alte
        closeMini();
        mini = page;
        backToMini = 0;
        panelOpen = false;
        page = newPage();
        page.web.loadUrl(target != null ? target : lastBrowse != null ? lastBrowse : homeUrl());
        mini.setSmall(true, false);
        updatePip();
    }

    // tippen auf das kleine fenster holt das video zurueck, die hauptansicht wird dabei geschlossen
    void expand() {
        if (mini == null) return;
        Page old = page;
        page = mini;
        mini = null;
        page.setSmall(false, false);
        drop(old);
        updatePip();
    }

    private void closeMini() {
        if (mini == null) return;
        Page old = mini;
        mini = null;
        drop(old);
    }

    // ---------- links ----------

    private String urlFrom(Intent intent) {
        if (intent == null) return null;
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) return start(normalize(intent.getData().toString()));
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (text == null) return null;
            Matcher m = Pattern.compile("https?://\\S+").matcher(text);
            return m.find() ? start(normalize(m.group())) : null;
        }
        return null;
    }

    // desktop links auf die mobilseite, music bleibt music
    private static String normalize(String url) {
        Uri u = Uri.parse(url);
        String host = u.getHost();
        if (host == null) return url;
        if (host.equals("youtu.be")) {
            String id = u.getLastPathSegment();
            return id == null ? "https://m.youtube.com/" : "https://m.youtube.com/watch?v=" + id + (u.getQueryParameter("t") != null ? "&t=" + u.getQueryParameter("t") : "");
        }
        if (host.equals("www.youtube.com") || host.equals("youtube.com")) return u.buildUpon().authority("m.youtube.com").build().toString();
        return url;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(prefsName(), Context.MODE_PRIVATE);
    }

    // beim naechsten kaltstart dort weitermachen, aber nicht nach einem halben tag
    private String lastUrl() {
        SharedPreferences p = prefs();
        if (System.currentTimeMillis() - p.getLong("lastAt", 0) > 6 * 3600 * 1000L) return null;
        String url = p.getString("lastUrl", null);
        return isInside(url) ? url : null;
    }

    // von anderen apps nur youtube seiten annehmen
    private static String start(String url) {
        Uri u = Uri.parse(url);
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
        return "https".equals(u.getScheme()) && SITES.contains(host) ? url : null;
    }

    private static String plain(String url) {
        return url.replaceAll("[?#].*$", "").replaceAll("/+$", "");
    }

    private static boolean isWatch(String url) {
        return url != null && url.contains("youtube.com/watch");
    }

    // nur eigene seiten merken, sonst oeffnet jeder start eine fremde app erneut
    private static boolean isInside(String url) {
        String ok = url == null ? null : start(url);
        String path = ok == null ? null : Uri.parse(ok).getPath();
        return ok != null && (path == null || !path.startsWith("/redirect") && !path.startsWith("/attribution_link"));
    }

    // ziel eines youtube.com/redirect links, nur normale webadressen ausserhalb von youtube
    private static String redirectTarget(Uri u) {
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
        if (!(host.equals("youtube.com") || host.endsWith(".youtube.com")) || !"/redirect".equals(u.getPath())) return null;
        String q = u.getQueryParameter("q");
        if (q == null) return null;
        Uri t = Uri.parse(q);
        String scheme = t.getScheme() == null ? "" : t.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("https") && !scheme.equals("http")) return null;
        String to = t.getHost() == null ? "" : t.getHost().toLowerCase(Locale.ROOT);
        return to.isEmpty() || to.equals("youtube.com") || to.endsWith(".youtube.com") || to.equals("youtu.be") ? null : q;
    }

    private static String escape(String t) {
        return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    private void openOutside(String uri) {
        try {
            Intent i = uri.startsWith("intent:") ? Intent.parseUri(uri, Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
            // links kommen von webseiten: keine bestimmte activity, keine extras, keine dateirechte, nichts aus dieser app
            String scheme = i.getScheme() == null ? "" : i.getScheme().toLowerCase(Locale.ROOT);
            if (!Intent.ACTION_VIEW.equals(i.getAction()) || scheme.isEmpty() || scheme.equals("file") || scheme.equals("content") || scheme.equals("javascript") || getPackageName().equals(i.getPackage())) throw new SecurityException("link abgelehnt");
            i.setComponent(null);
            i.setSelector(null);
            i.setClipData(null);
            i.replaceExtras((android.os.Bundle) null);
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }

    // aktuelles video in der offiziellen app, dort laesst es sich herunterladen und offline schauen
    private void openInYoutubeApp(String id) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{11}")) return;
        String url = "https://www.youtube.com/watch?v=" + id;
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage("com.google.android.youtube");
        try {
            startActivity(i);
        } catch (android.content.ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_youtube_app, Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // ---------- seite ----------

    private final class Client extends WebViewClient {
        private final Page p;

        Client(Page p) {
            this.p = p;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
            if (!req.isForMainFrame()) return false;
            Uri u = req.getUrl();
            String url = u.toString();
            String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
            if (!scheme.equals("http") && !scheme.equals("https")) {
                // vnd.youtube und intent links nicht an die youtube app geben
                if (scheme.startsWith("vnd.youtube") || url.contains("package=com.google.android.youtube")) return true;
                if (req.hasGesture()) openOutside(url);
                return true;
            }
            String host = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
            // links aus beschreibungen direkt im browser oeffnen, ohne youtubes zwischenseite
            String outside = redirectTarget(u);
            if (outside == null && (!scheme.equals("https") || !INSIDE.matcher(host).matches())) outside = url;
            if (outside != null) {
                openOutside(outside);
                return true;
            }
            // music links aus youtube heraus im music fenster oeffnen und umgekehrt
            if (SITES.contains(host) && !ownsHost(host) && req.hasGesture()) {
                startActivity(new Intent(Intent.ACTION_VIEW, u, MainActivity.this, host.startsWith("music.") ? MusicActivity.class : MainActivity.class));
                return true;
            }
            return false;
        }

        @Override
        public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
            if (p != page || !isInside(url)) return;
            if (freshUrl != null && plain(url).equals(freshUrl)) {
                freshUrl = null;
                v.clearHistory();
            }
            // letzte seite die kein video ist, dorthin geht es beim verkleinern zurueck
            if (!isWatch(url)) lastBrowse = url;
            else if (mini != null) closeMini();
            updatePip();
            prefs().edit().putString("lastUrl", url).putLong("lastAt", System.currentTimeMillis()).apply();
        }

        // statt der fehlerseite von android eine mit grund und neu laden
        @Override
        public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
            if (!req.isForMainFrame()) return;
            // adresse nur als https link, alles maskiert, kein script in der seite
            String url = req.getUrl().toString();
            String target = url.startsWith("https://") ? url : homeUrl();
            String hint = err.getErrorCode() == WebViewClient.ERROR_HOST_LOOKUP
                    ? "Der Servername wird nicht gefunden. Häufig liegt es an einem VPN oder einem DNS-Server, der nicht antwortet."
                    : "WLAN, mobile Daten oder VPN prüfen.";
            v.loadDataWithBaseURL(null, "<meta name='viewport' content='width=device-width,initial-scale=1'><body style='margin:0;background:#0f0f0f;color:#f1f1f1;font:16px sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center'>"
                    + "<div style='padding:24px'><h2 style='margin:0 0 8px'>Seite nicht erreichbar</h2><p style='color:#aaa;margin:0 0 20px'>" + escape(hint) + "<br><small>" + escape(String.valueOf(err.getDescription())) + "</small></p>"
                    + "<a href=\"" + escape(target) + "\" style='display:inline-block;padding:12px 28px;border-radius:24px;background:#f1f1f1;color:#0f0f0f;text-decoration:none'>Neu laden</a></div>", "text/html", "utf-8", null);
        }

        // alle ansichten teilen einen prozess der engine, nach einem absturz neu aufbauen
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (!pages.contains(p)) return true;
            if (p == mini) {
                closeMini();
                return true;
            }
            String url = isInside(v.getUrl()) ? v.getUrl() : homeUrl();
            drop(p);
            page = newPage();
            page.web.loadUrl(url);
            Toast.makeText(MainActivity.this, R.string.crashed, Toast.LENGTH_SHORT).show();
            return true;
        }
    }

    // im vollbild zeigt die engine das video in einer eigenen ansicht, an Page.Web vorbei
    // ohne diesen schutz haelt sie es bei ausgeschaltetem bildschirm an und youtube entlaedt es
    private final class FullBox extends FrameLayout {
        private int real = View.VISIBLE;

        FullBox() {
            super(MainActivity.this);
        }

        @Override
        public void dispatchWindowVisibilityChanged(int v) {
            real = v;
            sync();
        }

        void sync() {
            super.dispatchWindowVisibilityChanged(page.web.playing() ? View.VISIBLE : real);
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            if (BuildConfig.INSPECT && m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w("ytx-page", m.message());
            return true;
        }

        // seite verlassen ohne rueckfrage, wie in den original apps
        @Override
        public boolean onJsBeforeUnload(WebView v, String url, String msg, JsResult r) {
            r.confirm();
            return true;
        }

        @Override
        public void onShowCustomView(View v, CustomViewCallback cb) {
            if (full != null) root.removeView(full);
            full = new FullBox();
            fullDone = cb;
            v.setBackgroundColor(Color.BLACK);
            full.setElevation(100);
            full.addView(v, new FrameLayout.LayoutParams(-1, -1));
            root.addView(full, new FrameLayout.LayoutParams(-1, -1));
            setFullscreen(true);
        }

        @Override
        public void onHideCustomView() {
            if (full != null) root.removeView(full);
            full = null;
            fullDone = null;
            setFullscreen(false);
        }

        // geschuetzte filme brauchen die freigabe, kamera und mikrofon bleiben zu
        @Override
        public void onPermissionRequest(PermissionRequest r) {
            boolean drm = r.getResources().length == 1 && PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(r.getResources()[0]);
            if (drm && SITES.contains(r.getOrigin().getHost())) r.grant(r.getResources());
            else r.deny();
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (pendingFile != null) pendingFile.onReceiveValue(null);
            pendingFile = done;
            try {
                startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), REQ_FILE);
            } catch (ActivityNotFoundException e) {
                pendingFile = null;
                return false;
            }
            return true;
        }
    }

    private void leaveFullscreen() {
        if (fullDone != null) fullDone.onCustomViewHidden();
    }

    // ---------- zurueck ----------

    private void setupBack() {
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        String url = page.web.getUrl();
        if (fullscreen) {
            // auch wenn die seite gar nicht im vollbild ist (nur ihre meldung blieb haengen), sonst wirkt zurueck nie wieder
            leaveFullscreen();
            setFullscreen(false);
        }
        // offene leiste auf der videoseite: die seite schliesst sie bei escape
        else if (panelOpen || backToMini == 2 && isWatch(url)) {
            page.web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE));
            page.web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE));
        }
        // wie in der youtube app: zurueck vom laufenden video verkleinert es, statt es zu beenden
        else if (backToMini == 1 && isWatch(url)) minimize(null);
        // goBack und canGoBack ueberspringen eintraege, die ohne fingertipp entstanden sind (startseite unter dem player), die seite selbst nicht
        else if (page.web.copyBackForwardList().getCurrentIndex() > 0) page.web.evaluateJavascript("history.back()", null);
        // kein verlauf mehr, aber nicht auf der startseite: erst dorthin, dann erst app schliessen
        // spielt etwas, wuerde das neue laden der startseite die wiedergabe abbrechen
        else if ("stop".equals(page.media) && url != null && !plain(url).equals(plain(homeUrl()))) page.web.loadUrl(homeUrl());
        else moveTaskToBack(true);
    }

    // ---------- leisten, farbe, vollbild ----------

    private void setupEdgeToEdge() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                if (fullscreen) {
                    v.setPadding(0, 0, 0, 0);
                } else {
                    Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                }
                return WindowInsets.CONSUMED;
            });
        }
    }

    private void setFullscreen(boolean full) {
        fullscreen = full;
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                if (full) {
                    c.hide(WindowInsets.Type.systemBars());
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    c.show(WindowInsets.Type.systemBars());
                }
            }
            root.requestApplyInsets();
        } else {
            legacyFullscreen(w, full);
        }
        if (!full) {
            watchOrientation(false);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    @SuppressWarnings("deprecation")
    private static void legacyFullscreen(Window w, boolean full) {
        View d = w.getDecorView();
        d.setSystemUiVisibility(full
                ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                : 0);
    }

    // farbe der seite (ytx theme) fuer status- und navigationsleiste
    private void onTheme(String bg, String host) {
        if (!ownsHost(host)) return;
        Matcher m = RGB.matcher(bg == null ? "" : bg);
        if (!m.find()) return;
        int r = Integer.parseInt(m.group(1));
        int g = Integer.parseInt(m.group(2));
        int b = Integer.parseInt(m.group(3));
        int color = Color.rgb(r, g, b);
        boolean light = (0.299 * r + 0.587 * g + 0.114 * b) > 160;
        applyBarColor(color, light);
    }

    @SuppressWarnings("deprecation")
    private void applyBarColor(int color, boolean light) {
        root.setBackgroundColor(color);
        Window w = getWindow();
        if (Build.VERSION.SDK_INT < 35) {
            w.setStatusBarColor(color);
            w.setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance(light ? mask : 0, mask);
        } else {
            View d = w.getDecorView();
            int flags = d.getSystemUiVisibility();
            flags = light ? flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : flags & ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            d.setSystemUiVisibility(flags);
        }
    }
}
