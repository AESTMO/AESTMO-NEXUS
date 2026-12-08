package com.aestmo.nexus;

import android.Manifest;
import android.app.Activity;
import android.app.Dialog;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.LinearLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** Aestmo Nexus for Android: the Nexus web app in its own window (no browser), with camera, file picking, saving and printing. */
public class MainActivity extends Activity {
    private static final String HOME = "https://nexus.aestmo.com/";
    private static final int REQ_FILE = 11, REQ_CAM = 12;

    private WebView web;
    /** HHT only: the built-in scanner types the code and presses Enter. This sends each scan to the screen that is open,
     *  even when no box is selected, hides the camera boxes and keeps the on-screen keyboard away from the scan boxes. */
    private static final String HHT_JS = "(function(){if(window.__nxHht)return;window.__nxHht=1;"
        + "try{document.documentElement.classList.add('nxhht');var st=document.createElement('style');"
        + "st.textContent='.mscam,#mPcsBtn,#camToggle,#photoBtn,#video{display:none !important}';document.head.appendChild(st);}catch(e){}"
        + "function g(i){return document.getElementById(i);}"
        + "function route(c){var s=document.querySelector('.wrap > section.on'),id=s?s.id:'';"
        + "if(id==='scan'&&window.nxScanHook&&window.nxScanHook(c,true))return;"
        + "if(id==='scanpcs'&&g('scIn')&&g('scGo')){g('scIn').value=c;g('scGo').click();return;}"
        + "if(id==='hht'&&g('hhtScan')&&g('hhtAdd')){g('hhtScan').value=c;g('hhtAdd').click();return;}"
        + "var f=document.querySelector('.wrap > section.on input[type=text]:not([readonly])');"
        + "if(f&&f.offsetParent){f.focus();f.value=c;f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,which:13,bubbles:true}));return;}"
        + "if(typeof lookup==='function')lookup(c);}"
        + "var buf='',last=0;document.addEventListener('keydown',function(e){var t=e.target,tag=t&&t.tagName;"
        + "if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||(t&&t.isContentEditable))return;"
        + "if(e.ctrlKey||e.altKey||e.metaKey)return;var now=Date.now();if(now-last>400)buf='';last=now;"
        + "if(e.key==='Enter'||e.key==='Tab'){if(buf.length>=3){e.preventDefault();var c=buf;buf='';route(c);}else buf='';return;}"
        + "if(e.key&&e.key.length===1)buf+=e.key;},true);"
        + "setInterval(function(){['mSkuIn','scIn','hhtScan'].forEach(function(i){var x=g(i);if(x&&x.getAttribute('inputmode')!=='none')x.setAttribute('inputmode','none');});},1500);"
        + "})();";
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingPerm;
    private OutputStream curOut;
    private String curName = "";
    private View splash;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(0xFF0B1220);
        getWindow().setNavigationBarColor(0xFF0B1220);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B1220);
        FrameLayout root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        splash = makeSplash();
        root.addView(splash, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        setup(web, null);
        if (saved != null) web.restoreState(saved); else web.loadUrl(HOME);
        // ask for the camera right when the app starts, so scanning works the first time
        if (BuildConfig.HHT) {
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);   // a handheld terminal is used all shift: do not let the screen sleep
        } else if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM + 1);
        }
        ui.postDelayed(new Runnable() {
            @Override
            public void run() { hideSplash(); }
        }, 15000);
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    /** App start screen: logo and name on the app colour, shown until Nexus itself is ready (no web page loading look). */
    private View makeSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(0xFF0B1220);
        box.setClickable(true);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        box.addView(logo, new LinearLayout.LayoutParams(dp(104), dp(104)));
        TextView name = new TextView(this);
        name.setText("Aestmo Nexus");
        name.setTextColor(0xFFFFFFFF);
        name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        name.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(18);
        box.addView(name, lp);
        TextView sub = new TextView(this);
        sub.setText("High Quality Cases & Covers");
        sub.setTextColor(0xFF9AA7BD);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        LinearLayout.LayoutParams lp2 = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp2.topMargin = dp(6);
        box.addView(sub, lp2);
        ProgressBar bar = new ProgressBar(this);
        LinearLayout.LayoutParams lp3 = new LinearLayout.LayoutParams(dp(34), dp(34));
        lp3.topMargin = dp(34);
        box.addView(bar, lp3);
        return box;
    }

    private void hideSplash() {
        final View sp = splash;
        if (sp == null) return;
        splash = null;
        sp.animate().alpha(0f).setDuration(380).withEndAction(new Runnable() {
            @Override
            public void run() {
                ViewGroup parent = (ViewGroup) sp.getParent();
                if (parent != null) parent.removeView(sp);
            }
        }).start();
    }

    private void setup(final WebView w, final Dialog owner) {
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setUseWideViewPort(true);          // honour the page's own phone layout (viewport tag)
        s.setLoadWithOverviewMode(false);    // never shrink the whole page to fit a wide table: that made everything look small
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " AestmoNexusApp/5" + (BuildConfig.HHT ? " AestmoNexusHHT/1" : ""));
        w.setInitialScale(0);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.addJavascriptInterface(new Bridge(w), "AestmoApp");
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String sc = u.getScheme() == null ? "" : u.getScheme();
                String host = u.getHost() == null ? "" : u.getHost();
                if (("https".equals(sc) || "http".equals(sc)) && "nexus.aestmo.com".equals(host)) return false;
                if ("about".equals(sc) || "blob".equals(sc) || "data".equals(sc)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no app for this link */ }
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (BuildConfig.HHT && owner == null) v.evaluateJavascript(HHT_JS, null);
                // fallback: the page tells the app when it is really ready (AestmoApp.ready); if it never does, open after a short wait
                if (owner == null) ui.postDelayed(new Runnable() {
                    @Override
                    public void run() { hideSplash(); }
                }, 6000);
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        boolean cam = false;
                        for (String res : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) cam = true;
                        if (!cam) { request.deny(); return; }
                        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            try { request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); } catch (Exception e) { /* request already answered */ }
                        } else {
                            if (pendingPerm != null) { try { pendingPerm.deny(); } catch (Exception e) { /* ignore */ } }
                            pendingPerm = request;
                            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM);
                        }
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                if (p != null && p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(i, "Choose file"), REQ_FILE);
                } catch (Exception e) {
                    fileCb = null;
                    return false;
                }
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                showPopup(resultMsg);
                return true;
            }

            @Override
            public void onCloseWindow(WebView window) {
                if (owner != null) { try { owner.dismiss(); } catch (Exception e) { /* already closed */ } }
            }
        });
        w.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                if (url != null && url.startsWith("http")) {
                    try {
                        DownloadManager.Request rq = new DownloadManager.Request(Uri.parse(url));
                        rq.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        rq.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, Uri.parse(url).getLastPathSegment());
                        ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(rq);
                        Toast.makeText(MainActivity.this, "Downloading…", Toast.LENGTH_SHORT).show();
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "Could not download", Toast.LENGTH_SHORT).show();
                    }
                }
            }
        });
    }

    /** Label / print pages that Nexus opens in a new window: shown full screen with Close and Print buttons. */
    private void showPopup(Message resultMsg) {
        final Dialog d = new Dialog(this, android.R.style.Theme_Black_NoTitleBar);
        final WebView pw = new WebView(this);
        setup(pw, d);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setBackgroundColor(0xFF0B1220);
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        Button close = new Button(this);
        close.setText("Close");
        Button print = new Button(this);
        print.setText("Print");
        bar.addView(close, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        bar.addView(print, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        col.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        col.addView(pw, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        d.setContentView(col);
        close.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { d.dismiss(); }
        });
        print.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { doPrint(pw); }
        });
        d.show();
        WebView.WebViewTransport t = (WebView.WebViewTransport) resultMsg.obj;
        t.setWebView(pw);
        resultMsg.sendToTarget();
    }

    private void doPrint(WebView w) {
        try {
            PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
            pm.print("Aestmo Nexus", w.createPrintDocumentAdapter("Aestmo Nexus"), new PrintAttributes.Builder().build());
        } catch (Exception e) {
            Toast.makeText(this, "Printing is not available on this phone", Toast.LENGTH_LONG).show();
        }
    }

    /** Called from the page (window.AestmoApp): print, and save a file in pieces into Downloads/Aestmo Nexus. */
    private class Bridge {
        private final WebView view;

        Bridge(WebView v) { view = v; }

        @JavascriptInterface
        public int version() { return BuildConfig.HHT ? 9999 : 5; }   // the HHT app must never be offered the phone app's update

        /** true when the phone has given this app the camera (asks for it when it has not). */
        @JavascriptInterface
        public boolean camera() {
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) return true;
            runOnUiThread(new Runnable() {
                @Override
                public void run() { requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM + 1); }
            });
            return false;
        }

        @JavascriptInterface
        public void ready() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { hideSplash(); }
            });
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { doPrint(view); }
            });
        }

        @JavascriptInterface
        public synchronized boolean begin(String name, String mime) {
            try {
                if (curOut != null) { try { curOut.close(); } catch (Exception e) { /* ignore */ } curOut = null; }
                String safe = (name == null || name.length() == 0) ? "file" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
                curName = safe;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                    if (mime != null && mime.length() > 0) cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Aestmo Nexus");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return false;
                    curOut = getContentResolver().openOutputStream(uri);
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = getFilesDir();
                    curOut = new FileOutputStream(new File(dir, safe));
                }
                return curOut != null;
            } catch (Exception e) {
                curOut = null;
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean chunk(String b64) {
            try {
                if (curOut == null) return false;
                curOut.write(Base64.decode(b64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public synchronized String end() {
            try { if (curOut != null) curOut.close(); } catch (Exception e) { /* ignore */ }
            curOut = null;
            final String shown = "Downloads/Aestmo Nexus/" + curName;
            runOnUiThread(new Runnable() {
                @Override
                public void run() { Toast.makeText(MainActivity.this, "Saved: " + shown, Toast.LENGTH_LONG).show(); }
            });
            return shown;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE) return;
        Uri[] res = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                res = new Uri[n];
                for (int i = 0; i < n; i++) res[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                res = new Uri[]{data.getData()};
            }
        }
        if (fileCb != null) { fileCb.onReceiveValue(res); fileCb = null; }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_CAM || pendingPerm == null) return;
        try {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingPerm.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingPerm.deny();
                Toast.makeText(this, "Camera is off for Aestmo Nexus. Allow it in the phone's app settings to scan.", Toast.LENGTH_LONG).show();
            }
        } catch (Exception e) { /* request no longer valid */ }
        pendingPerm = null;
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }
}
