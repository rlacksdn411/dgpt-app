package kr.dgpt.mobile;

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

// Lets the camera app write one photo into the app's cache, and lets a viewer app read
// a file DGPT made (like androidx FileProvider, without the library). Not exported: the
// other app gets access only through the URI permission granted with the intent.
public final class CaptureProvider extends ContentProvider {
    static final String AUTHORITY = "kr.dgpt.mobile.capture";

    static File dir(Context context) {
        File dir = new File(context.getCacheDir(), "capture");
        dir.mkdirs();
        return dir;
    }
    static Uri next(Context context) {
        File[] old = dir(context).listFiles();
        if (old != null) for (File f : old) f.delete();
        String name = "photo-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.ROOT)
            .format(new java.util.Date()) + ".jpg";
        return Uri.parse("content://" + AUTHORITY + "/" + name);
    }
    static long size(Context context, Uri uri) {
        return file(context, uri).length();
    }
    private static File file(Context context, Uri uri) {
        java.util.List<String> path = uri.getPathSegments();
        if (path.size() == 2 && path.get(0).equals("doc")) {
            String name = path.get(1);
            if (!safe(name)) throw new SecurityException();
            return new File(docs(context), name);
        }
        String name = uri.getLastPathSegment();
        if (path.size() != 1 || name == null || !name.matches("photo-[0-9-]+\\.jpg")) throw new SecurityException();
        return new File(dir(context), name);
    }

    // Made files: only the latest one is kept.
    static File docs(Context context) {
        File dir = new File(context.getCacheDir(), "docs");
        dir.mkdirs();
        return dir;
    }
    static boolean safe(String name) {
        return name != null && !name.isEmpty() && name.length() <= 120 && !name.startsWith(".")
            && !name.contains("/") && !name.contains("\\") && name.matches(".*\\.(docx|pptx|xlsx|md|txt)");
    }
    static Uri saveDoc(Context context, String name, byte[] bytes) throws java.io.IOException {
        if (!safe(name)) throw new java.io.IOException();
        File[] old = docs(context).listFiles();
        if (old != null) for (File f : old) f.delete();
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(new File(docs(context), name))) {
            out.write(bytes);
        }
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath("doc").appendPath(name).build();
    }
    private static String type(String name) {
        String o = "application/vnd.openxmlformats-officedocument.";
        if (name.endsWith(".docx")) return o + "wordprocessingml.document";
        if (name.endsWith(".pptx")) return o + "presentationml.presentation";
        if (name.endsWith(".xlsx")) return o + "spreadsheetml.sheet";
        if (name.endsWith(".md")) return "text/markdown";
        if (name.endsWith(".txt")) return "text/plain";
        return "image/jpeg";
    }

    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File f = file(getContext(), uri);
        if (mode.contains("w") && uri.getPathSegments().size() != 1) throw new SecurityException();
        int flags = mode.contains("w")
            ? ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE
            : ParcelFileDescriptor.MODE_READ_ONLY;
        return ParcelFileDescriptor.open(f, flags);
    }
    @Override public String getType(Uri uri) { return type(uri.getLastPathSegment() == null ? "" : uri.getLastPathSegment()); }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        File f = file(getContext(), uri);
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        c.addRow(new Object[]{f.getName(), f.length()});
        return c;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String selection, String[] args) { return 0; }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
