package network.aluna.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.graphics.drawable.Drawable;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LauncherIconTest {
    @Test public void captureInstalledAdaptiveIconAtLauncherSize() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Drawable drawable = context.getPackageManager().getApplicationIcon(context.getPackageName());
        assertTrue("The installed application should use the adaptive launcher resource",
            drawable instanceof AdaptiveIconDrawable);
        int size = Math.round(48 * context.getResources().getDisplayMetrics().density);
        Bitmap frame = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(frame);
        drawable.setBounds(0, 0, size, size);
        drawable.draw(canvas);

        int left = size;
        int right = 0;
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                int pixel = frame.getPixel(x, y);
                if (Color.alpha(pixel) >= 240 && Color.red(pixel) >= 170
                    && Color.green(pixel) >= 170 && Color.blue(pixel) >= 170) {
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                }
            }
        }
        assertTrue("White lettering spans both sides of the rendered icon",
            left < size / 4 && right > 3 * size / 4);
        assertTrue("White lettering stays inside the mask", left > 0 && right < size - 1);

        File output = new File(context.getFilesDir(), "aluna-launcher-icon.png");
        try (FileOutputStream stream = new FileOutputStream(output)) {
            assertTrue(frame.compress(Bitmap.CompressFormat.PNG, 100, stream));
        }
    }
}
