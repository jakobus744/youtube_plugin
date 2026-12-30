package io.github.jakobus744.ytx;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import okhttp3.Cache;
import okhttp3.CacheControl;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

// ytx code, updates von github und anfragen fuer gm_xmlhttpRequest
final class Script {
    private static final String RAW = "https://raw.githubusercontent.com/jakobus744/youtube_plugin/main/dist/ytx.user.js";
    // geprueft wird beim oeffnen und zurueckkommen, hoechstens so oft
    private static final long EVERY = 20L * 60 * 1000;
    // nur ytx selbst kennt den schluessel, fremde rahmen in der seite bekommen keine werte
    static final String TOKEN = UUID.randomUUID().toString();

    private static final OkHttpClient http = new OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).build();
    private static OkHttpClient updates;
    private static String code;
    private static String version = "0";
    private static final Set<String> hosts = new HashSet<>();
    private static long checkedAt;

    private Script() {}

    static String asset(Context c, String name) {
        try (InputStream in = c.getAssets().open("ytx/" + name)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static File saved(Context c) {
        return new File(c.getFilesDir(), "ytx.user.js");
    }

    // mitgelieferte version, ausser github hatte schon eine neuere
    private static void load(Context c) {
        String base = asset(c, "ytx.user.js");
        File f = saved(c);
        try {
            if (f.exists()) {
                String newer = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
                if (AppUpdater.newer(versionOf(newer), versionOf(base))) base = newer;
                else Files.delete(f.toPath());
            }
        } catch (IOException e) {
            Log.w("ytx", "update nicht lesbar", e);
        }
        use(base);
    }

    private static void use(String c) {
        code = c;
        version = versionOf(c);
        hosts.clear();
        Matcher m = Pattern.compile("(?m)^// @connect\\s+(\\S+)").matcher(c);
        while (m.find()) if (!"localhost".equals(m.group(1))) hosts.add(m.group(1));
    }

    private static String versionOf(String c) {
        Matcher m = Pattern.compile("@version\\s+([\\d.]+)").matcher(c);
        return m.find() ? m.group(1) : "0";
    }

    static synchronized String startScript(Context c) {
        if (code == null) load(c);
        return "(()=>{const TOKEN=" + JSONObject.quote(TOKEN) + ",VERSION=" + JSONObject.quote(version) + ";\n" + asset(c, "shim.js") + "\n;" + code + "\n})()";
    }

    static void maybeUpdate(Context ctx, Consumer<String> done) {
        long now = System.currentTimeMillis();
        if (now - checkedAt < EVERY) return;
        checkedAt = now;
        Context c = ctx.getApplicationContext();
        if (updates == null) updates = http.newBuilder().cache(new Cache(new File(c.getCacheDir(), "script"), 4L << 20)).build();
        // immer nachfragen, unveraendert antwortet github nur mit 304 statt der ganzen datei
        Request ask = new Request.Builder().url(RAW).cacheControl(new CacheControl.Builder().maxAge(0, TimeUnit.SECONDS).build()).build();
        updates.newCall(ask).enqueue(new Callback() {
            @Override
            public void onFailure(Call call, IOException e) {
                checkedAt = 0;
            }

            @Override
            public void onResponse(Call call, Response r) throws IOException {
                try (r) {
                    if (!r.isSuccessful()) return;
                    String next = r.body().string();
                    synchronized (Script.class) {
                        if (!next.contains("==UserScript==") || !AppUpdater.newer(versionOf(next), version)) return;
                        File tmp = new File(saved(c).getPath() + ".tmp");
                        Files.write(tmp.toPath(), next.getBytes(StandardCharsets.UTF_8));
                        Files.move(tmp.toPath(), saved(c).toPath(), StandardCopyOption.REPLACE_EXISTING);
                        use(next);
                    }
                    done.accept(version);
                }
            }
        });
    }

    private static boolean allowed(HttpUrl u) {
        for (String h : hosts) if (u.host().equals(h) || u.host().endsWith("." + h)) return true;
        return false;
    }

    // wie @connect im userscript, antwort immer als json an die seite
    static void request(JSONObject m, Consumer<JSONObject> done) throws JSONException {
        JSONObject out = new JSONObject().put("t", "xhr").put("id", m.optInt("id"));
        HttpUrl url = HttpUrl.parse(m.optString("url"));
        if (url == null || !allowed(url)) {
            done.accept(out.put("error", "host nicht erlaubt"));
            return;
        }
        Request.Builder b = new Request.Builder().url(url);
        JSONObject headers = m.optJSONObject("headers");
        String type = null;
        for (Iterator<String> it = headers == null ? new JSONObject().keys() : headers.keys(); it.hasNext(); ) {
            String k = it.next();
            b.header(k, headers.optString(k));
            if (k.equalsIgnoreCase("content-type")) type = headers.optString(k);
        }
        String method = m.optString("method", "GET").toUpperCase(java.util.Locale.ROOT);
        byte[] data = m.isNull("data") ? null : m.optString("data").getBytes(StandardCharsets.UTF_8);
        boolean needs = method.equals("POST") || method.equals("PUT") || method.equals("PATCH");
        RequestBody body = data != null || needs ? RequestBody.create(data == null ? new byte[0] : data, type == null ? null : okhttp3.MediaType.parse(type)) : null;
        if (method.equals("GET") || method.equals("HEAD")) body = null;
        int timeout = m.optInt("timeout");
        OkHttpClient client = http.newBuilder()
                .callTimeout(timeout, TimeUnit.MILLISECONDS)
                // weiterleitungen nur innerhalb der erlaubten adressen
                .addNetworkInterceptor(chain -> {
                    if (!allowed(chain.request().url())) throw new IOException("host nicht erlaubt");
                    return chain.proceed(chain.request());
                })
                .build();
        try {
            b.method(method, body);
        } catch (IllegalArgumentException e) {
            done.accept(out.put("error", String.valueOf(e.getMessage())));
            return;
        }
        client.newCall(b.build()).enqueue(new Callback() {
            @Override
            public void onFailure(Call call, IOException e) {
                try {
                    boolean late = e instanceof java.io.InterruptedIOException;
                    done.accept(late ? out.put("timeout", true) : out.put("error", String.valueOf(e.getMessage())));
                } catch (JSONException ignored) {
                }
            }

            @Override
            public void onResponse(Call call, Response r) {
                try (r) {
                    out.put("status", r.code()).put("statusText", r.message()).put("finalUrl", r.request().url().toString())
                            .put("responseHeaders", r.headers().toString()).put("responseText", r.body().string());
                    done.accept(out);
                } catch (IOException e) {
                    onFailure(call, e);
                } catch (JSONException ignored) {
                }
            }
        });
    }
}
