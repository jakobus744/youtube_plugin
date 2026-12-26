package io.github.jakobus744.ytx;

import android.content.Context;
import android.net.Uri;
import android.util.Log;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// werte des userscripts (gm_setValue), je schluessel eine datei mit json
final class Store {
    private static Store instance;

    private final File dir;
    private final Map<String, String> values = new ConcurrentHashMap<>();
    private final ExecutorService disk = Executors.newSingleThreadExecutor();

    static synchronized Store get(Context c) {
        if (instance == null) instance = new Store(c.getApplicationContext());
        return instance;
    }

    private Store(Context c) {
        dir = new File(c.getFilesDir(), "values");
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.getName().endsWith(".tmp")) continue;
                try {
                    values.put(Uri.decode(f.getName()), new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
                } catch (IOException e) {
                    Log.e("ytx", "wert nicht lesbar", e);
                }
            }
        }
    }

    String all() {
        StringBuilder b = new StringBuilder("{");
        for (Map.Entry<String, String> e : values.entrySet()) {
            if (b.length() > 1) b.append(',');
            b.append(JSONObject.quote(e.getKey())).append(':').append(e.getValue());
        }
        return b.append('}').toString();
    }

    // json null loescht den wert
    void set(String key, String json) {
        if (json == null) values.remove(key);
        else values.put(key, json);
        disk.execute(() -> write(key));
    }

    private void write(String key) {
        File f = new File(dir, Uri.encode(key));
        String json = values.get(key);
        try {
            if (json == null) {
                Files.deleteIfExists(f.toPath());
                return;
            }
            dir.mkdirs();
            File tmp = new File(f.getPath() + ".tmp");
            Files.write(tmp.toPath(), json.getBytes(StandardCharsets.UTF_8));
            Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            Log.e("ytx", "wert nicht gespeichert", e);
        }
    }
}
