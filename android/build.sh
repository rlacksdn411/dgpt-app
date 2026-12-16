#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
TOOLS="${DGPT_TOOLS:-$HOME/.cache/dgpt-tools}"
STORE="${DGPT_STORE:-$HOME/.local/share/dgpt/mobile.p12}"
mkdir -p "$TOOLS" "$(dirname "$STORE")"
base=https://dl.google.com/dl/android/maven2/com/android/tools
fetch_tool() {
    if [ ! -f "$TOOLS/$1" ]; then curl -fsSL "$2" -o "$TOOLS/$1"; fi
    echo "$3  $TOOLS/$1" | sha256sum --check
}
fetch_tool aapt2.jar "$base/build/aapt2/8.9.1-12782657/aapt2-8.9.1-12782657-linux.jar" 8cedaf4d9166beac9074d96eda54792158507f9e7aa65b0e4daa0e86aa511ded
fetch_tool android.jar https://repo.maven.apache.org/maven2/org/robolectric/android-all/15-robolectric-12650502/android-all-15-robolectric-12650502.jar 6c0670454f6fcee9f1b17aa393e81d71bf26e7e6ae7c5777ed3924b062191d5b
fetch_tool apksig.jar "$base/build/apksig/8.9.1/apksig-8.9.1.jar" c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89
fetch_tool r8.jar "$base/r8/8.9.35/r8-8.9.35.jar" 204b2fc2b0f4e888dc0ef748b58090def1bf4185068d36abbb94841dbc7107a8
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
"$TOOLS/aapt2" link -o base.apk -I "$TOOLS/android.jar" --manifest "$ROOT/android/AndroidManifest.xml" \
    --version-code 39 --version-name 2.2.1 -A "$ROOT/dist" res.zip
javac --release 11 -encoding UTF-8 -cp "$TOOLS/android.jar" -d classes "$ROOT/android/MainActivity.java" "$ROOT/android/CaptureProvider.java" "$ROOT/android/McpTest.java" "$ROOT/android/InferenceService.java" "$ROOT/android/CampusHttp.java"
java -cp "$TOOLS/r8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$TOOLS/android.jar" --output . classes/kr/dgpt/mobile/*.class
zip -q base.apk classes.dex
java -cp "$TOOLS/apksig.jar" "$ROOT/android/Sign.java" "$STORE" base.apk DGPT.apk
"$TOOLS/aapt2" dump badging DGPT.apk | head -12 || true
mv DGPT.apk ../DGPT.apk
sha256sum ../DGPT.apk
