package network.aluna.app;

final class NeonIgnition {
    static final long LETTER_DELAY_MS = 140;
    static final long LETTER_FADE_MS = 190;
    static final long DURATION_MS = 4 * LETTER_DELAY_MS + LETTER_FADE_MS;
    static final long FINAL_HOLD_MS = 300;
    static final long MAX_OVERLAY_MS = 2400;
    private static final long MAX_FRAME_STEP_MS = 50;

    private NeonIgnition() {}

    static long advance(long elapsedMs, long frameGapMs) {
        return Math.min(DURATION_MS, elapsedMs + Math.min(MAX_FRAME_STEP_MS, frameGapMs));
    }

    static float intensity(int letter, long timeMs) {
        float progress = Math.max(0, Math.min(1, (timeMs - letter * LETTER_DELAY_MS) / (float) LETTER_FADE_MS));
        return progress * progress * (3 - 2 * progress);
    }
}
