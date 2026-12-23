package network.aluna.app;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.espresso.intent.Intents;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

import static androidx.test.espresso.intent.matcher.IntentMatchers.hasAction;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class PickerTest {
    @Test public void photoSelectionReturnsUri() throws Exception {
        verifyPicker("image/jpeg", Activity.RESULT_OK);
    }

    @Test public void proofDocumentSelectionReturnsUri() throws Exception {
        verifyPicker("application/pdf", Activity.RESULT_OK);
    }

    @Test public void canceledPhotoPickerReturnsNoFile() throws Exception {
        verifyPicker("image/jpeg", Activity.RESULT_CANCELED);
    }

    private void verifyPicker(String mime, int resultCode) throws Exception {
        Uri fixture = Uri.parse("content://network.aluna.app.test/synthetic-selection");
        AtomicReference<Uri[]> result = new AtomicReference<>();
        CountDownLatch returned = new CountDownLatch(1);
        Intents.init();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            Intents.intending(hasAction(Intent.ACTION_GET_CONTENT)).respondWith(
                new Instrumentation.ActivityResult(resultCode, new Intent().setData(fixture)));
            app.onActivity(activity -> {
                WebView view = activity.getBridge().getWebView();
                assertTrue(view.getWebChromeClient().onShowFileChooser(view, files -> {
                    result.set(files);
                    returned.countDown();
                }, new WebChromeClient.FileChooserParams() {
                    @Override public int getMode() { return MODE_OPEN; }
                    @Override public String[] getAcceptTypes() { return new String[]{mime}; }
                    @Override public boolean isCaptureEnabled() { return false; }
                    @Override public CharSequence getTitle() { return null; }
                    @Override public String getFilenameHint() { return null; }
                    @Override public Intent createIntent() {
                        return new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime);
                    }
                }));
            });
            assertTrue("Picker callback missing", returned.await(15, TimeUnit.SECONDS));
            Intents.intended(hasAction(Intent.ACTION_GET_CONTENT));
            if (resultCode == Activity.RESULT_OK) assertArrayEquals(new Uri[]{fixture}, result.get());
            else assertNull(result.get());
        } finally {
            Intents.release();
        }
    }
}
