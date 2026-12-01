#!/usr/bin/env bash
# Builds a debug-signed APK of the bundled app. Needs JDK 17 and the Android SDK (platform 34, build-tools 34.0.0).
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(cd .. && pwd)
SDK=${ANDROID_HOME:?set ANDROID_HOME}
BT=$SDK/build-tools/34.0.0
JAR=$SDK/platforms/android-34/android.jar
OUT=${OUT:-/tmp/apkbuild}
rm -rf "$OUT" && mkdir -p "$OUT/assets/web" "$OUT/classes" "$OUT/res"
# 1) web client built for the app, into the APK assets (production public/v2 is not touched)
( cd "$ROOT/web" && npx vite build --outDir "$OUT/assets/web/v2" --emptyOutDir )
for f in fonts sounds style.css offline.css admin.css icon.svg icon-180.png icon-192.png icon-512.png; do cp -r "$ROOT/public/$f" "$OUT/assets/web/"; done
cp native/native-bridge.js "$OUT/assets/web/native-bridge.js"
# 2) resources + manifest
$BT/aapt2 compile --dir res -o "$OUT/res.zip"
$BT/aapt2 link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$OUT/assets" "$OUT/res.zip" --min-sdk-version 24 --target-sdk-version 34 --version-code 1 --version-name 0.1-debug
# 3) java -> dex
javac -source 8 -target 8 -bootclasspath "$JAR" -d "$OUT/classes" src/app/mywk/*.java
$BT/d8 --lib "$JAR" --min-api 24 --output "$OUT" $(find "$OUT/classes" -name '*.class')
( cd "$OUT" && zip -q -u base.apk classes.dex )
# 4) align + debug-sign
$BT/zipalign -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
KS=${KS:-$HOME/.android-debug.keystore}
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias debug -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
$BT/apksigner sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out "$OUT/my-week-debug.apk" "$OUT/aligned.apk"
$BT/apksigner verify "$OUT/my-week-debug.apk" && ls -l "$OUT/my-week-debug.apk"
