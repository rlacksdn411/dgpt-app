package kr.dgpt.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import java.util.HashMap;
import java.util.Map;

/**
 * Short-lived foreground service that keeps AI inference and WebView completion alive
 * while the user switches to another app or turns off the screen, then posts a completion alert.
 */
public final class InferenceService extends Service {
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_CHAT_ID = "dgpt_chat_id";
    static final String EXTRA_NONCE = "dgpt_nonce";
    static final String NONCE = java.util.UUID.randomUUID().toString();
    private static final String CH_PROGRESS = "dgpt_progress";
    private static final String CH_DONE = "dgpt_done";
    private static final int ID_PROGRESS = 101;
    private static final int ID_DONE = 102;
    private static final int BRAND_BLUE = 0xff2867f5;

    private static final String[] KEYS = {
        "chProgress", "chDone", "runningTitle", "runningBody",
        "doneTitle", "donePrivate", "failedTitle", "failedBody"
    };
    private static final Map<String, String[]> TEXT = new HashMap<>();
    static {
        TEXT.put("ko", new String[]{
            "답변 생성 중", "답변 완료 알림", "DGPT 답변 생성 중", "백그라운드에서 답변을 이어서 작성하고 있어요.",
            "DGPT 답변 완료", "새 답변이 준비되었어요.", "DGPT 응답 실패", "답변을 완료하지 못했어요. 앱을 열어 확인해 주세요."
        });
        TEXT.put("en", new String[]{
            "Generating answer", "Answer ready alerts", "DGPT is thinking", "Finishing your answer in the background.",
            "DGPT answer ready", "Your answer is ready.", "DGPT couldn't finish", "Open DGPT to check the error."
        });
        TEXT.put("zh", new String[]{
            "正在生成回答", "回答完成通知", "DGPT 正在思考", "正在后台继续生成回答。",
            "DGPT 回答已完成", "新回答已准备好。", "DGPT 未能完成回答", "请打开应用查看详情。"
        });
        TEXT.put("ja", new String[]{
            "回答を生成中", "回答完了の通知", "DGPT が回答を作成中", "バックグラウンドで回答を続けています。",
            "DGPT の回答が完了しました", "新しい回答の準備ができました。", "DGPT の応答に失敗しました", "アプリを開いて確認してください。"
        });
        TEXT.put("vi", new String[]{
            "Đang tạo câu trả lời", "Thông báo khi trả lời xong", "DGPT đang suy nghĩ", "Đang tiếp tục tạo câu trả lời ở chế độ nền.",
            "DGPT đã trả lời xong", "Câu trả lời mới đã sẵn sàng.", "DGPT không thể hoàn tất", "Hãy mở ứng dụng để kiểm tra."
        });
    }

    private static String tr(Context ctx, String key) {
        String code = ctx.getSharedPreferences("lang", MODE_PRIVATE).getString("lang", "ko");
        String[] row = TEXT.containsKey(code) ? TEXT.get(code) : TEXT.get("ko");
        for (int i = 0; i < KEYS.length; i++) if (KEYS[i].equals(key)) return row[i];
        return key;
    }

    static void ensureChannels(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel progress = new NotificationChannel(
            CH_PROGRESS, tr(ctx, "chProgress"), NotificationManager.IMPORTANCE_LOW);
        progress.setShowBadge(false);
        progress.setSound(null, null);
        progress.enableVibration(false);
        nm.createNotificationChannel(progress);

        NotificationChannel done = new NotificationChannel(
            CH_DONE, tr(ctx, "chDone"), NotificationManager.IMPORTANCE_HIGH);
        done.setShowBadge(true);
        nm.createNotificationChannel(done);
    }

    private static PendingIntent openAppIntent(Context ctx, String chatId) {
        Intent intent = new Intent(ctx, MainActivity.class)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (chatId != null && !chatId.isEmpty()) {
            intent.putExtra(EXTRA_CHAT_ID, chatId);
            intent.putExtra(EXTRA_NONCE, NONCE);
        }
        return PendingIntent.getActivity(
            ctx, chatId != null && !chatId.isEmpty() ? 2 : 1, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void start(Context ctx, String title) {
        try {
            Intent i = new Intent(ctx, InferenceService.class);
            if (title != null && !title.isEmpty()) i.putExtra(EXTRA_TITLE, title);
            ctx.startForegroundService(i);
        } catch (Throwable ignored) {
            // Android 12+ may restrict starting FGS if already deep in background; never crash.
        }
    }

    static void stop(Context ctx) {
        try {
            ctx.stopService(new Intent(ctx, InferenceService.class));
        } catch (Throwable ignored) {}
    }

    static void cancelDone(Context ctx) {
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.cancel(ID_DONE);
        } catch (Throwable ignored) {}
    }

    private static int smallIcon(Context ctx) {
        int id = ctx.getResources().getIdentifier("ic_stat_dgpt", "drawable", ctx.getPackageName());
        return id != 0 ? id : ctx.getApplicationInfo().icon;
    }

    static void notifyDone(Context ctx, String chatId, String title, String preview, boolean privateMode, boolean failed) {
        try {
            ensureChannels(ctx);
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm == null) return;
            String heading = failed ? tr(ctx, "failedTitle")
                : (title != null && !title.trim().isEmpty() && !privateMode ? title.trim() : tr(ctx, "doneTitle"));
            String body;
            if (failed) body = tr(ctx, "failedBody");
            else if (privateMode || preview == null || preview.trim().isEmpty()) body = tr(ctx, "donePrivate");
            else {
                String clean = preview.replaceAll("\\s+", " ").trim();
                body = clean.length() > 180 ? clean.substring(0, 180).trim() + "…" : clean;
            }
            Notification.Builder b = new Notification.Builder(ctx, CH_DONE)
                .setSmallIcon(smallIcon(ctx))
                .setColor(BRAND_BLUE)
                .setContentTitle(heading)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setVisibility(privateMode ? Notification.VISIBILITY_PRIVATE : Notification.VISIBILITY_PUBLIC)
                .setContentIntent(openAppIntent(ctx, chatId));
            nm.notify(ID_DONE, b.build());
        } catch (Throwable ignored) {}
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        ensureChannels(this);
        String chatTitle = intent == null ? null : intent.getStringExtra(EXTRA_TITLE);
        String title = tr(this, "runningTitle");
        String body = chatTitle != null && !chatTitle.trim().isEmpty()
            ? chatTitle.trim() : tr(this, "runningBody");
        Notification n = new Notification.Builder(this, CH_PROGRESS)
            .setSmallIcon(smallIcon(this))
            .setColor(BRAND_BLUE)
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(0, 0, true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setContentIntent(openAppIntent(this, null))
            .build();
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(ID_PROGRESS, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            } else {
                startForeground(ID_PROGRESS, n);
            }
        } catch (Throwable e) {
            stopSelf(startId);
        }
        return START_NOT_STICKY;
    }

    // Android 14+ requires shortService to stop promptly when its ~3-minute window ends.
    @Override public void onTimeout(int startId) {
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf(startId);
    }

    @Override public void onTimeout(int startId, int fgsType) {
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf(startId);
    }

    @Override public void onDestroy() {
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }
}
