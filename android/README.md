# my-week Android app (debug build)

WebView shell around the Vue client in web/. Pages, fonts, sounds and scripts are bundled in the APK; only /api calls use the network,
through a native HTTP client (no CORS, session cookie `mw_token` kept on the device).

Build: `ANDROID_HOME=... JAVA_HOME=<jdk17> android/build.sh` (platform 34, build-tools 34.0.0). Output: /tmp/apkbuild/my-week-debug.apk, debug-signed.
Server URL: API_BASE in src/app/mywk/MainActivity.java.
