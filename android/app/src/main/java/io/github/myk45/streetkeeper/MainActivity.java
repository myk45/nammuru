package io.github.myk45.streetkeeper;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

/** Shows the bundled web app on a private https origin, so it is a secure context. */
public class MainActivity extends Activity {
    /** .invalid never resolves, so nothing on the network can pose as this origin. */
    private static final String HOST = "streetkeeper.invalid";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final long DAY = 86400000L;
    private WebView web;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private ValueCallback<Uri[]> fileCallback;
    private String shotName;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        PhotoProvider.clear(this, "shot-", 0);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);   // picked photos still work; pages cannot read content:// themselves
        web.addJavascriptInterface(new Bridge(), "SkAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(HOME);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.skBack && skBack())", r -> { if (!"true".equals(r)) finish(); });
    }

    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private void open(Uri u) {
        String scheme = String.valueOf(u.getScheme());
        String action = scheme.equals("tel") ? Intent.ACTION_DIAL : scheme.equals("sms") || scheme.equals("mailto") ? Intent.ACTION_SENDTO
            : scheme.equals("https") ? Intent.ACTION_VIEW : null;
        if (action == null) return;
        try { startActivity(new Intent(action, u)); }
        catch (ActivityNotFoundException e) { Toast.makeText(this, "No app on this phone can open that.", Toast.LENGTH_LONG).show(); }
    }

    public class Bridge {
        @JavascriptInterface public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(i, null)));
        }
        /* Android's print screen, which can also save a PDF. */
        @JavascriptInterface public void print(String title) {
            runOnUiThread(() -> getSystemService(android.print.PrintManager.class).print(title, web.createPrintDocumentAdapter(title), null));
        }
        /* The WebView refuses clipboard access to the page. */
        @JavascriptInterface public void copy(String text) {
            android.content.ClipData c = android.content.ClipData.newPlainText("Streetkeeper", text);
            android.os.PersistableBundle b = new android.os.PersistableBundle();
            b.putBoolean("android.content.extra.IS_SENSITIVE", true);   // hides the preview on Android 13+
            c.getDescription().setExtras(b);
            runOnUiThread(() -> getSystemService(android.content.ClipboardManager.class).setPrimaryClip(c));
        }
        @JavascriptInterface public void sendPhoto(String how, String to, String subject, String text, String jpg, String link) {
            byte[] b = Base64.decode(jpg, Base64.DEFAULT);
            runOnUiThread(() -> MainActivity.this.sendPhoto(how, to, subject, text, b, link));
        }
    }

    /** Opens WhatsApp or an email app with the picture attached; without one, falls back to the plain link. */
    private void sendPhoto(String how, String to, String subject, String text, byte[] jpg, String link) {
        String name = "send-" + System.currentTimeMillis() + ".jpg";
        PhotoProvider.clear(this, "send-", DAY);
        try (OutputStream o = new FileOutputStream(PhotoProvider.file(this, name))) { o.write(jpg); }
        catch (IOException e) { open(Uri.parse(link)); return; }
        Uri u = PhotoProvider.uri(name);
        Intent i = new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, u)
            .putExtra(Intent.EXTRA_TEXT, text).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri(null, u));
        if (how.equals("Email")) {
            i.putExtra(Intent.EXTRA_EMAIL, new String[]{to}).putExtra(Intent.EXTRA_SUBJECT, subject);
            i.setSelector(new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")));   // email apps only
            if (start(i)) return;
        } else {
            i.putExtra("jid", to + "@s.whatsapp.net");   // opens that person's chat
            if (start(i.setPackage("com.whatsapp")) || start(i.setPackage("com.whatsapp.w4b"))) return;
        }
        open(Uri.parse(link));
    }
    private boolean start(Intent i) {
        try { startActivity(i); return true; } catch (ActivityNotFoundException e) { return false; }
    }

    private class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String p = String.valueOf(u.getPath());
            try {
                return new WebResourceResponse(mime(p), "utf-8", getAssets().open("web" + p));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (HOST.equals(r.getUrl().getHost())) return false;
            open(r.getUrl());
            return true;
        }
        /* Android may stop the page's process to free memory. Start afresh instead of crashing. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/json";
    }

    private class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = cb;
            PhotoProvider.clear(MainActivity.this, "shot-", 0);   // the page has already copied earlier ones
            shotName = "shot-" + System.currentTimeMillis() + ".jpg";
            Uri out = PhotoProvider.uri(shotName);
            Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, out)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            cam.setClipData(ClipData.newRawUri(null, out));
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(Intent.createChooser(pick, "Add a photo").putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam}), 2);
            return true;
        }

        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!("https://" + HOST + "/").equals(origin.endsWith("/") ? origin : origin + "/")) { cb.invoke(origin, false, false); return; }
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
            geoOrigin = origin; geoCallback = cb;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != 2 || fileCallback == null) return;
        Uri u = data == null ? null : data.getData();
        // The camera returns no address; it wrote to the file we lent it.
        if (u == null && PhotoProvider.file(this, shotName).length() > 0) u = PhotoProvider.uri(shotName);
        fileCallback.onReceiveValue(result == RESULT_OK && u != null ? new Uri[]{u} : null);
        fileCallback = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] res) {
        super.onRequestPermissionsResult(code, names, res);
        if (geoCallback == null) return;
        boolean ok = false;
        for (int r : res) ok |= r == PackageManager.PERMISSION_GRANTED;
        geoCallback.invoke(geoOrigin, ok, false);
        geoCallback = null;
    }
}
