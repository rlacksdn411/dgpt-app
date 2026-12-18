package kr.dgpt.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.ProxyFileDescriptorCallback;
import android.os.storage.StorageManager;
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
    static void revokeCaptures(Context context) {
        File[] files = dir(context).listFiles();
        if (files == null) return;
        for (File f : files) {
            try {
                Uri uri = Uri.parse("content://" + AUTHORITY + "/" + f.getName());
                context.revokeUriPermission(uri,
                    android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION
                    | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (Exception ignored) {}
            f.delete();
        }
    }
    static Uri next(Context context) {
        revokeCaptures(context);
        String name = "photo-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.ROOT)
            .format(new java.util.Date()) + ".jpg";
        return Uri.parse("content://" + AUTHORITY + "/" + name);
    }
    static long size(Context context, Uri uri) {
        return file(context, uri).length();
    }
    private static File file(Context context, Uri uri) {
        java.util.List<String> path = uri.getPathSegments();
        String name = uri.getLastPathSegment();
        if (path.size() != 1 || name == null || !name.matches("photo-[0-9-]+\\.jpg")) throw new SecurityException();
        return new File(dir(context), name);
    }

    // A seekable, read-only document for external viewers. Never write it to disk.
    // ProxyFileDescriptorCallback must run on a non-main HandlerThread to avoid UI stalls/ANR.
    private static Handler ioHandler;
    private static synchronized Handler docHandler() {
        if (ioHandler == null) {
            HandlerThread t = new HandlerThread("dgpt-doc");
            t.start();
            ioHandler = new Handler(t.getLooper());
        }
        return ioHandler;
    }
    private static Uri current;
    private static byte[] document;
    private static long expires;
    static synchronized void clearDoc(Context context) {
        if (current == null) return;
        Uri old = current;
        current = null;
        document = null;
        try { context.revokeUriPermission(old, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION); }
        catch (Exception ignored) {}
    }
    private static synchronized byte[] readDoc(Uri uri) throws FileNotFoundException {
        if (!uri.equals(current) || android.os.SystemClock.elapsedRealtime() >= expires)
            throw new FileNotFoundException();
        return document;
    }
    static boolean safe(String name) {
        return name != null && !name.isEmpty() && name.length() <= 120 && !name.startsWith(".")
            && !name.contains("/") && !name.contains("\\") && name.matches(".*\\.(docx|pptx|xlsx|md|txt)");
    }
    static synchronized Uri saveDoc(Context context, String name, byte[] bytes) throws java.io.IOException {
        if (!safe(name) || bytes.length > 12*1024*1024) throw new java.io.IOException();
        clearDoc(context);
        Context app = context.getApplicationContext();
        Uri uri = new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath("doc")
            .appendPath(java.util.UUID.randomUUID().toString()).appendPath(name).build();
        current = uri;
        document = bytes;
        long lifetime = 5 * 60_000L;
        expires = android.os.SystemClock.elapsedRealtime() + lifetime;
        docHandler().postDelayed(() -> {
            synchronized (CaptureProvider.class) {
                if (uri.equals(current)) clearDoc(app);
            }
        }, lifetime);
        return uri;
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

    @Override public boolean onCreate() {
        // Clean up plaintext left by earlier releases on upgrade.
        File old = new File(getContext().getCacheDir(), "docs");
        File[] files = old.listFiles();
        if (files != null) for (File f : files) f.delete();
        old.delete();
        return true;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (uri.getPathSegments().size() == 3) {
            if (!"r".equals(mode)) throw new SecurityException();
            readDoc(uri);
            try {
                return getContext().getSystemService(StorageManager.class).openProxyFileDescriptor(
                    ParcelFileDescriptor.MODE_READ_ONLY, new ProxyFileDescriptorCallback() {
                        @Override public long onGetSize() throws android.system.ErrnoException {
                            return data().length;
                        }
                        private byte[] data() throws android.system.ErrnoException {
                            try { return readDoc(uri); }
                            catch (FileNotFoundException e) {
                                throw new android.system.ErrnoException("read", android.system.OsConstants.ENOENT);
                            }
                        }
                        @Override public int onRead(long offset, int size, byte[] dest) throws android.system.ErrnoException {
                            byte[] bytes = data();
                            if (offset < 0 || offset >= bytes.length) return 0;
                            int n = Math.min(size, bytes.length - (int)offset);
                            System.arraycopy(bytes, (int)offset, dest, 0, n);
                            return n;
                        }
                        @Override public void onRelease() {}
                    }, docHandler());
            } catch (java.io.IOException e) { throw new FileNotFoundException(); }
        }
        File f = file(getContext(), uri);
        int flags;
        if ("r".equals(mode)) {
            flags = ParcelFileDescriptor.MODE_READ_ONLY;
        } else if ("w".equals(mode) || "wt".equals(mode) || "rw".equals(mode) || "rwt".equals(mode)) {
            flags = ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE;
        } else {
            throw new SecurityException();
        }
        return ParcelFileDescriptor.open(f, flags);
    }
    @Override public String getType(Uri uri) { return type(uri.getLastPathSegment() == null ? "" : uri.getLastPathSegment()); }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        if (uri.getPathSegments().size() == 3) {
            try { c.addRow(new Object[]{uri.getLastPathSegment(), readDoc(uri).length}); }
            catch (FileNotFoundException ignored) {}
        } else {
            File f = file(getContext(), uri);
            c.addRow(new Object[]{f.getName(), f.length()});
        }
        return c;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String selection, String[] args) { return 0; }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
