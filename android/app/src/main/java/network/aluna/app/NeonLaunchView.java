package network.aluna.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.View;

final class NeonLaunchView extends View {
    private static final String TAG = "AlunaStartup";
    // Fade between letters only in the gaps of the approved 1024 px artwork.
    private static final float[] STOPS = {0, 240 / 1024f, 248 / 1024f, 402 / 1024f,
        407 / 1024f, 583 / 1024f, 593 / 1024f, 786 / 1024f, 796 / 1024f, 1};
    private final Bitmap logo;
    private final Paint imagePaint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint shadePaint = new Paint();
    private final RectF logoBounds = new RectF();
    private final int[] shades = new int[10];
    private final boolean reduceMotion;
    private final Runnable onPresentationComplete;
    private long lastFrameAt;
    private long elapsed;
    private boolean fullyLit;

    NeonLaunchView(Context context, Runnable onPresentationComplete) {
        super(context);
        this.onPresentationComplete = onPresentationComplete;
        logo = BitmapFactory.decodeResource(getResources(), R.drawable.aluna_neon_launch);
        reduceMotion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? !ValueAnimator.areAnimatorsEnabled()
            : Settings.Global.getFloat(context.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1) == 0;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        setClickable(true);
    }

    @Override
    protected void onDetachedFromWindow() {
        removeCallbacks(onPresentationComplete);
        super.onDetachedFromWindow();
    }

    @Override
    protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
        super.onSizeChanged(width, height, oldWidth, oldHeight);
        if (logo == null) return;
        float density = getResources().getDisplayMetrics().density;
        float logoWidth = Math.min(Math.min(width, height) * 0.74f, 420 * density);
        float logoHeight = logoWidth * logo.getHeight() / logo.getWidth();
        logoBounds.set((width - logoWidth) / 2, (height - logoHeight) / 2,
            (width + logoWidth) / 2, (height + logoHeight) / 2);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        canvas.drawColor(Color.BLACK);
        if (logo == null) {
            if (!fullyLit) {
                fullyLit = true;
                post(onPresentationComplete);
            }
            return;
        }
        long frameAt = SystemClock.uptimeMillis();
        if (lastFrameAt == 0) {
            if (BuildConfig.DEBUG) Log.i(TAG, reduceMotion ? "static reduced motion" : "ignition started");
        } else {
            // Startup can block rendering. Keep the next frame from skipping letters.
            elapsed = NeonIgnition.advance(elapsed, frameAt - lastFrameAt);
        }
        lastFrameAt = frameAt;
        canvas.drawBitmap(logo, null, logoBounds, imagePaint);
        if (reduceMotion || elapsed >= NeonIgnition.DURATION_MS) {
            if (!fullyLit) {
                fullyLit = true;
                if (BuildConfig.DEBUG) Log.i(TAG, "logo fully lit");
                postDelayed(onPresentationComplete, NeonIgnition.FINAL_HOLD_MS);
            }
            return;
        }
        for (int letter = 0; letter < 5; letter++) {
            int alpha = Math.round(255 * (1 - NeonIgnition.intensity(letter, elapsed)));
            shades[2 * letter] = shades[2 * letter + 1] = Color.argb(alpha, 0, 0, 0);
        }
        shadePaint.setShader(new LinearGradient(logoBounds.left, 0, logoBounds.right, 0,
            shades, STOPS, Shader.TileMode.CLAMP));
        canvas.drawRect(logoBounds, shadePaint);
        postInvalidateOnAnimation();
    }
}
