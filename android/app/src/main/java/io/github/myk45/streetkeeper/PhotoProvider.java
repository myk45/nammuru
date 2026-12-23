package io.github.myk45.streetkeeper;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Lends single photos from the cache to the camera and messaging apps. Not exported; access is granted per photo. */
public class PhotoProvider extends ContentProvider {
    static final String AUTHORITY = "io.github.myk45.streetkeeper.photos";

    static File file(Context c, String name) {
        File d = new File(c.getCacheDir(), "photos");
        d.mkdirs();
        return new File(d, name);
    }
    /** Deletes photos whose name starts with prefix and that are older than age, in milliseconds. Camera originals can hold a GPS position. */
    static void clear(Context c, String prefix, long age) {
        File[] all = file(c, "x").getParentFile().listFiles();
        if (all == null) return;
        for (File f : all) if (f.getName().startsWith(prefix) && System.currentTimeMillis() - f.lastModified() >= age) f.delete();
    }
    static Uri uri(String name) { return Uri.parse("content://" + AUTHORITY + "/" + name); }

    private File at(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || !n.matches("[a-z0-9-]+\\.jpg")) throw new FileNotFoundException();
        return file(getContext(), n);
    }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(at(u), ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri u, String[] cols, String s, String[] a, String o) {
        if (cols == null) cols = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor m = new MatrixCursor(cols);
        try {
            File f = at(u);
            Object[] row = new Object[cols.length];
            for (int i = 0; i < cols.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(cols[i]) ? f.getName() : OpenableColumns.SIZE.equals(cols[i]) ? f.length() : null;
            m.addRow(row);
        } catch (FileNotFoundException e) { /* empty cursor */ }
        return m;
    }
    @Override public String getType(Uri u) { return "image/jpeg"; }
    @Override public boolean onCreate() { return true; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
