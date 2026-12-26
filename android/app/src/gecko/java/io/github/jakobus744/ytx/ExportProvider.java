package io.github.jakobus744.ytx;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

// gibt werte und verlauf an die chrome variante von ytx weiter, nur lesen
public class ExportProvider extends ContentProvider {
    private static final String NAMES = "values|idb-(m|www|music)\\.youtube\\.com";

    private static File file(Context c, String name) throws FileNotFoundException {
        if (name == null || !name.matches(NAMES)) throw new FileNotFoundException("unbekannt");
        return new File(new File(c.getFilesDir(), "export"), name + ".json");
    }

    static synchronized void save(Context c, String name, String json) {
        try {
            File f = file(c, name);
            f.getParentFile().mkdirs();
            File tmp = new File(f.getPath() + ".tmp");
            Files.write(tmp.toPath(), json.getBytes(StandardCharsets.UTF_8));
            Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
            Log.i("ytx", "export " + name + " " + f.length() + " bytes");
        } catch (IOException e) {
            Log.e("ytx", "export " + name, e);
        }
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("nur lesen");
        return ParcelFileDescriptor.open(file(getContext(), uri.getLastPathSegment()), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        return null;
    }

    @Override
    public String getType(Uri u) {
        return "application/json";
    }

    @Override
    public Uri insert(Uri u, ContentValues v) {
        return null;
    }

    @Override
    public int delete(Uri u, String s, String[] a) {
        return 0;
    }

    @Override
    public int update(Uri u, ContentValues v, String s, String[] a) {
        return 0;
    }
}
