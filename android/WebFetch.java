package kr.dgpt.mobile;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONObject;

// Public read-only HTTPS page fetcher for user-supplied links (e.g., GitHub repos/files, web docs).
// Strictly isolated from the school API key, with DNS-pinned public-IP validation on every hop.
final class WebFetch {
    private static final int LIMIT = 512 * 1024;
    private static final int MAX_REDIRECTS = 2;

    static HttpUrl validateUrl(String address) throws IOException {
        if (address == null || address.length() > 2048) throw new IOException();
        URI uri = URI.create(address.trim());
        String host = uri.getHost();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null || uri.getPort() != -1 ||
            uri.getRawUserInfo() != null ||
            !host.matches("[A-Za-z0-9.-]+\\.[A-Za-z]{2,}") ||
            host.matches("(?i).*\\.(local|localhost|internal|home|lan|arpa|invalid|test|onion)"))
            throw new IOException();
        HttpUrl target = HttpUrl.parse(address.trim());
        if (target == null || !host.equalsIgnoreCase(target.host()) || target.port() != 443)
            throw new IOException();
        return target;
    }

    private static boolean allowedType(String contentType, String host) {
        if (contentType == null || contentType.isEmpty())
            return "raw.githubusercontent.com".equalsIgnoreCase(host);
        String mime = contentType.toLowerCase(Locale.ROOT).split(";")[0].trim();
        return mime.startsWith("text/") ||
            mime.equals("application/json") ||
            mime.equals("application/xml") ||
            mime.equals("application/xhtml+xml") ||
            mime.equals("application/javascript") ||
            mime.equals("application/ecmascript") ||
            mime.endsWith("+json") ||
            mime.endsWith("+xml");
    }

    static String read(String address) throws Exception {
        HttpUrl current = validateUrl(address);
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            final String host = current.host();
            List<InetAddress> addresses = Arrays.asList(InetAddress.getAllByName(host));
            if (addresses.isEmpty()) throw new UnknownHostException();
            for (InetAddress ip : addresses) if (!McpTest.publicAddress(ip)) throw new UnknownHostException();

            OkHttpClient http = new OkHttpClient.Builder()
                .dns(name -> {
                    if (!host.equalsIgnoreCase(name)) throw new UnknownHostException();
                    return addresses;
                })
                .proxy(Proxy.NO_PROXY)
                .followRedirects(false)
                .followSslRedirects(false)
                .retryOnConnectionFailure(false)
                .connectTimeout(5, TimeUnit.SECONDS)
                .readTimeout(8, TimeUnit.SECONDS)
                .callTimeout(12, TimeUnit.SECONDS)
                .build();
            try {
                Request.Builder rb = new Request.Builder()
                    .url(current)
                    .get()
                    .header("User-Agent", "DGPT-Android/2.3")
                    .header("Accept-Language", "ko,en;q=0.8");
                if ("api.github.com".equalsIgnoreCase(host)) {
                    rb.header("Accept", "application/vnd.github+json");
                } else {
                    rb.header("Accept", "text/html,application/xhtml+xml,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.1");
                }
                try (Response res = http.newCall(rb.build()).execute()) {
                    int code = res.code();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        if (hop == MAX_REDIRECTS) throw new IOException();
                        String loc = res.header("Location");
                        if (loc == null || loc.isEmpty()) throw new IOException();
                        HttpUrl next = current.resolve(loc);
                        if (next == null) throw new IOException();
                        current = validateUrl(next.toString());
                        continue;
                    }
                    if (!res.isSuccessful() || res.body() == null) throw new IOException();
                    String ct = res.header("Content-Type");
                    if (!allowedType(ct, host)) throw new IOException();
                    if (res.body().contentLength() > LIMIT) throw new IOException();
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    try (InputStream in = res.body().byteStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            int take = Math.min(n, LIMIT - out.size());
                            if (take > 0) out.write(buf, 0, take);
                            if (out.size() >= LIMIT) break;
                        }
                    }
                    return new JSONObject()
                        .put("url", current.toString())
                        .put("type", ct == null ? "" : ct)
                        .put("body", out.toString(StandardCharsets.UTF_8.name()))
                        .toString();
                }
            } finally {
                http.connectionPool().evictAll();
                http.dispatcher().executorService().shutdown();
            }
        }
        throw new IOException();
    }
}
