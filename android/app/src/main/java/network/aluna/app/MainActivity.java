package network.aluna.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    protected void load() {
        super.load();
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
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
}
