package network.aluna.app;

import android.os.ParcelFileDescriptor;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.junit.Test;
import org.junit.runner.RunWith;

import static androidx.test.espresso.Espresso.onView;

import static androidx.test.espresso.action.ViewActions.click;
import static androidx.test.espresso.action.ViewActions.pressBack;
import static androidx.test.espresso.assertion.ViewAssertions.matches;
import static androidx.test.espresso.matcher.RootMatchers.isDialog;
import static androidx.test.espresso.matcher.ViewMatchers.isDisplayed;
import static androidx.test.espresso.matcher.ViewMatchers.withText;
import static androidx.test.espresso.matcher.ViewMatchers.withHint;
import static androidx.test.espresso.matcher.ViewMatchers.hasFocus;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class PreviewTest {
    private static final String PREVIEW = "https://" + PreviewAccess.HOST;
    private static final String TAG = "AlunaAcceptance";

    @Test public void previewProtectionPromptsWithoutLoadingSsoInWebView() throws Exception {
        HttpsURLConnection edge = (HttpsURLConnection) URI.create(PREVIEW + "/login").toURL().openConnection();
        edge.setInstanceFollowRedirects(false);
        edge.setConnectTimeout(15000);
        edge.setReadTimeout(15000);
        try {
            int status = edge.getResponseCode();
            String location = edge.getHeaderField("Location");
            assertNotNull("Vercel should provide an authentication redirect", location);
            URI destination = URI.create(location);
            Log.i(TAG, "WebView preflight HTTP=" + status + " destination=" + destination.getScheme()
                + "://" + destination.getHost() + destination.getRawPath());
            assertEquals(302, status);
            assertEquals("https", destination.getScheme());
            assertEquals("vercel.com", destination.getHost());
            assertEquals("/sso-api", destination.getPath());
            String query = destination.getRawQuery();
            assertNotNull(query);
            assertTrue(query.contains("url=" + java.net.URLEncoder.encode(PREVIEW + "/login", StandardCharsets.UTF_8.name()))
                || URLDecoder.decode(query, StandardCharsets.UTF_8.name()).contains("url=" + PREVIEW + "/login"));
        } finally {
            edge.disconnect();
        }

        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            app.onActivity(activity -> {
                assertEquals(PREVIEW, activity.getBridge().getServerUrl());
                WebView view = activity.getBridge().getWebView();
                assertFalse(CookieManager.getInstance().acceptThirdPartyCookies(view));
                view.loadUrl(PREVIEW + "/login");
            });

            // Wait for the real Vercel redirect and native prompt, not merely a started navigation.
            AssertionError pending = new AssertionError("Expected the native Preview access prompt");
            for (int attempt = 0; attempt < 30; attempt++) {
                try {
                    onView(withText("Protected Aluna Preview")).inRoot(isDialog()).check(matches(isDisplayed()));
                    pending = null;
                    break;
                } catch (androidx.test.espresso.NoMatchingRootException | androidx.test.espresso.NoMatchingViewException | AssertionError error) {
                    pending = new AssertionError("Expected the native Preview access prompt", error);
                    Thread.sleep(1000);
                }
            }
            if (pending != null) throw pending;
            Log.i(TAG, "WebView native access prompt shown for " + PREVIEW + "/login");
            onView(withHint("Vercel share link")).inRoot(isDialog()).perform(click()).check(matches(hasFocus()));
            if (waitForKeyboard(true)) {
                onView(withHint("Vercel share link")).inRoot(isDialog()).perform(pressBack());
                assertTrue("Android Back should hide the soft keyboard", waitForKeyboard(false));
                onView(withHint("Vercel share link")).inRoot(isDialog()).check(matches(isDisplayed()));
                Log.i(TAG, "Native Preview input stays visible with the keyboard and after Android Back dismisses it");
            } else {
                // Floating dialogs may report no IME insets, and some ATD images
                // do not display a soft keyboard. Do not claim that IME ran.
                Log.i(TAG, "Native Preview input focus verified. Soft keyboard and Back not verified");
            }
        }
    }

    private static boolean waitForKeyboard(boolean expected) throws Exception {
        int consecutive = 0;
        for (int attempt = 0; attempt < 24; attempt++) {
            String state = shell("dumpsys input_method");
            // Use the system's IME state when available. The input view can remain
            // marked as shown in the IME process after its window has been hidden.
            String field = state.contains("mInputShown=") ? "mInputShown=" : "mIsInputViewShown=";
            boolean matches = state.contains(field + expected);
            consecutive = matches ? consecutive + 1 : 0;
            if (consecutive == 2) return true;
            Thread.sleep(250);
        }
        return false;
    }

    private static String shell(String command) throws Exception {
        try (ParcelFileDescriptor.AutoCloseInputStream input = new ParcelFileDescriptor.AutoCloseInputStream(
            InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command))) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
