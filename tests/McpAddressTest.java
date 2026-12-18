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
        // Verify URI authority / self-provider isolation helpers used by saveFile, file picker, and share.
        if (!"kr.dgpt.mobile.capture".equals(MainActivity.stripUserInfo("0@kr.dgpt.mobile.capture")))
            throw new AssertionError("stripUserInfo");
        if (MainActivity.isExternalAuthority("kr.dgpt.mobile.capture", "kr.dgpt.mobile", "kr.dgpt.mobile"))
            throw new AssertionError("own capture authority allowed");
        if (MainActivity.isExternalAuthority("0@kr.dgpt.mobile.capture", "kr.dgpt.mobile", null))
            throw new AssertionError("multi-user capture authority allowed");
        if (MainActivity.isExternalAuthority("kr.dgpt.mobile.other", "kr.dgpt.mobile", "kr.dgpt.mobile"))
            throw new AssertionError("self-owned provider allowed");
        if (MainActivity.isExternalAuthority("", "kr.dgpt.mobile", null))
            throw new AssertionError("empty authority allowed");
        if (!MainActivity.isExternalAuthority("com.android.externalstorage.documents", "kr.dgpt.mobile", "com.android.externalstorage"))
            throw new AssertionError("external SAF authority rejected");
        if (CaptureProvider.safe("../a.docx") || CaptureProvider.safe(".a.docx") || CaptureProvider.safe("a.apk") || !CaptureProvider.safe("report.docx"))
            throw new AssertionError("CaptureProvider.safe");
    }
}
