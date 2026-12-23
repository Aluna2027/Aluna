package network.aluna.app;

import android.net.Uri;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import com.getcapacitor.WebViewListener;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.net.URI;
import javax.net.ssl.HttpsURLConnection;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class PreviewTest {
    private static final String PREVIEW = "https://aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app";
    private static final String TAG = "AlunaAcceptance";

    @Test public void installedWebViewReachesPreview() throws Exception {
        HttpsURLConnection edge = (HttpsURLConnection) URI.create(PREVIEW + "/login").toURL().openConnection();
        edge.setInstanceFollowRedirects(false);
        edge.setConnectTimeout(10000);
        edge.setReadTimeout(10000);
        String preflight;
        try {
            preflight = "HTTP " + edge.getResponseCode();
        } catch (java.io.IOException error) {
            preflight = error.getClass().getSimpleName();
        } finally {
            edge.disconnect();
        }
        AtomicReference<String> committedOrigin = new AtomicReference<>("none");
        AtomicReference<String> urlOrigin = new AtomicReference<>("none");
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            app.onActivity(activity -> {
                assertEquals(PREVIEW, activity.getBridge().getServerUrl());
                WebView view = activity.getBridge().getWebView();
                assertFalse(CookieManager.getInstance().acceptThirdPartyCookies(view));
                activity.getBridge().addWebViewListener(new WebViewListener() {
                    @Override public void onPageCommitVisible(WebView webView, String url) {
                        Uri uri = Uri.parse(url);
                        committedOrigin.set(uri.getScheme() + "://" + uri.getHost());
                    }
                });
                view.loadUrl(PREVIEW + "/login");
            });
            String result = "";
            for (int attempt = 0; attempt < 30; attempt++) {
                AtomicReference<String> observed = new AtomicReference<>("");
                CountDownLatch done = new CountDownLatch(1);
                app.onActivity(activity -> {
                    WebView view = activity.getBridge().getWebView();
                    String current = view.getUrl();
                    if (current != null) {
                        Uri uri = Uri.parse(current);
                        urlOrigin.set(uri.getScheme() + "://" + uri.getHost());
                    }
                    view.evaluateJavascript(
                    "(() => { if (location.origin !== '" + PREVIEW + "') return 'waiting';" +
                    "const text=document.body?.innerText || '';" +
                    "if (/Authentication Required|Vercel Authentication/i.test(text)) return 'vercel-auth';" +
                    "if (document.querySelector('input[type=password]')) return 'aluna-login';" +
                    "return document.readyState; })()", value -> { observed.set(value); done.countDown(); });
                });
                assertTrue(done.await(4, TimeUnit.SECONDS));
                result = observed.get();
                if (result.equals("\"vercel-auth\"") || result.equals("\"aluna-login\"")) break;
                Thread.sleep(1000);
            }
            Log.i(TAG, "WebView " + PREVIEW + "/login classified as " + result + " topOrigin=" + urlOrigin.get() + " committedOrigin=" + committedOrigin.get() + " preflight=" + preflight);
            assertTrue("Expected a recognized same-origin page, got " + result,
                result.equals("\"vercel-auth\"") || result.equals("\"aluna-login\""));
        }
    }
}
