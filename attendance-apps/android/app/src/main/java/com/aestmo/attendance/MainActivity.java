package com.aestmo.attendance;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** Aestmo Attendance in its own window, with the camera, file picking and saving. */
public class MainActivity extends Activity {
    private static final String HOST = "nexus.aestmo.com", HOME = "https://nexus.aestmo.com/attendance/";
    private static final int REQ_FILE = 11, REQ_CAM = 12;
    private WebView web;
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pending;
    private OutputStream out;
    private String outName = "";

    private static boolean ours(Uri u) {
        return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/attendance/");
    }

    private boolean hasCam() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(0xFF0F2F7A);
        getWindow().setNavigationBarColor(0xFF0F2F7A);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0F2F7A);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " AestmoAttendanceApp/1");
        web.addJavascriptInterface(new Bridge(), "AestmoApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (ours(r.getUrl())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception e) { /* no app for this link */ }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                v.loadData("<body style='margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:%230f2f7a;color:white;font:18px sans-serif'><h2>No internet</h2><p>The app opens by itself when the connection is back.</p>", "text/html", "utf-8");
                v.postDelayed(new Runnable() { @Override public void run() { web.loadUrl(HOME); } }, 15000);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest q) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        boolean cam = false;
                        for (String x : q.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x)) cam = true;
                        if (!cam || !HOST.equals(q.getOrigin().getHost())) { q.deny(); return; }
                        if (hasCam()) { q.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); return; }
                        if (pending != null) pending.deny();
                        pending = q;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM);
                    }
                });
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest q) { if (pending == q) pending = null; }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "Choose file"), REQ_FILE); } catch (Exception e) { fileCb = null; return false; }
                return true;
            }
        });
        web.loadUrl(HOME);
    }

    private class Bridge {
        @JavascriptInterface
        public int version() { return 1; }

        /** The scanning tablet keeps its screen on. */
        @JavascriptInterface
        public void keepOn(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
            });
        }

        @JavascriptInterface
        public synchronized boolean begin(String name, String mime) {
            try {
                outName = name == null || name.isEmpty() ? "file" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues c = new ContentValues();
                    c.put(MediaStore.MediaColumns.DISPLAY_NAME, outName);
                    c.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Aestmo Attendance");
                    Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c);
                    out = u == null ? null : getContentResolver().openOutputStream(u);
                } else {
                    out = new FileOutputStream(new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), outName));
                }
                return out != null;
            } catch (Exception e) { out = null; return false; }
        }

        @JavascriptInterface
        public synchronized boolean chunk(String b64) {
            try { out.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public synchronized void end() {
            try { if (out != null) out.close(); } catch (Exception e) { /* ignore */ }
            out = null;
            runOnUiThread(new Runnable() { @Override public void run() { Toast.makeText(MainActivity.this, "Saved in Downloads: " + outName, Toast.LENGTH_LONG).show(); } });
        }
    }

    @Override
    protected void onActivityResult(int q, int res, Intent d) {
        super.onActivityResult(q, res, d);
        if (q != REQ_FILE || fileCb == null) return;
        fileCb.onReceiveValue(res == RESULT_OK && d != null && d.getData() != null ? new Uri[]{d.getData()} : null);
        fileCb = null;
    }

    @Override
    public void onRequestPermissionsResult(int q, String[] p, int[] g) {
        super.onRequestPermissionsResult(q, p, g);
        if (q != REQ_CAM || pending == null) return;
        if (hasCam()) pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else { pending.deny(); Toast.makeText(this, "Allow the camera for Aestmo Attendance in the tablet's settings.", Toast.LENGTH_LONG).show(); }
        pending = null;
    }

    @Override
    public void onBackPressed() { moveTaskToBack(true); }

    @Override
    protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

    @Override
    protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
}
