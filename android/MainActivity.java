package kr.dgpt.mobile;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.res.Configuration;
import android.database.Cursor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.View;
import android.widget.FrameLayout;
import android.webkit.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String GATEWAY = "https://gpt-gw.daegu.ac.kr/v1/";
    private static final String REPO = "rlacksdn411/dgpt-app";
    private static final String RELEASES_API = "https://api.github.com/repos/" + REPO + "/releases/latest";
    private static final String RELEASES_PAGE = "https://github.com/" + REPO + "/releases/";
    private WebView web;
    private ValueCallback<Uri[]> selection;
    private final ConcurrentHashMap<String,HttpsURLConnection> calls = new ConcurrentHashMap<>();
    private Uri capture;
    private Intent shared;
    private TextToSpeech tts;
    private boolean ttsReady, usingNetwork;
    // Document export: the off-screen page being printed, and a file waiting for its place.
    private WebView printView;
    // App language chosen in the page (ko, en, zh, ja, vi), for the screens Android draws.
    private String lang() { return getSharedPreferences("lang", MODE_PRIVATE).getString("lang", "ko"); }
    private java.util.Locale langLocale() {
        switch (lang()) {
            case "en": return java.util.Locale.US;
            case "zh": return java.util.Locale.SIMPLIFIED_CHINESE;
            case "ja": return java.util.Locale.JAPAN;
            case "vi": return new java.util.Locale("vi", "VN");
            default: return java.util.Locale.KOREA;
        }
    }
    // Native text: locked screen, unlock prompt, voice prompt, voice preview, share title.
    private static final String[] KEYS = {"locked", "unlock", "unlockTitle", "unlockHint", "unlockHintOld", "speak", "preview", "export"};
    private static final java.util.Map<String, String[]> TEXT = new java.util.HashMap<>();
    static {
        TEXT.put("ko", new String[]{"DGPT가 잠겨 있어요", "잠금 해제", "DGPT 잠금 해제", "지문, 얼굴 또는 화면 잠금으로 확인해 주세요", "화면 잠금으로 확인해 주세요", "말씀하세요", "안녕하세요. DGPT가 답변을 이 목소리로 읽어 드릴게요.", "대화 내보내기"});
        TEXT.put("en", new String[]{"DGPT is locked", "Unlock", "Unlock DGPT", "Use your fingerprint, face or screen lock", "Use your screen lock", "Speak now", "Hi. This is how DGPT will sound reading your answers.", "Export chat"});
        TEXT.put("zh", new String[]{"DGPT 已锁定", "解锁", "解锁 DGPT", "请使用指纹、面容或屏幕锁验证", "请使用屏幕锁验证", "请说话", "你好。DGPT 会用这个声音为你朗读回答。", "导出对话"});
        TEXT.put("ja", new String[]{"DGPT はロックされています", "ロックを解除", "DGPT のロックを解除", "指紋、顔認証、または画面ロックで確認してください", "画面ロックで確認してください", "お話しください", "こんにちは。DGPT はこの声で回答を読み上げます。", "チャットをエクスポート"});
        TEXT.put("vi", new String[]{"DGPT đang bị khóa", "Mở khóa", "Mở khóa DGPT", "Xác minh bằng vân tay, khuôn mặt hoặc khóa màn hình", "Xác minh bằng khóa màn hình", "Hãy nói", "Xin chào. DGPT sẽ đọc câu trả lời bằng giọng này.", "Xuất đoạn chat"});
    }
    private String tr(String key) {
        String[] row = TEXT.containsKey(lang()) ? TEXT.get(lang()) : TEXT.get("ko");
        for (int i = 0; i < KEYS.length; i++) if (KEYS[i].equals(key)) return row[i];
        return key;
    }
    private byte[] pendingSave;
    private String lastText;
    private final java.util.List<Runnable> ttsWaiting = new java.util.ArrayList<>();
    private boolean dark;
    private FrameLayout frame;
    // Same color as the page background in each theme (style.css).
    private static final int DARK_BG = 0xff16181d;
    // The API key lives only here, in Java. The page gets a placeholder (NATIVE_KEY) and
    // Java puts the real key into the request, so page code can never read it.
    static final String NATIVE_KEY = "__android_keystore__";
    private volatile String apiKey = "";
    // App lock: cover the page until the user passes the phone's biometric/PIN check.
    private View cover;
    private boolean locked, away;
    private long hiddenAt;
    private Runnable afterAuth, authFailed;
    // Background inference & completion notification state.
    private volatile boolean foreground = true, inferring;
    private volatile String inferringTitle = "";
    private String pendingOpenChat;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        // Start in the theme the page used last time, so a dark app never flashes white.
        SharedPreferences look = getSharedPreferences("theme", MODE_PRIVATE);
        dark = look.getBoolean("system", true) ? night() : look.getBoolean("dark", false);
        web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        accept(getIntent());
        // Resize the WebView itself. Padding a WebView leaves its CSS viewport
        // behind the IME when Android draws the window edge-to-edge.
        frame = new FrameLayout(this);
        frame.addView(web, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        cover = coverView();
        cover.setVisibility(View.GONE);
        frame.addView(cover, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        setContentView(frame);
        bars();
        clearCaptures();
        if (lockOn()) lock();
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String path = url.getPath();
                if (url.toString().startsWith(ORIGIN + "/") && path != null && !path.contains("..")) {
                    if (path.equals("/")) path = "/index.html";
                    String mime = path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript" : path.endsWith(".css") ? "text/css" :
                        path.endsWith(".svg") ? "image/svg+xml" : path.endsWith(".webp") ? "image/webp" :
                        path.endsWith(".png") ? "image/png" : path.endsWith(".woff2") ? "font/woff2" :
                        path.endsWith(".webmanifest") ? "application/manifest+json" :
                        path.endsWith(".bcmap") ? "application/octet-stream" : "text/html";
                    try {
                        return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                            getAssets().open(path.substring(1)));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",null,null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (request.hasGesture() && "https".equals(url.getScheme())) {
                    away = true;
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); } catch (Exception ignored) {}
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (selection != null) selection.onReceiveValue(null);
                selection = cb;
                boolean many = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                String[] types = params.getAcceptTypes();
                boolean images = types.length > 0;
                for (String t : types) if (!t.startsWith("image/")) images = false;
                Intent pick;
                capture = null;
                if (params.isCaptureEnabled()) {
                    // The camera app writes the full-size photo into our cache through CaptureProvider.
                    capture = CaptureProvider.next(MainActivity.this);
                    pick = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, capture)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    pick.setClipData(ClipData.newRawUri("", capture));
                } else if (images && android.os.Build.VERSION.SDK_INT >= 33) {
                    pick = new Intent(MediaStore.ACTION_PICK_IMAGES);
                    if (many) pick.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(10, MediaStore.getPickImagesMaxLimit()));
                } else if (images) {
                    pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
                } else {
                    pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
                }
                away = true;
                try { startActivityForResult(pick, 1); }
                catch (Exception e) { selection = null; capture = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "DGPTNative");
        web.loadUrl(ORIGIN + "/");
    }

    // Android's Geocoder resolves the approximate fix. Only the place names
    // and country code are exposed to the page. Never track in the background.
    private int locationGeneration;
    private Runnable releaseLocation;
    private void cancelPlace() {
        locationGeneration++;
        if (releaseLocation != null) {
            releaseLocation.run();
            releaseLocation = null;
        }
    }
    private void findPlace() {
        final int token = locationGeneration;
        try {
            android.location.LocationManager lm = getSystemService(android.location.LocationManager.class);
            if (lm == null || !android.location.Geocoder.isPresent()) { located(token, null); return; }
            String provider = null;
            android.location.Location best = null;
            for (String p : new String[]{"fused", android.location.LocationManager.NETWORK_PROVIDER}) {
                try {
                    if (!lm.isProviderEnabled(p)) continue;
                    if (provider == null) provider = p;
                    android.location.Location l = lm.getLastKnownLocation(p);
                    if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
                } catch (Exception ignored) {}
            }
            if (best != null && System.currentTimeMillis() - best.getTime() < 15 * 60_000) {
                geocode(token, best);
                return;
            }
            if (provider == null) { located(token, null); return; }
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.os.CancellationSignal signal = new android.os.CancellationSignal();
                releaseLocation = signal::cancel;
                lm.getCurrentLocation(provider, signal, getMainExecutor(), l -> {
                    if (l == null) located(token, null); else geocode(token, l);
                });
            } else {
                android.location.LocationListener listener = new android.location.LocationListener() {
                    @Override public void onLocationChanged(android.location.Location l) { geocode(token, l); }
                    @Override public void onStatusChanged(String p, int status, Bundle b) {}
                    @Override public void onProviderEnabled(String p) {}
                    @Override public void onProviderDisabled(String p) { located(token, null); }
                };
                releaseLocation = () -> { try { lm.removeUpdates(listener); } catch (Exception ignored) {} };
                lm.requestSingleUpdate(provider, listener, android.os.Looper.getMainLooper());
            }
        } catch (Exception e) { located(token, null); }
    }
    private void geocode(int token, android.location.Location l) {
        if (token != locationGeneration) return;
        new Thread(() -> {
            try {
                java.util.List<android.location.Address> rows = new android.location.Geocoder(this, langLocale())
                    .getFromLocation(l.getLatitude(), l.getLongitude(), 1);
                if (rows == null || rows.isEmpty()) { located(token, null); return; }
                android.location.Address a = rows.get(0);
                String city = a.getLocality();
                if (city == null) city = a.getSubAdminArea();
                if (city == null) city = a.getAdminArea();
                if (city == null) { located(token, null); return; }
                located(token, new JSONObject().put("city", city).put("region", a.getAdminArea())
                    .put("country", a.getCountryCode()).toString());
            } catch (Exception e) { located(token, null); }
        }).start();
    }
    private void located(int token, String json) {
        runOnUiThread(() -> {
            if (token != locationGeneration || isDestroyed()) return;
            cancelPlace();
            String js = "window.dgptLocated && dgptLocated(" + (json == null ? "null" : JSONObject.quote(json)) + ")";
            web.evaluateJavascript(js, null);
        });
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == 7) {
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) findPlace();
            else located(locationGeneration, null);
            return;
        }
        if (code == 8 || code == 9) {
            boolean granted = results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            SharedPreferences.Editor ed = getSharedPreferences("notify", MODE_PRIVATE).edit().putBoolean("asked", true);
            if (code == 8) ed.putBoolean("on", granted);
            ed.apply();
            if (granted) InferenceService.ensureChannels(this);
            boolean active = granted && notifyPref();
            if (web != null && !isDestroyed()) {
                if (code == 8) web.evaluateJavascript("window.dgptNotify && dgptNotify(" + granted + "," + active + ",false)", null);
                else web.evaluateJavascript("window.dgptNotify && dgptNotify(true," + active + ",true)", null);
            }
        }
    }
    // Hands a phone action to the app that does it (clock, calendar, maps).
    private boolean launch(Intent i) {
        try {
            away = true;
            startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (Exception e) {
            away = false;
            return false;
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code,result,data);
        if (code == 4) {
            byte[] bytes = pendingSave;
            pendingSave = null;
            String state = "cancel";
            if (result == RESULT_OK && data != null && data.getData() != null && bytes != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    out.write(bytes);
                    state = "ok";
                } catch (Exception e) { state = "fail"; }
            }
            web.evaluateJavascript("window.dgptSaved && dgptSaved('" + state + "')", null);
            return;
        }
        if (code == 3) {
            if (result == RESULT_OK) authOk(); else authNo();
            return;
        }
        if (code == 2) {
            java.util.ArrayList<String> said = result == RESULT_OK && data != null
                ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
            String text = said == null || said.isEmpty() ? null : said.get(0);
            web.evaluateJavascript("window.dgptVoice && dgptVoice(" + (text == null ? "null" : JSONObject.quote(text)) + ")", null);
            return;
        }
        if (code == 1 && selection != null) {
            java.util.ArrayList<Uri> uris = new java.util.ArrayList<>();
            if (capture != null) {
                if (result == RESULT_OK && CaptureProvider.size(this, capture) > 0) uris.add(capture);
                capture = null;
            } else if (result == RESULT_OK && data != null) {
                android.content.ClipData clip = data.getClipData();
                if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
                else if (data.getData() != null) uris.add(data.getData());
            }
            uris.removeIf(u -> u == null || !"content".equals(u.getScheme()));
            selection.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
            selection = null;
        }
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        accept(intent);
        if (shared != null) web.evaluateJavascript("window.dgptShared && dgptShared()", null);
        if (pendingOpenChat != null && web != null && !isDestroyed()) {
            String cid = pendingOpenChat;
            pendingOpenChat = null;
            web.evaluateJavascript("window.dgptOpenChat && dgptOpenChat(" + JSONObject.quote(cid) + ")", null);
        }
    }
    // Text, photos and PDFs shared from other apps wait here until the page takes them.
    private void accept(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action) || Intent.ACTION_SEND_MULTIPLE.equals(action)) shared = intent;
        String cid = intent.getStringExtra(InferenceService.EXTRA_CHAT_ID);
        if (cid != null && !cid.isEmpty()) pendingOpenChat = cid;
    }
    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (web != null) web.evaluateJavascript("window.dgptTheme && dgptTheme()", null);
    }
    private boolean night() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }
    // Everything around the page takes the theme color: the window (seen while the
    // keyboard slides in), the frame behind the status and navigation bars (Android 15
    // draws edge-to-edge and ignores bar colors), and the bar icons.
    private void bars() {
        int color = dark ? DARK_BG : Color.WHITE;
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(color));
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        if (frame != null) frame.setBackgroundColor(color);
        if (web != null) web.setBackgroundColor(color);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController bars = getWindow().getInsetsController();
            int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (bars != null) bars.setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(dark ? 0 :
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }
    private boolean lockOn() { return getSharedPreferences("lock", MODE_PRIVATE).getBoolean("on", false); }
    private boolean notifyPref() { return getSharedPreferences("notify", MODE_PRIVATE).getBoolean("on", true); }
    private boolean canNotify() {
        android.app.NotificationManager nm = getSystemService(android.app.NotificationManager.class);
        if (nm != null && !nm.areNotificationsEnabled()) return false;
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            return checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }
    private boolean secure() {
        android.app.KeyguardManager km = getSystemService(android.app.KeyguardManager.class);
        return km != null && km.isDeviceSecure();
    }
    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        InferenceService.stop(this);
        InferenceService.cancelDone(this);
        if (web != null && !isDestroyed()) {
            web.evaluateJavascript("window.dgptNotify && dgptNotify(true," + (notifyPref() && canNotify()) + ",true)", null);
        }
    }
    @Override protected void onPause() {
        foreground = false;
        if (inferring) InferenceService.start(this, lockOn() ? "" : inferringTitle);
        super.onPause();
    }
    @Override protected void onStop() {
        foreground = false;
        super.onStop();
        hiddenAt = android.os.SystemClock.elapsedRealtime();
    }
    @Override protected void onStart() {
        super.onStart();
        long gone = hiddenAt == 0 ? 0 : android.os.SystemClock.elapsedRealtime() - hiddenAt;
        // Coming back from our own camera/file/share screen does not lock, unless it took long.
        boolean ours = away && gone < 10 * 60_000;
        away = false;
        if (lockOn() && !locked && hiddenAt != 0 && gone >= 60_000 && !ours) lock();
    }
    private View coverView() {
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setGravity(android.view.Gravity.CENTER);
        box.setClickable(true);
        box.setFocusable(true);
        float dp = getResources().getDisplayMetrics().density;
        android.widget.ImageView icon = new android.widget.ImageView(this);
        icon.setImageResource(getApplicationInfo().icon);
        box.addView(icon, new android.widget.LinearLayout.LayoutParams((int)(72*dp), (int)(72*dp)));
        android.widget.TextView text = new android.widget.TextView(this);
        text.setText(tr("locked"));
        text.setTextSize(18);
        text.setPadding(0, (int)(18*dp), 0, (int)(22*dp));
        text.setTag("text");
        box.addView(text);
        android.widget.Button open = new android.widget.Button(this);
        open.setText(tr("unlock"));
        open.setTag("unlock");
        open.setOnClickListener(v -> authenticate(null, null));
        box.addView(open);
        return box;
    }
    private void lock() {
        // Without a phone screen lock there is nothing to check against; never lock the user out.
        if (!secure()) return;
        locked = true;
        paintCover();
        cover.setVisibility(View.VISIBLE);
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        cover.post(() -> authenticate(null, null));
    }
    private void paintCover() {
        cover.setBackgroundColor(dark ? DARK_BG : Color.WHITE);
        ((android.widget.TextView)cover.findViewWithTag("text")).setTextColor(dark ? 0xffe6e9ef : 0xff1c2537);
    }
    private void unlock() {
        locked = false;
        cover.setVisibility(View.GONE);
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
    }
    // Fingerprint/face or the phone's PIN, pattern or password.
    private void authenticate(Runnable ok, Runnable no) {
        afterAuth = ok;
        authFailed = no;
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            android.hardware.biometrics.BiometricPrompt.Builder b = new android.hardware.biometrics.BiometricPrompt.Builder(this)
                .setTitle(tr("unlockTitle")).setSubtitle(tr("unlockHint"));
            if (android.os.Build.VERSION.SDK_INT >= 30)
                b.setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
                    | android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL);
            else b.setDeviceCredentialAllowed(true);
            try {
                b.build().authenticate(new android.os.CancellationSignal(), getMainExecutor(),
                    new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                        @Override public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult r) { authOk(); }
                        @Override public void onAuthenticationError(int code, CharSequence msg) { authNo(); }
                    });
            } catch (Exception e) { authNo(); }
        } else {
            android.app.KeyguardManager km = getSystemService(android.app.KeyguardManager.class);
            Intent i = km == null ? null : km.createConfirmDeviceCredentialIntent(tr("unlockTitle"), tr("unlockHintOld"));
            if (i == null) { authNo(); return; }
            away = true;
            startActivityForResult(i, 3);
        }
    }
    private void authOk() {
        Runnable ok = afterAuth;
        afterAuth = authFailed = null;
        if (ok != null) ok.run(); else unlock();
    }
    private void authNo() {
        Runnable no = authFailed;
        afterAuth = authFailed = null;
        if (no != null) no.run();
    }
    private void clearCaptures() {
        File[] files = CaptureProvider.dir(this).listFiles();
        if (files != null) for (File f : files) f.delete();
    }
    @Override public void onBackPressed() {
        if (locked) { moveTaskToBack(true); return; }
        web.evaluateJavascript("if(window.dgptBack)dgptBack();else DGPTNative.background()", null);
    }
    @Override protected void onDestroy() {
        cancelPlace();
        InferenceService.stop(this);
        for (String id : calls.keySet()) new Bridge().cancel(id);
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    public final class Bridge {
        private static final String ALIAS = "dgpt-gateway";
        private SecretKey secret() throws Exception {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if (store.containsAlias(ALIAS)) return (SecretKey)store.getKey(ALIAS,null);
            KeyGenerator gen = KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            return gen.generateKey();
        }
        @JavascriptInterface public String getConfig() {
            SharedPreferences p = getSharedPreferences("gateway",MODE_PRIVATE);
            if (!p.contains("data")) return "";
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128, Base64.decode(p.getString("iv",""),0)));
                JSONObject config = new JSONObject(new String(cipher.doFinal(Base64.decode(p.getString("data",""),0)),StandardCharsets.UTF_8));
                String key = config.optString("key", "");
                if (!key.isEmpty() && !NATIVE_KEY.equals(key)) {
                    apiKey = key;
                    config.put("key", NATIVE_KEY);
                }
                return config.toString();
            } catch (Exception e) { return ""; }
        }
        // Takes the key the user typed; from then on the page only uses NATIVE_KEY.
        @JavascriptInterface public boolean setKey(String key) {
            if (!key.isEmpty() && !key.matches("[\\x21-\\x7e]+")) return false;
            apiKey = key;
            return true;
        }
        @JavascriptInterface public boolean setConfig(String config) {
            SharedPreferences.Editor edit = getSharedPreferences("gateway",MODE_PRIVATE).edit().clear();
            if (config.isEmpty()) return edit.commit();
            try {
                JSONObject json = new JSONObject(config);
                if (apiKey.isEmpty()) return false;
                json.put("key", apiKey);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE,secret());
                byte[] body = cipher.doFinal(json.toString().getBytes(StandardCharsets.UTF_8));
                return edit.putString("iv",Base64.encodeToString(cipher.getIV(),2))
                    .putString("data",Base64.encodeToString(body,2)).commit();
            } catch (Exception e) { return false; }
        }
        // Wraps the random chat-history key with a separate Keystore key. The raw key
        // only exists in memory; storage keeps just the wrapped form.
        private SecretKey vaultKey() throws Exception {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if (store.containsAlias("dgpt-vault")) return (SecretKey)store.getKey("dgpt-vault",null);
            KeyGenerator gen = KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder("dgpt-vault", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
            return gen.generateKey();
        }
        @JavascriptInterface public String wrapKey(String raw) {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE,vaultKey());
                byte[] body = cipher.doFinal(Base64.decode(raw,2));
                return Base64.encodeToString(cipher.getIV(),2) + "." + Base64.encodeToString(body,2);
            } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public String unwrapKey(String wrapped) {
            try {
                String[] parts = wrapped.split("\\.");
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE,vaultKey(),new GCMParameterSpec(128, Base64.decode(parts[0],2)));
                return Base64.encodeToString(cipher.doFinal(Base64.decode(parts[1],2)),2);
            } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public void background() { runOnUiThread(()->moveTaskToBack(true)); }
        @JavascriptInterface public void cancel(String id) {
            HttpsURLConnection conn = calls.remove(id);
            if (conn != null) new Thread(conn::disconnect).start();
        }
        // Read-only public boards. Never route these requests through the authenticated AI client.
        @JavascriptInterface public void noticePage(String id, String path) {
            new Thread(() -> {
                try { deliver(id, 200, CampusHttp.read(path, id, calls)); }
                catch (Exception e) { deliver(id, 0, ""); }
            }).start();
        }
        @JavascriptInterface public void testMcp(String id, String address) {
            new Thread(() -> {
                try {
                    deliver(id, 200, McpTest.tools(address));
                } catch (McpTest.Failure e) { deliver(id, e.status, ""); }
                catch (Exception e) { deliver(id, 0, ""); }
            }).start();
        }
        // Public GitHub Releases check only; sends no API key, cookies or user data.
        @JavascriptInterface public void checkUpdate(String id) {
            new Thread(() -> {
                HttpsURLConnection conn = null;
                try {
                    conn = (HttpsURLConnection) new URL(RELEASES_API).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setUseCaches(false);
                    conn.setConnectTimeout(6000);
                    conn.setReadTimeout(8000);
                    conn.setRequestProperty("Accept", "application/vnd.github+json");
                    conn.setRequestProperty("User-Agent", "DGPT-Android/2.3");
                    int status = conn.getResponseCode();
                    if (status != 200) { deliver(id, status, ""); return; }
                    ByteArrayOutputStream result = new ByteArrayOutputStream();
                    try (InputStream in = conn.getInputStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            if (result.size() + n > 256 * 1024) throw new IOException();
                            result.write(buf, 0, n);
                        }
                    }
                    JSONObject raw = new JSONObject(result.toString("UTF-8"));
                    String tag = raw.optString("tag_name", "").trim();
                    String url = raw.optString("html_url", "").trim();
                    if (!url.startsWith(RELEASES_PAGE)) url = RELEASES_PAGE + "latest";
                    String notes = raw.optString("body", "").trim();
                    if (notes.length() > 800) notes = notes.substring(0, 800).trim() + "…";
                    JSONObject out = new JSONObject().put("tag", tag).put("url", url).put("notes", notes);
                    deliver(id, 200, out.toString());
                } catch (Exception e) { deliver(id, 0, ""); }
                finally { if (conn != null) conn.disconnect(); }
            }).start();
        }
        @JavascriptInterface public void post(String id, String url, String header, String value, String body) {
            fetch(id, url, header, value, body, false);
        }
        // Like post, but a text/event-stream answer is passed on line by line as it arrives.
        @JavascriptInterface public void stream(String id, String url, String header, String value, String body) {
            fetch(id, url, header, value, body, true);
        }
        private void fetch(String id, String url, String header, String value, String body, boolean live) {
            new Thread(() -> {
                HttpsURLConnection conn = null;
                try {
                    // The key is only ever sent to the school gateway, on its four API routes.
                    if (!"Authorization".equals(header)) throw new IOException();
                    if (!url.equals(GATEWAY + "models") && !url.equals(GATEWAY + "responses") &&
                        !url.equals(GATEWAY + "messages") && !url.equals(GATEWAY + "chat/completions")) throw new IOException();
                    URL target = new URL(url);
                    conn = (HttpsURLConnection)target.openConnection();
                    calls.put(id,conn);
                    conn.setInstanceFollowRedirects(false);
                    conn.setUseCaches(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(150000);
                    // The page sends a placeholder; the real key is added here.
                    String auth = value;
                    if (("Bearer " + NATIVE_KEY).equals(value)) {
                        if (apiKey.isEmpty()) { deliver(id, 401, ""); return; }
                        auth = "Bearer " + apiKey;
                    }
                    conn.setRequestProperty(header,auth);
                    if (!body.isEmpty()) {
                        conn.setRequestMethod("POST");
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Type","application/json");
                        if (url.endsWith("/messages")) conn.setRequestProperty("anthropic-version","2023-06-01");
                        try (OutputStream out=conn.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
                    }
                    int status = conn.getResponseCode();
                    ByteArrayOutputStream result = new ByteArrayOutputStream();
                    // Error bodies are kept too (capped), so the app can explain e.g. unsupported image input.
                    InputStream stream = status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream();
                    String type = conn.getContentType();
                    if (live && stream != null && status < 300 && type != null && type.contains("event-stream")) {
                        BufferedReader in = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
                        StringBuilder batch = new StringBuilder();
                        long last = System.currentTimeMillis(), total = 0;
                        String line;
                        try (BufferedReader reader = in) {
                            while ((line = reader.readLine()) != null) {
                                if (!calls.containsKey(id)) return;
                                total += line.length();
                                if (total > 8*1024*1024) throw new IOException();
                                batch.append(line).append('\n');
                                // Hand over about 20 times a second, not per token.
                                if (System.currentTimeMillis() - last > 50 && line.isEmpty()) {
                                    chunk(id, batch.toString());
                                    batch.setLength(0);
                                    last = System.currentTimeMillis();
                                }
                            }
                        }
                        if (batch.length() > 0) chunk(id, batch.toString());
                        deliver(id, status, "");
                        return;
                    }
                    if (stream != null) {
                        try (InputStream in = stream) {
                            byte[] chunk = new byte[8192];
                            int n;
                            while ((n=in.read(chunk)) != -1) {
                                if (result.size()+n > (status < 300 ? 8*1024*1024 : 65536)) {
                                    if (status < 300) throw new IOException();
                                    break;
                                }
                                result.write(chunk,0,n);
                            }
                        }
                    }
                    deliver(id,status,result.toString("UTF-8"));
                } catch (Exception e) { deliver(id,0,""); }
                finally { calls.remove(id); if(conn!=null) conn.disconnect(); }
            }).start();
        }
        private void chunk(String id, String lines) {
            String js = "window.dgptChunk && dgptChunk(" + JSONObject.quote(id) + "," + JSONObject.quote(lines) + ")";
            runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript(js,null);});
        }
        // Voice input through the system speech screen; needs no microphone permission.
        @JavascriptInterface public void listen() {
            runOnUiThread(() -> {
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, langLocale().toLanguageTag())
                    .putExtra(RecognizerIntent.EXTRA_PROMPT, tr("speak"));
                away = true;
                try { startActivityForResult(i, 2); }
                catch (Exception e) { web.evaluateJavascript("window.dgptVoice && dgptVoice(null)", null); }
            });
        }
        // Starts the phone's speech engine once; jobs wait until it is ready.
        private void withTts(Runnable job) {
            if (tts != null && ttsReady) { job.run(); return; }
            ttsWaiting.add(job);
            if (tts != null) return;
            tts = new TextToSpeech(MainActivity.this, status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (ttsReady) tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String u) {}
                    @Override public void onDone(String u) { if ("end".equals(u)) spoken(); }
                    @Override public void onError(String u) { runOnUiThread(() -> fellBack()); }
                });
                java.util.List<Runnable> jobs = new java.util.ArrayList<>(ttsWaiting);
                ttsWaiting.clear();
                for (Runnable r : jobs) r.run();
            });
        }
        // Installed voices for the app language, best first: higher quality, then online (neural) ones.
        private java.util.List<android.speech.tts.Voice> appVoices() {
            java.util.List<android.speech.tts.Voice> list = new java.util.ArrayList<>();
            java.util.Set<android.speech.tts.Voice> all = null;
            try { all = tts.getVoices(); } catch (Exception ignored) {}
            if (all != null) for (android.speech.tts.Voice v : all)
                if (langLocale().getLanguage().equals(v.getLocale().getLanguage())
                    && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) list.add(v);
            list.sort((x, y) -> x.getQuality() != y.getQuality() ? y.getQuality() - x.getQuality()
                : x.isNetworkConnectionRequired() != y.isNetworkConnectionRequired() ? (y.isNetworkConnectionRequired() ? 1 : -1)
                : x.getName().compareTo(y.getName()));
            return list;
        }
        private void applyVoice(String name, float rate, boolean localOnly) {
            android.speech.tts.Voice pick = null;
            for (android.speech.tts.Voice v : appVoices()) {
                if (localOnly && v.isNetworkConnectionRequired()) continue;
                if (pick == null) pick = v;
                if (v.getName().equals(name)) { pick = v; break; }
            }
            if (pick != null) tts.setVoice(pick); else tts.setLanguage(langLocale());
            tts.setSpeechRate(rate);
            usingNetwork = pick != null && pick.isNetworkConnectionRequired();
        }
        // An online voice failed (e.g. no internet): say it again with the best voice on the phone.
        private void fellBack() {
            if (!usingNetwork || lastText == null) { spoken(); return; }
            String text = lastText;
            lastText = null;
            applyVoice("", rate(), true);
            say(text);
        }
        private String voiceName() { return getSharedPreferences("voice", MODE_PRIVATE).getString("name", ""); }
        private float rate() { return getSharedPreferences("voice", MODE_PRIVATE).getFloat("rate", 1f); }
        @JavascriptInterface public void speak(String text) {
            runOnUiThread(() -> withTts(() -> {
                if (!ttsReady) { spoken(); return; }
                applyVoice(voiceName(), rate(), false);
                lastText = text;
                say(text);
            }));
        }
        @JavascriptInterface public void preview(String name, float rate) {
            runOnUiThread(() -> withTts(() -> {
                if (!ttsReady) { spoken(); return; }
                applyVoice(name, rate, false);
                lastText = tr("preview");
                say(lastText);
            }));
        }
        @JavascriptInterface public void setVoice(String name, float rate) {
            getSharedPreferences("voice", MODE_PRIVATE).edit().putString("name", name).putFloat("rate", rate).apply();
        }
        // Sends {voices:[{name,quality,network}], name, rate} to dgptVoices.
        @JavascriptInterface public void loadVoices() {
            runOnUiThread(() -> withTts(() -> {
                JSONObject out = new JSONObject();
                try {
                    JSONArray list = new JSONArray();
                    if (ttsReady) for (android.speech.tts.Voice v : appVoices())
                        list.put(new JSONObject().put("name", v.getName()).put("quality", v.getQuality())
                            .put("network", v.isNetworkConnectionRequired()));
                    out.put("voices", list).put("name", voiceName()).put("rate", (double) rate()).put("ready", ttsReady);
                } catch (Exception ignored) {}
                web.evaluateJavascript("window.dgptVoices && dgptVoices(" + JSONObject.quote(out.toString()) + ")", null);
            }));
        }
        @JavascriptInterface public void openVoiceSettings() {
            runOnUiThread(() -> {
                away = true;
                try { startActivity(new Intent("com.android.settings.TTS_SETTINGS")); }
                catch (Exception e) {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS)); } catch (Exception ignored) {}
                }
            });
        }
        private void say(String text) {
            tts.stop();
            int max = Math.max(200, TextToSpeech.getMaxSpeechInputLength() - 100);
            java.util.List<String> parts = new java.util.ArrayList<>();
            StringBuilder part = new StringBuilder();
            for (String s : text.split("(?<=[.!?。\\n])")) {
                if (part.length() + s.length() > max && part.length() > 0) { parts.add(part.toString()); part.setLength(0); }
                while (s.length() > max) { parts.add(s.substring(0, max)); s = s.substring(max); }
                part.append(s);
            }
            if (part.length() > 0) parts.add(part.toString());
            for (int i = 0; i < parts.size(); i++)
                tts.speak(parts.get(i), TextToSpeech.QUEUE_ADD, null, i == parts.size() - 1 ? "end" : "part" + i);
            if (parts.isEmpty()) spoken();
        }
        private void spoken() {
            runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("window.dgptSpoken && dgptSpoken()", null); });
        }
        @JavascriptInterface public void silence() {
            runOnUiThread(() -> { lastText = null; ttsWaiting.clear(); if (tts != null) tts.stop(); });
        }
        @JavascriptInterface public void share(String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                away = true;
                try { startActivity(Intent.createChooser(send, tr("export"))); } catch (Exception ignored) {}
            });
        }
        // Returns what another app shared, once: {text, files:[{name,type,data(base64)}]}.
        @JavascriptInterface public String takeShared() {
            Intent intent = shared;
            shared = null;
            if (intent == null) return "";
            try {
                JSONObject out = new JSONObject();
                CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (text != null) out.put("text", text.toString());
                java.util.ArrayList<Uri> uris = new java.util.ArrayList<>();
                if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
                    java.util.ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                    if (list != null) uris.addAll(list);
                } else {
                    Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                    if (one != null) uris.add(one);
                }
                JSONArray files = new JSONArray();
                long totalBytes = 0;
                for (Uri uri : uris) {
                    if (files.length() >= 10 || uri == null || !"content".equals(uri.getScheme())) continue;
                    String name = "shared";
                    try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                        if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
                    } catch (Exception ignored) {}
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    try (InputStream in = getContentResolver().openInputStream(uri)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while (in != null && (n = in.read(buf)) != -1) {
                            if (bytes.size() + n > 30*1024*1024 || totalBytes + bytes.size() + n > 32*1024*1024)
                                throw new IOException();
                            bytes.write(buf, 0, n);
                        }
                    } catch (Throwable e) { continue; }
                    totalBytes += bytes.size();
                    String type = getContentResolver().getType(uri);
                    files.put(new JSONObject().put("name", name).put("type", type == null ? "" : type)
                        .put("data", Base64.encodeToString(bytes.toByteArray(), 2)));
                }
                out.put("files", files);
                return out.toString();
            } catch (Throwable e) { return ""; }
        }
        @JavascriptInterface public boolean isNight() { return night(); }
        @JavascriptInterface public void setLanguage(String code) {
            if (!TEXT.containsKey(code)) return;
            getSharedPreferences("lang", MODE_PRIVATE).edit().putString("lang", code).apply();
            if (canNotify()) InferenceService.ensureChannels(MainActivity.this);
            runOnUiThread(() -> {
                if (cover == null) return;
                ((android.widget.TextView) cover.findViewWithTag("text")).setText(tr("locked"));
                ((android.widget.Button) cover.findViewWithTag("unlock")).setText(tr("unlock"));
            });
        }
        // Opens Android's print screen for an HTML report; "Save as PDF" makes the file.
        @JavascriptInterface public void printHtml(String title, String html) {
            runOnUiThread(() -> {
                WebView view = new WebView(MainActivity.this);
                WebSettings s = view.getSettings();
                s.setJavaScriptEnabled(false);
                s.setBlockNetworkLoads(true);
                s.setAllowFileAccess(false);
                s.setAllowContentAccess(false);
                view.setWebViewClient(new WebViewClient() {
                    private boolean sent;
                    @Override public void onPageFinished(WebView v, String url) {
                        if (sent) return;
                        sent = true;
                        android.print.PrintManager pm = getSystemService(android.print.PrintManager.class);
                        if (pm == null) return;
                        away = true;
                        pm.print(title, v.createPrintDocumentAdapter(title), new android.print.PrintAttributes.Builder()
                            .setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build());
                    }
                });
                printView = view;
                view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            });
        }
        // Lets the user pick where to save a file (CSV, Markdown) and writes it there.
        @JavascriptInterface public void saveFile(String name, String mime, String data) {
            byte[] bytes;
            try { bytes = Base64.decode(data, 2); }
            catch (Exception e) { web.post(() -> web.evaluateJavascript("window.dgptSaved && dgptSaved('fail')", null)); return; }
            runOnUiThread(() -> {
                pendingSave = bytes;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
                away = true;
                try { startActivityForResult(i, 4); }
                catch (Exception e) { pendingSave = null; web.evaluateJavascript("window.dgptSaved && dgptSaved('fail')", null); }
            });
        }
        // Opens a file DGPT made (Word, PowerPoint, Excel, text) in the app the phone uses
        // for it. False when no app can open it; the page then offers to save it instead.
        @JavascriptInterface public boolean openFile(String name, String mime, String data) {
            try {
                String clean = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ").trim();
                if (clean.length() > 120) {
                    int dot = clean.lastIndexOf('.');
                    clean = dot > 0 ? clean.substring(0, Math.min(100, dot)).trim() + clean.substring(dot)
                        : clean.substring(0, 120).trim();
                }
                Uri uri = CaptureProvider.saveDoc(MainActivity.this, clean, Base64.decode(data, 2));
                Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                away = true;
                startActivity(i);
                return true;
            } catch (Exception e) {
                away = false;
                return false;
            }
        }
        // Phone actions from an answer; each runs only when the user taps its card.
        @JavascriptInterface public boolean setAlarm(int hour, int minute, String label) {
            if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
            return launch(new Intent(android.provider.AlarmClock.ACTION_SET_ALARM)
                .putExtra(android.provider.AlarmClock.EXTRA_HOUR, hour)
                .putExtra(android.provider.AlarmClock.EXTRA_MINUTES, minute)
                .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label));
        }
        @JavascriptInterface public boolean setTimer(int seconds, String label) {
            if (seconds <= 0 || seconds > 86400) return false;
            return launch(new Intent(android.provider.AlarmClock.ACTION_SET_TIMER)
                .putExtra(android.provider.AlarmClock.EXTRA_LENGTH, seconds)
                .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label)
                .putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, false));
        }
        @JavascriptInterface public boolean addEvent(String title, double begin, double end, boolean allDay, String place) {
            return launch(new Intent(Intent.ACTION_INSERT)
                .setData(android.provider.CalendarContract.Events.CONTENT_URI)
                .putExtra(android.provider.CalendarContract.Events.TITLE, title)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) begin)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, (long) end)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_ALL_DAY, allDay)
                .putExtra(android.provider.CalendarContract.Events.EVENT_LOCATION, place));
        }
        @JavascriptInterface public boolean openMap(String query) {
            return launch(new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(query))))
                || launch(new Intent(Intent.ACTION_VIEW,
                    Uri.parse("https://www.google.com/maps/search/?api=1&query=" + Uri.encode(query))));
        }
        // Asks for approximate location once, then answers through dgptLocated.
        @JavascriptInterface public void cancelLocate() {
            runOnUiThread(MainActivity.this::cancelPlace);
        }
        @JavascriptInterface public void locate() {
            runOnUiThread(() -> {
                cancelPlace();
                final int token = locationGeneration;
                web.postDelayed(() -> { if (locationGeneration == token) located(token, null); }, 30000);
                if (checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)
                        == android.content.pm.PackageManager.PERMISSION_GRANTED) findPlace();
                else requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION}, 7);
            });
        }
        @JavascriptInterface public void clearCaptures() { MainActivity.this.clearCaptures(); }
        @JavascriptInterface public boolean lockAvailable() { return secure(); }
        @JavascriptInterface public boolean isLockOn() { return lockOn(); }
        // Turning the lock on or off needs the same check as unlocking.
        @JavascriptInterface public void setLock(boolean on) {
            runOnUiThread(() -> authenticate(() -> {
                getSharedPreferences("lock", MODE_PRIVATE).edit().putBoolean("on", on).commit();
                web.evaluateJavascript("window.dgptLock && dgptLock(true," + on + ")", null);
            }, () -> web.evaluateJavascript("window.dgptLock && dgptLock(false," + on + ")", null)));
        }
        @JavascriptInterface public void setTheme(boolean on, boolean system) {
            getSharedPreferences("theme", MODE_PRIVATE).edit().putBoolean("dark", on).putBoolean("system", system).apply();
            runOnUiThread(() -> { dark = on; bars(); paintCover(); });
        }
        // Subtle tactile feedback that respects the system haptic setting without extra permissions.
        @JavascriptInterface public void haptic(String kind) {
            int effect = "long".equals(kind) ? android.view.HapticFeedbackConstants.LONG_PRESS
                : "ok".equals(kind) ? android.view.HapticFeedbackConstants.CONTEXT_CLICK
                : android.view.HapticFeedbackConstants.CLOCK_TICK;
            runOnUiThread(() -> { if (web != null && !isDestroyed()) web.performHapticFeedback(effect); });
        }
        // Background inference continuation + completion alert bridge.
        @JavascriptInterface public boolean isNotifyOn() { return notifyPref() && canNotify(); }
        @JavascriptInterface public void setNotify(boolean on) {
            runOnUiThread(() -> {
                if (!on) {
                    getSharedPreferences("notify", MODE_PRIVATE).edit().putBoolean("on", false).apply();
                    web.evaluateJavascript("window.dgptNotify && dgptNotify(true,false,false)", null);
                    return;
                }
                if (canNotify()) {
                    getSharedPreferences("notify", MODE_PRIVATE).edit().putBoolean("on", true).apply();
                    InferenceService.ensureChannels(MainActivity.this);
                    web.evaluateJavascript("window.dgptNotify && dgptNotify(true,true,false)", null);
                    return;
                }
                boolean asked = getSharedPreferences("notify", MODE_PRIVATE).getBoolean("asked", false);
                if (android.os.Build.VERSION.SDK_INT >= 33
                        && (!asked || shouldShowRequestPermissionRationale(android.Manifest.permission.POST_NOTIFICATIONS))) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 8);
                    return;
                }
                // Permission permanently denied or blocked in OS settings: open notification settings directly.
                getSharedPreferences("notify", MODE_PRIVATE).edit().putBoolean("on", true).apply();
                away = true;
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
                } catch (Exception ignored) { away = false; }
                web.evaluateJavascript("window.dgptNotify && dgptNotify(false,false,false)", null);
            });
        }
        @JavascriptInterface public void maybeAskNotify() {
            if (android.os.Build.VERSION.SDK_INT < 33) return;
            runOnUiThread(() -> {
                SharedPreferences p = getSharedPreferences("notify", MODE_PRIVATE);
                if (!p.getBoolean("on", true) || p.getBoolean("asked", false) || canNotify()) return;
                p.edit().putBoolean("asked", true).apply();
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 9);
            });
        }
        @JavascriptInterface public void setInferring(boolean active, String title) {
            inferring = active;
            inferringTitle = title == null ? "" : title;
            if (!active) InferenceService.stop(MainActivity.this);
            else if (!foreground) InferenceService.start(MainActivity.this, lockOn() ? "" : inferringTitle);
        }
        @JavascriptInterface public void notifyAnswer(String chatId, String title, String preview, boolean failed) {
            inferring = false;
            inferringTitle = "";
            InferenceService.stop(MainActivity.this);
            if (!foreground && notifyPref() && canNotify()) {
                InferenceService.notifyDone(MainActivity.this, chatId, title, preview, lockOn(), failed);
            }
        }
        @JavascriptInterface public String takeOpenChat() {
            String cid = pendingOpenChat;
            pendingOpenChat = null;
            return cid == null ? "" : cid;
        }
        private void deliver(String id,int status,String response) {
            String js = "window.dgptResult && dgptResult(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(response) + ")";
            runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript(js,null);});
        }
    }
}
