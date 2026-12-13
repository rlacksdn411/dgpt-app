package kr.dgpt.mobile;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

// Public metadata only. Separate from the authenticated school API client.
final class McpTest {
    private static final int LIMIT = 1024 * 1024;
    private String session, version;
    private final URL target;
    static final class Failure extends IOException {
        final int status;
        Failure(int status) { this.status = status; }
    }

    private McpTest(URL target) { this.target = target; }

    private HttpsURLConnection connect() throws Exception {
        HttpsURLConnection c = (HttpsURLConnection)target.openConnection();
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(5000);
        c.setReadTimeout(7000);
        c.setRequestProperty("User-Agent", "DGPT-Android/2.0");
        return c;
    }

    private static InputStream response(HttpsURLConnection c) throws IOException {
        int status = c.getResponseCode();
        if (status < 200 || status >= 300) throw new Failure(status);
        if (c.getContentLength() > LIMIT) throw new IOException();
        return new FilterInputStream(c.getInputStream()) {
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
        HttpsURLConnection c = connect();
        try {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("Accept", "application/json, text/event-stream");
            if (session != null) c.setRequestProperty("Mcp-Session-Id", session);
            if (version != null) c.setRequestProperty("MCP-Protocol-Version", version);
            JSONObject req = new JSONObject().put("jsonrpc","2.0").put("method",method).put("params",params);
            if (id != 0) req.put("id",id);
            try (OutputStream stream = c.getOutputStream()) {
                stream.write(req.toString().getBytes(StandardCharsets.UTF_8));
            }
            try (InputStream in = response(c)) {
                if (id == 0) return null;
                if (id == 1) session = c.getHeaderField("Mcp-Session-Id");
                JSONObject message = null;
                if (String.valueOf(c.getContentType()).startsWith("text/event-stream")) {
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
        } finally { c.disconnect(); }
    }

    static String tools(String address) throws Exception {
        URL url = new URL(address);
        if (!"https".equals(url.getProtocol()) || url.getPort()!=-1 || url.getUserInfo()!=null ||
            url.getRef()!=null || url.getQuery()!=null || !url.getHost().matches("[A-Za-z0-9.-]+\\.[A-Za-z]{2,}"))
            throw new IOException();
        for (InetAddress ip : InetAddress.getAllByName(url.getHost())) {
            if (ip.isAnyLocalAddress() || ip.isLoopbackAddress() || ip.isLinkLocalAddress() ||
                ip.isSiteLocalAddress() || ip.isMulticastAddress() ||
                (ip instanceof Inet6Address && (ip.getAddress()[0] & 254) == 252)) throw new IOException();
        }
        McpTest client = new McpTest(url);
        JSONObject info = client.rpc(1, "initialize", new JSONObject()
            .put("protocolVersion","2025-06-18").put("capabilities",new JSONObject())
            .put("clientInfo",new JSONObject().put("name","DGPT").put("version","2.0")));
        client.version = info.getString("protocolVersion");
        if (!client.version.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw new IOException();
        client.rpc(0,"notifications/initialized",new JSONObject());
        JSONArray tools = client.rpc(2,"tools/list",new JSONObject()).getJSONArray("tools");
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
