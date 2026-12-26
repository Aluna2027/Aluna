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

        File output = new File(context.getFilesDir(), "aluna-launcher-icon.png");
        try (FileOutputStream stream = new FileOutputStream(output)) {
            assertTrue(frame.compress(Bitmap.CompressFormat.PNG, 100, stream));
        }

        // At launcher size the outline is antialiased. Test the combined neon
        // footprint and keep the raster for inspection of individual letters.
        int left = size;
        int right = 0;
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                int pixel = frame.getPixel(x, y);
                int high = Math.max(Color.red(pixel), Math.max(Color.green(pixel), Color.blue(pixel)));
                if (Color.alpha(pixel) >= 240 && high >= 100) {
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                }
            }
        }
        assertTrue("Neon lettering should be horizontal and visibly centered at 48 dp",
            right - left >= size / 2 && left > 0 && right < size - 1
                && Math.abs(left + right - (size - 1)) <= size / 10);
    }
}
