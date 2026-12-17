package com.adscreen.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.net.URLEncoder;

public class MainActivity extends Activity {
    public static final String PREFS_NAME = "adscreen_tv_prefs";
    public static final String KEY_SERVER_URL = "server_url";
    public static final String KEY_BRANCH_ID = "branch_id";
    public static final String KEY_TV_NAME = "tv_name";
    public static final String KEY_SCREEN_KEY = "screen_key";
    public static final String KEY_AUTO_START = "auto_start";
    private static final String DEFAULT_TEST_URL = "http://10.10.10.72:8088";

    private WebView webView;
    private ScrollView setupOverlay;
    private LinearLayout retryOverlay;
    private TextView txtRetryStatus;
    private TextView txtRetryUrl;
    private EditText edtServerUrl;
    private EditText edtBranchId;
    private EditText edtTvName;
    private EditText edtScreenKey;
    private CheckBox chkAutoStart;
    private Button btnStartSignage;
    private Button btnOverlayPerm;
    private Button btnRetryNow;
    private Button btnRetrySettings;
    private View cornerHotspot;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String currentTargetUrl = "";
    private boolean pageHadError = false;
    private long lastBackPressMs = 0L;
    private int cornerTapCount = 0;
    private long lastCornerTapMs = 0L;

    private final Runnable autoRetryRunnable = new Runnable() {
        @Override
        public void run() {
            if (retryOverlay.getVisibility() == View.VISIBLE && !currentTargetUrl.isEmpty()) {
                loadSignageUrl(currentTargetUrl);
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Always keep TV screen awake (never dim or enter screensaver)
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webView);
        setupOverlay = findViewById(R.id.setupOverlay);
        retryOverlay = findViewById(R.id.retryOverlay);
        txtRetryStatus = findViewById(R.id.txtRetryStatus);
        txtRetryUrl = findViewById(R.id.txtRetryUrl);
        edtServerUrl = findViewById(R.id.edtServerUrl);
        edtBranchId = findViewById(R.id.edtBranchId);
        edtTvName = findViewById(R.id.edtTvName);
        edtScreenKey = findViewById(R.id.edtScreenKey);
        chkAutoStart = findViewById(R.id.chkAutoStart);
        btnStartSignage = findViewById(R.id.btnStartSignage);
        btnOverlayPerm = findViewById(R.id.btnOverlayPerm);
        btnRetryNow = findViewById(R.id.btnRetryNow);
        btnRetrySettings = findViewById(R.id.btnRetrySettings);
        cornerHotspot = findViewById(R.id.cornerHotspot);

        configureWebView();
        bindEvents();
        applyImmersiveMode();

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String savedServer = prefs.getString(KEY_SERVER_URL, "");
        if (savedServer == null || savedServer.trim().isEmpty()) {
            showSetupScreen();
        } else {
            startPlaybackFromPrefs();
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        webView.setBackgroundColor(Color.BLACK);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        String defaultUa = ws.getUserAgentString();
        ws.setUserAgentString(defaultUa + " AdScreenTV/1.0 Android");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                // Return a 1x1 black pixel so Android WebView never flashes its giant default play icon
                Bitmap bmp = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                bmp.eraseColor(Color.BLACK);
                return bmp;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!pageHadError && setupOverlay.getVisibility() != View.VISIBLE) {
                    handler.removeCallbacks(autoRetryRunnable);
                    retryOverlay.setVisibility(View.GONE);
                    webView.setVisibility(View.VISIBLE);
                    applyImmersiveMode();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    CharSequence desc = error != null ? error.getDescription() : "";
                    handleConnectionError(desc != null ? desc.toString() : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                super.onReceivedError(view, errorCode, description, failingUrl);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                    handleConnectionError(description != null ? description : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
                }
            }
        });
    }

    private void bindEvents() {
        btnStartSignage.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                saveSetupAndStart();
            }
        });

        btnOverlayPerm.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openOverlayPermissionSettings();
            }
        });

        btnRetryNow.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                handler.removeCallbacks(autoRetryRunnable);
                if (!currentTargetUrl.isEmpty()) {
                    loadSignageUrl(currentTargetUrl);
                }
            }
        });

        btnRetrySettings.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                handler.removeCallbacks(autoRetryRunnable);
                showSetupScreen();
            }
        });

        cornerHotspot.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                long now = System.currentTimeMillis();
                if (now - lastCornerTapMs > 2000L) {
                    cornerTapCount = 0;
                }
                lastCornerTapMs = now;
                cornerTapCount++;
                if (cornerTapCount >= 5) {
                    cornerTapCount = 0;
                    showQuickMenu();
                }
            }
        });
    }

    private void showSetupScreen() {
        handler.removeCallbacks(autoRetryRunnable);
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String savedUrl = prefs.getString(KEY_SERVER_URL, "");
        edtServerUrl.setText(savedUrl.isEmpty() ? DEFAULT_TEST_URL : savedUrl);
        edtBranchId.setText(prefs.getString(KEY_BRANCH_ID, ""));
        edtTvName.setText(prefs.getString(KEY_TV_NAME, ""));
        edtScreenKey.setText(prefs.getString(KEY_SCREEN_KEY, ""));
        chkAutoStart.setChecked(prefs.getBoolean(KEY_AUTO_START, true));

        retryOverlay.setVisibility(View.GONE);
        setupOverlay.setVisibility(View.VISIBLE);
        btnStartSignage.requestFocus();
    }

    private void saveSetupAndStart() {
        String rawUrl = edtServerUrl.getText().toString().trim();
        if (rawUrl.isEmpty()) {
            Toast.makeText(this, "กรุณากรอกลิงก์เซิร์ฟเวอร์", Toast.LENGTH_SHORT).show();
            edtServerUrl.requestFocus();
            return;
        }
        if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) {
            rawUrl = "http://" + rawUrl;
        }

        SharedPreferences.Editor ed = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit();
        ed.putString(KEY_SERVER_URL, rawUrl);
        ed.putString(KEY_BRANCH_ID, edtBranchId.getText().toString().trim());
        ed.putString(KEY_TV_NAME, edtTvName.getText().toString().trim());
        ed.putString(KEY_SCREEN_KEY, edtScreenKey.getText().toString().trim());
        ed.putBoolean(KEY_AUTO_START, chkAutoStart.isChecked());
        ed.apply();

        startPlaybackFromPrefs();
    }

    private void startPlaybackFromPrefs() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String rawUrl = prefs.getString(KEY_SERVER_URL, "").trim();
        String branchId = prefs.getString(KEY_BRANCH_ID, "").trim();
        String tvName = prefs.getString(KEY_TV_NAME, "").trim();
        String screenKey = prefs.getString(KEY_SCREEN_KEY, "").trim();

        currentTargetUrl = buildFinalScreenUrl(rawUrl, branchId, tvName, screenKey);
        setupOverlay.setVisibility(View.GONE);
        loadSignageUrl(currentTargetUrl);
    }

    private String buildFinalScreenUrl(String rawUrl, String branchId, String tvName, String screenKey) {
        String url = rawUrl;
        while (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }

        // If user entered only base domain/IP (e.g. https://ads.company.com), append /screen
        if (!url.contains("/screen")) {
            url = url + "/screen";
        }

        StringBuilder sb = new StringBuilder(url);
        boolean hasQuery = url.contains("?");

        if (!branchId.isEmpty() && !url.contains("group=")) {
            sb.append(hasQuery ? "&" : "?").append("group=").append(urlEncode(branchId));
            hasQuery = true;
        }
        if (!tvName.isEmpty() && !url.contains("name=")) {
            sb.append(hasQuery ? "&" : "?").append("name=").append(urlEncode(tvName));
            hasQuery = true;
        }
        if (!screenKey.isEmpty() && !url.contains("key=")) {
            sb.append(hasQuery ? "&" : "?").append("key=").append(urlEncode(screenKey));
        }

        return sb.toString();
    }

    private String urlEncode(String val) {
        try {
            return URLEncoder.encode(val, "UTF-8");
        } catch (Exception e) {
            return val;
        }
    }

    private void loadSignageUrl(String url) {
        pageHadError = false;
        txtRetryUrl.setText(url);
        webView.loadUrl(url);
        applyImmersiveMode();
    }

    private void handleConnectionError(String detail) {
        if (setupOverlay.getVisibility() == View.VISIBLE) return;
        pageHadError = true;
        txtRetryStatus.setText("กำลังรอเชื่อมต่อเซิร์ฟเวอร์... (ลองใหม่อัตโนมัติทุก 5 วินาที)\n" + detail);
        txtRetryUrl.setText(currentTargetUrl);
        retryOverlay.setVisibility(View.VISIBLE);
        btnRetryNow.requestFocus();

        handler.removeCallbacks(autoRetryRunnable);
        handler.postDelayed(autoRetryRunnable, 5000L);
    }

    private void showQuickMenu() {
        final String[] options = new String[]{
                "⚙️ ตั้งค่าลิงก์ / สาขา / ชื่อทีวี",
                "↻ รีเฟรชหน้าจอโฆษณา",
                "🔓 ตั้งค่าสิทธิ์เปิดเองตอนเปิดกล่อง (Auto-Start)",
                "✕ ปิดเมนู (กลับไปฉายต่อ)"
        };

        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("เมนู AdScreen TV")
                .setItems(options, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (which == 0) {
                            showSetupScreen();
                        } else if (which == 1) {
                            if (!currentTargetUrl.isEmpty()) {
                                loadSignageUrl(currentTargetUrl);
                            }
                        } else if (which == 2) {
                            openOverlayPermissionSettings();
                        } else {
                            applyImmersiveMode();
                        }
                    }
                })
                .setOnCancelListener(new DialogInterface.OnCancelListener() {
                    @Override
                    public void onCancel(DialogInterface d) {
                        applyImmersiveMode();
                    }
                })
                .show();
    }

    private void openOverlayPermissionSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (Settings.canDrawOverlays(this)) {
                Toast.makeText(this, "อนุญาตสิทธิ์เปิดเองอัตโนมัติ (Auto-Start) เรียบร้อยแล้ว", Toast.LENGTH_SHORT).show();
                return;
            }
            try {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getPackageName())
                );
                startActivity(intent);
            } catch (Exception e) {
                Toast.makeText(this, "กล่องรุ่นนี้ไม่รองรับหน้าตั้งค่าสิทธิ์อัตโนมัติ (สามารถเปิดใช้งานได้ปกติ)", Toast.LENGTH_LONG).show();
            }
        } else {
            Toast.makeText(this, "Android รุ่นนี้รองรับ Auto-Start อัตโนมัติอยู่แล้ว", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (setupOverlay.getVisibility() == View.VISIBLE) {
            if (keyCode == KeyEvent.KEYCODE_BACK && !currentTargetUrl.isEmpty()) {
                setupOverlay.setVisibility(View.GONE);
                applyImmersiveMode();
                return true;
            }
            return super.onKeyDown(keyCode, event);
        }

        if (keyCode == KeyEvent.KEYCODE_MENU
                || keyCode == KeyEvent.KEYCODE_INFO
                || keyCode == KeyEvent.KEYCODE_SETTINGS) {
            showQuickMenu();
            return true;
        }

        if (keyCode == KeyEvent.KEYCODE_BACK) {
            long now = System.currentTimeMillis();
            if (now - lastBackPressMs < 2000L) {
                lastBackPressMs = 0L;
                showQuickMenu();
            } else {
                lastBackPressMs = now;
                Toast.makeText(this, "กดปุ่มย้อนกลับอีกครั้งเพื่อเปิดเมนูตั้งค่า", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        return super.onKeyDown(keyCode, event);
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveMode() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && setupOverlay.getVisibility() != View.VISIBLE) {
            applyImmersiveMode();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        if (setupOverlay.getVisibility() != View.VISIBLE) {
            applyImmersiveMode();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(autoRetryRunnable);
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
