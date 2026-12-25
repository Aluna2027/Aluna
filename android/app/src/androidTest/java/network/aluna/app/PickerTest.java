package network.aluna.app;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.espresso.intent.Intents;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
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

    @Test public void cameraUsesDelegatedCaptureOrFileFallback() throws Exception {
        CountDownLatch returned = new CountDownLatch(1);
        AtomicReference<String> expectedAction = new AtomicReference<>();
        Intents.init();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            Intents.intending(hasAction(MediaStore.ACTION_IMAGE_CAPTURE)).respondWith(
                new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null));
            Intents.intending(hasAction(Intent.ACTION_GET_CONTENT)).respondWith(
                new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null));
            app.onActivity(activity -> {
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                expectedAction.set(camera.resolveActivity(activity.getPackageManager()) == null
                    ? Intent.ACTION_GET_CONTENT : MediaStore.ACTION_IMAGE_CAPTURE);
                showPicker(activity, "image/*", true, files -> {
                    assertNull(files);
                    returned.countDown();
                });
            });
            assertTrue("Canceled camera or fallback callback missing", returned.await(15, TimeUnit.SECONDS));
            Intents.intended(hasAction(expectedAction.get()));
            if (MediaStore.ACTION_IMAGE_CAPTURE.equals(expectedAction.get())) {
                Intent camera = Intents.getIntents().stream()
                    .filter(intent -> MediaStore.ACTION_IMAGE_CAPTURE.equals(intent.getAction())).findFirst().orElseThrow();
                Uri output = camera.getParcelableExtra(MediaStore.EXTRA_OUTPUT);
                assertNotNull(output);
                assertEquals("network.aluna.app.fileprovider", output.getAuthority());
                int grants = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                assertEquals(grants, camera.getFlags() & grants);
            }
        } finally {
            Intents.release();
        }
    }

    @Test public void cancelsTheInstalledSystemDocumentPicker() throws Exception {
        CountDownLatch returned = new CountDownLatch(1);
        AtomicReference<Uri[]> result = new AtomicReference<>();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            app.onActivity(activity -> showPicker(activity, "application/pdf", false, files -> {
                result.set(files);
                returned.countDown();
            }));
            long until = SystemClock.uptimeMillis() + 10000;
            while (!documentPickerFocused() && returned.getCount() != 0 && SystemClock.uptimeMillis() < until) {
                Thread.sleep(100);
            }
            assertEquals("The callback arrived before the system picker opened", 1L, returned.getCount());
            assertNotEquals("The system picker did not take focus from Aluna", Lifecycle.State.RESUMED, app.getState());
            assertTrue("The system document picker window was not observed", documentPickerFocused());
            try (ParcelFileDescriptor.AutoCloseInputStream input = new ParcelFileDescriptor.AutoCloseInputStream(
                InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent KEYCODE_BACK"))) {
                input.readAllBytes();
            }
            assertTrue("The system picker did not return after Android Back", returned.await(15, TimeUnit.SECONDS));
            assertNull(result.get());
        }
    }

    private void verifyPicker(String mime, int resultCode) throws Exception {
        Uri fixture = Uri.parse("content://network.aluna.app.test/synthetic-selection");
        AtomicReference<Uri[]> result = new AtomicReference<>();
        CountDownLatch returned = new CountDownLatch(1);
        Intents.init();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            Intents.intending(hasAction(Intent.ACTION_GET_CONTENT)).respondWith(
                new Instrumentation.ActivityResult(resultCode, new Intent().setData(fixture)));
            app.onActivity(activity -> showPicker(activity, mime, false, files -> {
                result.set(files);
                returned.countDown();
            }));
            assertTrue("Picker callback missing", returned.await(15, TimeUnit.SECONDS));
            Intents.intended(hasAction(Intent.ACTION_GET_CONTENT));
            if (resultCode == Activity.RESULT_OK) assertArrayEquals(new Uri[]{fixture}, result.get());
            else assertNull(result.get());
        } finally {
            Intents.release();
        }
    }

    private boolean documentPickerFocused() {
        AccessibilityNodeInfo root = InstrumentationRegistry.getInstrumentation().getUiAutomation().getRootInActiveWindow();
        if (root == null) return false;
        CharSequence name = root.getPackageName();
        return name != null && (name.toString().endsWith(".documentsui") || name.toString().equals("android"));
    }

    private void showPicker(MainActivity activity, String mime, boolean capture, ValueCallback<Uri[]> callback) {
        WebView view = activity.getBridge().getWebView();
        assertTrue(view.getWebChromeClient().onShowFileChooser(view, callback, new WebChromeClient.FileChooserParams() {
            @Override public int getMode() { return MODE_OPEN; }
            @Override public String[] getAcceptTypes() { return new String[]{mime}; }
            @Override public boolean isCaptureEnabled() { return capture; }
            @Override public CharSequence getTitle() { return null; }
            @Override public String getFilenameHint() { return null; }
            @Override public Intent createIntent() {
                return new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime);
            }
        }));
    }
}
