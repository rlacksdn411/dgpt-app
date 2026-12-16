package kr.dgpt.mobile;

import java.net.InetAddress;

// Literal addresses only. This test never opens a connection.
public final class McpAddressTest {
    public static void main(String[] args) throws Exception {
        for (String ip : new String[]{"0.0.0.0", "127.0.0.1", "10.1.1.1", "100.64.0.1", "100.127.255.255",
                "169.254.1.1", "172.31.0.1", "192.168.1.1", "192.0.2.1", "198.18.0.1", "203.0.113.1",
                "224.0.0.1", "255.255.255.255", "::1", "::ffff:192.168.1.1", "fc00::1", "fe80::1",
                "2001:db8::1", "2002::1", "64:ff9b::1", "3fff::1"}) {
            if (McpTest.publicAddress(InetAddress.getByName(ip))) throw new AssertionError(ip);
        }
        for (String ip : new String[]{"1.1.1.1", "2606:4700:4700::1111"}) {
            if (!McpTest.publicAddress(InetAddress.getByName(ip))) throw new AssertionError(ip);
        }
        for (String bad : new String[]{"http://github.com/a/b", "https://localhost/a", "https://127.0.0.1/a",
                "https://user:pass@github.com/a/b", "https://github.com:8443/a/b", "https://internal.local/x"}) {
            boolean failed = false;
            try { WebFetch.validateUrl(bad); } catch (Exception e) { failed = true; }
            if (!failed) throw new AssertionError("Should reject: " + bad);
        }
        WebFetch.validateUrl("https://github.com/rlacksdn411/dgpt-app");
    }
}
