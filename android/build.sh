#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
VERSION=$(node -p "require('./package.json').version")
release_args=()
if [ "${1:-}" = "--release" ]; then release_args+=("$ROOT/release/DGPT.apk"); fi
TOOLS="${DGPT_TOOLS:-$HOME/.cache/dgpt-tools}"
STORE="${DGPT_STORE:-$HOME/.local/share/dgpt/mobile.p12}"
mkdir -p "$TOOLS" "$(dirname "$STORE")"
base=https://dl.google.com/dl/android/maven2/com/android/tools
fetch_tool() {
    if [ ! -f "$TOOLS/$1" ]; then curl -fsSL "$2" -o "$TOOLS/$1"; fi
    echo "$3  $TOOLS/$1" | sha256sum --check
}
fetch_tool aapt2.jar "$base/build/aapt2/8.9.1-12782657/aapt2-8.9.1-12782657-linux.jar" 8cedaf4d9166beac9074d96eda54792158507f9e7aa65b0e4daa0e86aa511ded
fetch_tool platform-35_r02.zip https://dl.google.com/android/repository/platform-35_r02.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
unzip -oq "$TOOLS/platform-35_r02.zip" android-35/android.jar -d "$TOOLS"
fetch_tool apksig.jar "$base/build/apksig/8.9.1/apksig-8.9.1.jar" c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89
fetch_tool r8.jar "$base/r8/8.9.35/r8-8.9.35.jar" 204b2fc2b0f4e888dc0ef748b58090def1bf4185068d36abbb94841dbc7107a8
maven=https://repo.maven.apache.org/maven2
fetch_tool okhttp-4.12.0.jar "$maven/com/squareup/okhttp3/okhttp/4.12.0/okhttp-4.12.0.jar" b1050081b14bb7a3a7e55a4d3ef01b5dcfabc453b4573a4fc019767191d5f4e0
fetch_tool okio-jvm-3.18.1.jar "$maven/com/squareup/okio/okio-jvm/3.18.1/okio-jvm-3.18.1.jar" b97b640557a650d15411f2be29aef558c4e422a83653cb18ba494311dbed18be
fetch_tool kotlin-stdlib-2.1.21.jar "$maven/org/jetbrains/kotlin/kotlin-stdlib/2.1.21/kotlin-stdlib-2.1.21.jar" 263bdc679e1f62012db7b091796279b6d71cf36f4797a98ff1ace05835f201c8
libs=("$TOOLS/okhttp-4.12.0.jar" "$TOOLS/okio-jvm-3.18.1.jar" "$TOOLS/kotlin-stdlib-2.1.21.jar")
unzip -oq "$TOOLS/aapt2.jar" aapt2 -d "$TOOLS"
chmod +x "$TOOLS/aapt2"
if [ -z "${DGPT_STORE_PASSWORD:-}" ]; then
    if [ ! -f "$STORE" ] && [ ! -f "$STORE.pass" ]; then (umask 077; openssl rand -hex 32 > "$STORE.pass"); fi
    DGPT_STORE_PASSWORD=$(cat "$STORE.pass")
    export DGPT_STORE_PASSWORD
fi
if [ ! -f "$STORE" ]; then
    (umask 077; keytool -genkeypair -storetype PKCS12 -keystore "$STORE" -storepass:env DGPT_STORE_PASSWORD \
       -keyalg RSA -keysize 3072 -alias dgpt -validity 10000 -dname "CN=DGPT Personal Build")
fi
npm run build
mkdir -p android/build
cd android/build
work=$(mktemp -d "$PWD"/work.XXXXXX)
trap 'rm -rf "$work"' EXIT
cd "$work"
mkdir -p res/drawable-nodpi classes
cp -r "$ROOT/android/res/." res/
cp "$ROOT/public/icon-512.png" res/drawable-nodpi/icon.png
"$TOOLS/aapt2" compile --dir res -o res.zip
"$TOOLS/aapt2" link -o base.apk -I "$TOOLS/android-35/android.jar" --manifest "$ROOT/android/AndroidManifest.xml" \
    --version-code 42 --version-name "$VERSION" -A "$ROOT/dist" res.zip
classpath="$TOOLS/android-35/android.jar:$(IFS=:; echo "${libs[*]}")"
javac --release 11 -encoding UTF-8 -cp "$classpath" -d classes "$ROOT/android/MainActivity.java" "$ROOT/android/CaptureProvider.java" "$ROOT/android/McpTest.java" "$ROOT/android/InferenceService.java" "$ROOT/android/CampusHttp.java" "$ROOT/android/WebFetch.java"
if [ -f "$ROOT/tests/McpAddressTest.java" ]; then
    javac --release 11 -cp "classes:$classpath" -d tests "$ROOT/tests/McpAddressTest.java"
    java -cp "tests:classes:$classpath" kr.dgpt.mobile.McpAddressTest
fi
unzip -p "${libs[0]}" META-INF/proguard/okhttp3.pro > okhttp.pro
unzip -q "${libs[0]}" okhttp3/internal/publicsuffix/publicsuffixes.gz
java -cp "$TOOLS/r8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$TOOLS/android-35/android.jar" \
    --pg-conf "$ROOT/android/keep.pro" --pg-conf okhttp.pro --output . classes/kr/dgpt/mobile/*.class "${libs[@]}"
zip -q base.apk classes.dex okhttp3/internal/publicsuffix/publicsuffixes.gz
java -cp "$TOOLS/apksig.jar" "$ROOT/android/Sign.java" "$STORE" base.apk DGPT.apk "${release_args[@]}"
"$TOOLS/aapt2" dump badging DGPT.apk | head -12 || true
sha256sum DGPT.apk | tee DGPT.apk.sha256
if [ "${1:-}" = "--release" ]; then
    bundle="DGPT-$VERSION-Android.zip"
    cp "$ROOT/STUDENTS.md" DGPT-guide.md
    zip -q "$bundle" DGPT.apk DGPT-guide.md DGPT.apk.sha256
    unzip -tq "$bundle"
    unzip -p "$bundle" DGPT.apk | cmp DGPT.apk -
    unzip -p "$bundle" DGPT.apk.sha256 | sha256sum -c -
    mkdir -p "$ROOT/release"
    cp DGPT.apk DGPT.apk.sha256 "$bundle" "$ROOT/release/"
    (cd "$ROOT/release" && sha256sum -c DGPT.apk.sha256 && unzip -p "$bundle" DGPT.apk | cmp DGPT.apk -)
fi
mv DGPT.apk ../DGPT.apk
