package network.aluna.app;

import android.app.AlertDialog;
import android.net.Uri;
import android.text.InputType;
import android.util.Log;
import android.widget.EditText;
import android.view.ViewGroup;
import android.graphics.Color;
import com.getcapacitor.WebViewListener;
import java.net.URI;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    private static boolean coldStart = true;
    private AlertDialog previewDialog;
    private NeonLaunchView launchView;
    private WebView pendingPreview;
    private boolean foreground;
    private boolean presentationComplete;
    private boolean pageCommitted;
    private boolean startupTimedOut;
    private final Runnable startupTimeout = () -> {
        startupTimedOut = true;
        if (BuildConfig.DEBUG) Log.i("AlunaStartup", "startup timeout reached");
        advanceStartup();
    };

    private void advanceStartup() {
        if (launchView != null && presentationComplete &&
            (pageCommitted || pendingPreview != null || startupTimedOut)) {
            finishStartup();
        }
        if (launchView == null && foreground && pendingPreview != null) {
            WebView view = pendingPreview;
            pendingPreview = null;
            requestPreviewAccess(view);
        }
    }

    private void finishStartup() {
        if (launchView == null) return;
        launchView.removeCallbacks(startupTimeout);
        if (launchView.getParent() instanceof ViewGroup parent) parent.removeView(launchView);
        launchView = null;
        if (BuildConfig.DEBUG) Log.i("AlunaStartup", "cover removed");
    }

    private void requestPreviewAccess(WebView view) {
        if (isFinishing() || isDestroyed() || (previewDialog != null && previewDialog.isShowing())) return;
        EditText link = new EditText(this);
        link.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        link.setSaveEnabled(false);
        link.setHint("Vercel share link");
        previewDialog = new AlertDialog.Builder(this)
            .setTitle("Protected Aluna Preview")
            .setMessage("Paste a temporary Vercel share link for this exact Preview host. The link stays in this WebView.")
            .setView(link)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Open Preview", null)
            .create();
        previewDialog.show();
        if (BuildConfig.DEBUG) Log.i("AlunaStartup", "preview prompt shown");
        previewDialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            URI accepted = PreviewAccess.shareLink(link.getText().toString(), URI.create(bridge.getServerUrl()));
            if (accepted == null) {
                link.setError("Use a Vercel share link for " + Uri.parse(bridge.getServerUrl()).getHost());
                return;
            }
            link.setText("");
            previewDialog.dismiss();
            view.loadUrl(accepted.toASCIIString());
        });
    }
    @Override
    protected void load() {
        boolean showLaunchView = coldStart;
        coldStart = false;
        if (showLaunchView) {
            bridgeBuilder.addWebViewListener(new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    pageCommitted = true;
                    if (BuildConfig.DEBUG && launchView != null) Log.i("AlunaStartup", "page committed");
                    advanceStartup();
                }
            });
        }
        super.load();
        if (showLaunchView) {
            launchView = new NeonLaunchView(this, () -> {
                presentationComplete = true;
                advanceStartup();
            });
            addContentView(launchView, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            launchView.postDelayed(startupTimeout, NeonIgnition.MAX_OVERLAY_MS);
        }
        bridge.getWebView().setBackgroundColor(Color.BLACK);
        CookieManager.getInstance().setAcceptThirdPartyCookies(bridge.getWebView(), false);
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                // Render the Preview's own access page so an authorized tester can sign in.
                if (request.isForMainFrame() && (error.getStatusCode() == 401 || error.getStatusCode() == 403)) return;
                super.onReceivedHttpError(view, request, error);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!"https".equals(url.getScheme()) || url.getUserInfo() != null ||
                    (url.getPort() != -1 && url.getPort() != 443)) return true;
                if (BuildConfig.DEBUG && request.isForMainFrame()
                    && PreviewAccess.isPreviewHost(Uri.parse(bridge.getServerUrl()).getHost())
                    && "vercel.com".equals(url.getHost()) && "/sso-api".equals(url.getEncodedPath())) {
                    // Vercel's normal sign-in runs on a different origin with a separate cookie jar.
                    // Keep the bridge on its Preview origin and let the owner authorize this WebView.
                    view.post(() -> {
                        Log.i("AlunaStartup", "preview access required");
                        pendingPreview = view;
                        advanceStartup();
                    });
                    return true;
                }
                // Only user gestures can hand off to another application.
                if (!Uri.parse(getBridge().getServerUrl()).getHost().equals(url.getHost()) &&
                    (!request.isForMainFrame() || !request.hasGesture())) return true;
                return super.shouldOverrideUrlLoading(view, request);
            }
        });
    }

    @Override
    public void onPause() {
        foreground = false;
        super.onPause();
    }

    @Override
    public void onStop() {
        finishStartup();
        super.onStop();
        CookieManager.getInstance().flush();
    }

    @Override
    public void onResume() {
        super.onResume();
        foreground = true;
        advanceStartup();
        if (bridge == null) return;
        WebView view = bridge.getWebView();
        if (bridge.getErrorUrl() != null && bridge.getErrorUrl().equals(view.getUrl())) {
            // Recover at the configured entry point. Never replay a failed request.
            view.loadUrl(bridge.getServerUrl());
        }
    }

    @Override
    public void onDestroy() {
        foreground = false;
        pendingPreview = null;
        finishStartup();
        if (previewDialog != null) previewDialog.dismiss();
        super.onDestroy();
    }
}
