package network.aluna.app;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class FoundationTest {
    @Test public void scopedColdLinkReachesCapacitorBridge() {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Uri target = Uri.parse("https://" + PreviewAccess.HOST + "/posts/synthetic-link");
        Intent link = new Intent(Intent.ACTION_VIEW, target).setPackage(app.getPackageName());
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(link)) {
            scenario.onActivity(activity -> assertEquals(target, activity.getBridge().getIntentUri()));
        }
    }

    @Test public void previewManifest() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("network.aluna.app", app.getPackageName());
        PackageManager pm = app.getPackageManager();
        String host = "https://aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app";
        Intent link = new Intent(Intent.ACTION_VIEW).setPackage(app.getPackageName());
        assertNotNull(link.setData(Uri.parse(host + "/posts/example")).resolveActivity(pm));
        assertNull(link.setData(Uri.parse(host + "/api/stripe")).resolveActivity(pm));
        assertNull(link.setData(Uri.parse("https://example.org/posts/example")).resolveActivity(pm));
        for (String permission : pm.getPackageInfo(app.getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions) {
            assertFalse(permission.matches("android.permission.(CAMERA|RECORD_AUDIO|READ_CONTACTS|ACCESS_.*LOCATION|READ_MEDIA_.*|READ_EXTERNAL_STORAGE)"));
        }
    }
}
