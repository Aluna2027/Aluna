package network.aluna.app;

import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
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
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            app.onActivity(activity -> {
                assertEquals(PREVIEW, activity.getBridge().getServerUrl());
                WebView view = activity.getBridge().getWebView();
                assertFalse(CookieManager.getInstance().acceptThirdPartyCookies(view));
                view.loadUrl(PREVIEW + "/login");
            });
            String result = "";
            for (int attempt = 0; attempt < 30; attempt++) {
                AtomicReference<String> observed = new AtomicReference<>("");
                CountDownLatch done = new CountDownLatch(1);
                app.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(
                    "(() => { if (location.origin !== '" + PREVIEW + "' || document.readyState !== 'complete') return 'waiting';" +
                    "const text=document.body?.innerText || '';" +
                    "if (/Authentication Required|Vercel Authentication/i.test(text)) return 'vercel-auth';" +
                    "if (document.querySelector('input[type=password]')) return 'aluna-login';" +
                    "return 'unclassified'; })()", value -> { observed.set(value); done.countDown(); }));
                assertTrue(done.await(4, TimeUnit.SECONDS));
                result = observed.get();
                if (result.equals("\"vercel-auth\"") || result.equals("\"aluna-login\"")) break;
                Thread.sleep(1000);
            }
            Log.i(TAG, "WebView " + PREVIEW + "/login classified as " + result);
            assertTrue("Expected a recognized same-origin page, got " + result,
                result.equals("\"vercel-auth\"") || result.equals("\"aluna-login\""));
        }
    }
}
