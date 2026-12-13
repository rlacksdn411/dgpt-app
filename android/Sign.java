import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;

public final class Sign {
    public static void main(String[] args) throws Exception {
        char[] password = System.getenv("DGPT_STORE_PASSWORD").toCharArray();
        var store = KeyStore.getInstance("PKCS12");
        try (var input = new FileInputStream(args[0])) { store.load(input, password); }
        var key = (PrivateKey)store.getKey("dgpt", password);
        var cert = (X509Certificate)store.getCertificate("dgpt");
        var config = new ApkSigner.SignerConfig.Builder("DGPT", key, List.of(cert)).build();
        var apk = new File(args[2]);
        new ApkSigner.Builder(List.of(config)).setInputApk(new File(args[1])).setOutputApk(apk)
            .setAlignmentPreserved(false).setV4SigningEnabled(false).build().sign();
        var verified = new ApkVerifier.Builder(apk).build().verify();
        if (!verified.isVerified() || !verified.isVerifiedUsingV2Scheme()) throw new Exception(verified.getErrors().toString());
        System.out.println("APK signature verified (v2, v3=" + verified.isVerifiedUsingV3Scheme() + ")");
    }
}
