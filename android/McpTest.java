package kr.dgpt.mobile;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.json.JSONArray;
import org.json.JSONObject;

// Public metadata only. Separate from the authenticated school API client.
final class McpTest {
    private static final int LIMIT = 1024 * 1024;
    private String session, version;
    private final HttpUrl target;
    private final OkHttpClient http;
    static final class Failure extends IOException {
        final int status;
        Failure(int status) { this.status = status; }
    }

    static boolean publicAddress(InetAddress ip) {
        byte[] bytes = ip.getAddress();
        int a = bytes[0] & 255, b = bytes[1] & 255, c = bytes[2] & 255;
        if (bytes.length == 4) {
            return !(a == 0 || a == 10 || a == 127 || a >= 224 ||
                (a == 100 && b >= 64 && b <= 127) || (a == 169 && b == 254) ||
                (a == 172 && b >= 16 && b <= 31) ||
                (a == 192 && ((b == 0 && (c == 0 || c == 2)) || (b == 88 && c == 99) || b == 168)) ||
                (a == 198 && (b == 18 || b == 19 || (b == 51 && c == 100))) ||
                (a == 203 && b == 0 && c == 113));
        }
        // Accept global unicast only. Exclude special-use, documentation and transition ranges.
        return bytes.length == 16 && (a & 0xe0) == 0x20 &&
            !(a == 0x20 && b == 1 && (c < 2 || (c == 0x0d && (bytes[3] & 255) == 0xb8))) &&
            !(a == 0x20 && b == 2) && !(a == 0x3f && (b & 0xf0) == 0xf0);
    }

    private McpTest(String address) throws IOException {
        if (address == null || address.length() > 2048) throw new IOException();
        URI uri = URI.create(address);
        String host = uri.getHost();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null || uri.getPort() != -1 ||
            uri.getRawUserInfo() != null || uri.getRawFragment() != null || uri.getRawQuery() != null ||
            !host.matches("[A-Za-z0-9.-]+\\.[A-Za-z]{2,}") ||
            host.matches("(?i).*\\.(local|localhost|internal|home|lan|arpa|invalid|test|onion)"))
            throw new IOException();
        target = HttpUrl.get(address);
        if (!host.equalsIgnoreCase(target.host()) || target.port() != 443) throw new IOException();
        // Resolve once for the entire initialization and tools/list exchange. Keep the DNS
        // name for TLS verification, but only let the transport connect to this snapshot.
        List<InetAddress> addresses = Arrays.asList(InetAddress.getAllByName(target.host()));
        if (addresses.isEmpty()) throw new UnknownHostException();
        for (InetAddress ip : addresses) if (!publicAddress(ip)) throw new UnknownHostException();
        http = new OkHttpClient.Builder()
            .dns(name -> {
                if (!target.host().equals(name)) throw new UnknownHostException();
                return addresses;
            })
            .proxy(Proxy.NO_PROXY).followRedirects(false).followSslRedirects(false)
            .retryOnConnectionFailure(false).connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(7, TimeUnit.SECONDS).callTimeout(12, TimeUnit.SECONDS).build();
    }

    private static InputStream response(Response response) throws IOException {
        if (!response.isSuccessful()) throw new Failure(response.code());
        if (response.body() == null || response.body().contentLength() > LIMIT) throw new IOException();
        return new FilterInputStream(response.body().byteStream()) {
            private int remaining = LIMIT;
            @Override public int read(byte[] b, int off, int len) throws IOException {
                int n = super.read(b, off, len);
                if (n > 0 && (remaining -= n) < 0) throw new IOException();
                return n;
            }
            @Override public int read() throws IOException {
                if (--remaining < 0) throw new IOException();
                return super.read();
            }
        };
    }

    private JSONObject rpc(int id, String method, JSONObject params) throws Exception {
        JSONObject req = new JSONObject().put("jsonrpc","2.0").put("method",method).put("params",params);
        if (id != 0) req.put("id",id);
        Request.Builder request = new Request.Builder().url(target)
            .header("User-Agent", "DGPT-Android/2.0")
            .header("Accept", "application/json, text/event-stream")
            .post(RequestBody.create(req.toString(), MediaType.get("application/json")));
        if (session != null) request.header("Mcp-Session-Id", session);
        if (version != null) request.header("MCP-Protocol-Version", version);
        try (Response c = http.newCall(request.build()).execute()) {
            try (InputStream in = response(c)) {
                if (id == 0) return null;
                if (id == 1) session = c.header("Mcp-Session-Id");
                JSONObject message = null;
                if (String.valueOf(c.header("Content-Type")).toLowerCase(java.util.Locale.ROOT).startsWith("text/event-stream")) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
                    StringBuilder data = new StringBuilder();
                    for (String line; (line = reader.readLine()) != null;) {
                        if (line.startsWith("data:")) data.append(line.substring(5)).append('\n');
                        if (line.isEmpty() && data.length()>0) {
                            JSONObject event = new JSONObject(data.toString());
                            if (event.optInt("id",-1) == id) { message = event; break; }
                            data.setLength(0);
                        }
                    }
                } else {
                    ByteArrayOutputStream result = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) != -1;) result.write(buf,0,n);
                    message = new JSONObject(result.toString("UTF-8"));
                }
                if (message == null || message.optInt("id",-1) != id || !"2.0".equals(message.optString("jsonrpc")))
                    throw new IOException();
                return message.getJSONObject("result");
            }
        }
    }

    static String tools(String address) throws Exception {
        McpTest client = new McpTest(address);
        try { return client.list(); }
        finally {
            client.http.connectionPool().evictAll();
            client.http.dispatcher().executorService().shutdown();
        }
    }
    private String list() throws Exception {
        JSONObject info = rpc(1, "initialize", new JSONObject()
            .put("protocolVersion","2025-06-18").put("capabilities",new JSONObject())
            .put("clientInfo",new JSONObject().put("name","DGPT").put("version","2.0")));
        version = info.getString("protocolVersion");
        if (!version.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw new IOException();
        rpc(0,"notifications/initialized",new JSONObject());
        JSONArray tools = rpc(2,"tools/list",new JSONObject()).getJSONArray("tools");
        JSONArray result = new JSONArray();
        for (int i=0; i<tools.length(); i++) {
            JSONObject tool = tools.getJSONObject(i);
            JSONObject hints = tool.optJSONObject("annotations");
            result.put(new JSONObject().put("name",tool.getString("name"))
                .put("readOnly", hints != null && hints.optBoolean("readOnlyHint")));
        }
        return result.toString();
    }
}
