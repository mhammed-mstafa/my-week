package app.mywk;

import android.app.Activity;
import android.content.SharedPreferences;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Runs the page's /api calls natively against the production server. The page lives on its own origin,
 * so a browser fetch would need CORS and third-party cookies; native HTTP needs neither. The session cookie
 * (mw_token) is kept here and sent with every call, and it survives app restarts.
 */
public class NativeHttp {
    private final Activity activity;
    private final WebView web;
    private final SharedPreferences cookies;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    NativeHttp(Activity a, WebView w) {
        activity = a; web = w;
        cookies = a.getSharedPreferences("cookies", Activity.MODE_PRIVATE);
    }

    @JavascriptInterface public void request(final String id, final String method, final String path, final String headersJson, final String body) {
        pool.execute(new Runnable() { public void run() { execute(id, method, path, headersJson, body); } });
    }

    private synchronized String cookieHeader() {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, ?> e : cookies.getAll().entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        return sb.toString();
    }

    private synchronized void storeCookies(List<String> setCookies) {
        if (setCookies == null) return;
        SharedPreferences.Editor ed = cookies.edit();
        for (String c : setCookies) {
            String[] parts = c.split(";");
            int eq = parts[0].indexOf('=');
            if (eq < 1) continue;
            String name = parts[0].substring(0, eq).trim(), value = parts[0].substring(eq + 1).trim();
            boolean gone = value.isEmpty();
            for (String p : parts) {
                String q = p.trim().toLowerCase();
                if (q.equals("max-age=0") || q.startsWith("max-age=-")) gone = true;
            }
            if (gone) ed.remove(name); else ed.putString(name, value);
        }
        ed.apply();
    }

    private void execute(String id, String method, String path, String headersJson, String body) {
        String out;
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(MainActivity.API_BASE + path).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(true);
            c.setRequestMethod(method);
            JSONObject hs = new JSONObject(headersJson == null ? "{}" : headersJson);
            for (Iterator<String> it = hs.keys(); it.hasNext();) {
                String k = it.next();
                if (k.equalsIgnoreCase("cookie") || k.equalsIgnoreCase("host") || k.equalsIgnoreCase("origin") || k.equalsIgnoreCase("referer")) continue;
                c.setRequestProperty(k, hs.getString(k));
            }
            c.setRequestProperty("User-Agent", "MyWeek-Android/1");
            String ck = cookieHeader();
            if (!ck.isEmpty()) c.setRequestProperty("Cookie", ck);
            if (body != null && !body.isEmpty() && !method.equals("GET") && !method.equals("HEAD")) {
                c.setDoOutput(true);
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = c.getOutputStream()) { os.write(bytes); }
            }
            int status = c.getResponseCode();
            storeCookies(c.getHeaderFields().get("Set-Cookie"));
            InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            if (is != null) { byte[] buf = new byte[8192]; int n; while ((n = is.read(buf)) > 0) bo.write(buf, 0, n); is.close(); }
            String ctype = c.getContentType() == null ? "" : c.getContentType();
            boolean text = ctype.contains("json") || ctype.startsWith("text/") || ctype.isEmpty();
            JSONObject r = new JSONObject();
            r.put("status", status);
            r.put("contentType", ctype);
            r.put("base64", !text);
            r.put("body", text ? new String(bo.toByteArray(), StandardCharsets.UTF_8) : Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
            out = r.toString();
        } catch (Exception e) {
            out = "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
        }
        final String js = "window.__nativeResolve(" + JSONObject.quote(id) + "," + JSONObject.quote(out) + ")";
        activity.runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(js, null); } });
    }
}
