package network.aluna.app;

import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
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
