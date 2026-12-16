package kr.dgpt.mobile;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;

// Public read-only Daegu University routes, independent of the authenticated D-GPT client.
final class CampusHttp {
    static final String DU = "https://www.daegu.ac.kr";
    static boolean board(String path) {
        return path.matches("/article/DG(159|16[0-3])/(list[?]pageIndex=[1-5](&category_cd=([1-57-9]|10)|&searchCondition=TA[.]SUBJECT&searchKeyword=(%[0-9A-F]{2}){6,15})?|detail/[0-9]{1,10})");
    }
    private static boolean asset(String url) {
        return url.matches("https://www[.]daegu[.]ac[.]kr/cmmn/fileView[?]path=/ckeditor/+DG(159|16[0-3])&physical=[0-9A-Za-z_-]+[.](?i:png|jpe?g|webp)&contentType=image")
          || url.matches("https://www[.]daegu[.]ac[.]kr/cmmn/fileDown[.]do[?]filename=[a-zA-Z0-9%_.~-]{1,900}&filepath=/files/article/DG(159|16[0-3])/[0-9]{1,10}/&filerealname=[0-9a-zA-Z_-]{1,80}[.](?i:pdf|hwp|hwpx|docx|png|jpe?g|webp)");
    }
    private static boolean page(String path) {
        return path.matches("/(restaurant/list|bus/detail[?]bus_info_seq=(1|2|4|5|22|28)|schedule/detail[?]schedule_info_seq=1(&schedule_start_date=20[0-9]{2})?|page/(54|99|133|142|144|154|155|488))");
    }

    static String read(String path, String id, Map<String,HttpsURLConnection> calls) throws IOException {
        if (path == null || path.length() > 1500) throw new IOException();
        boolean binary = asset(path);
        boolean meal = path.matches("meal:[2-5]:20[0-9]{2}-[01][0-9]-[0-3][0-9]");
        String url;
        if (meal) url = DU + "/restaurant/menu/list";
        else if (board(path) || page(path)) url = DU + path;
        else if (binary) url = path;
        else throw new IOException();
        HttpsURLConnection conn = (HttpsURLConnection) new URL(url).openConnection();
        calls.put(id, conn);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(7000);
            conn.setRequestProperty("User-Agent", "DGPT-Android/2.3");
            conn.setRequestProperty("Cache-Control", "no-cache");
            if (meal) {
                conn.setDoOutput(true);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                String data = "restaurant_seq=" + path.charAt(5) + "&menu_date=" + path.substring(7);
                try (OutputStream out = conn.getOutputStream()) { out.write(data.getBytes(StandardCharsets.UTF_8)); }
            }
            if (conn.getResponseCode() != 200) throw new IOException();
            try (InputStream in = conn.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (!calls.containsKey(id) || out.size() + n > (binary ? 5 : 2) * 1024 * 1024) throw new IOException();
                    out.write(buf, 0, n);
                }
                return binary ? Base64.getEncoder().encodeToString(out.toByteArray()) : out.toString(StandardCharsets.UTF_8.name());
            }
        } finally { calls.remove(id); conn.disconnect(); }
    }
}
