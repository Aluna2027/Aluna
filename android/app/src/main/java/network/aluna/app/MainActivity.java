package network.aluna.app;

import android.app.AlertDialog;
import android.net.Uri;
import android.text.InputType;
import android.widget.EditText;
import java.net.URI;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    private AlertDialog previewDialog;

    private void requestPreviewAccess(WebView view) {
        if (isFinishing() || (previewDialog != null && previewDialog.isShowing())) return;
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
        super.load();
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
                    view.post(() -> requestPreviewAccess(view));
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
    public void onStop() {
        super.onStop();
        CookieManager.getInstance().flush();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge == null) return;
        WebView view = bridge.getWebView();
        if (bridge.getErrorUrl() != null && bridge.getErrorUrl().equals(view.getUrl())) {
            // Recover at the configured entry point. Never replay a failed request.
            view.loadUrl(bridge.getServerUrl());
        }
    }
}
