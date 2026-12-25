package network.aluna.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class NeonIgnitionTest {
    @Test
    public void lightsLettersInOrderAndEndsAtFullIntensity() {
        assertEquals(750, NeonIgnition.DURATION_MS);
        assertEquals(300, NeonIgnition.FINAL_HOLD_MS);
        for (int letter = 0; letter < 5; letter++) {
            long start = letter * NeonIgnition.LETTER_DELAY_MS;
            assertEquals(0f, NeonIgnition.intensity(letter, start), 0);
            assertEquals(0.5f, NeonIgnition.intensity(letter, start + NeonIgnition.LETTER_FADE_MS / 2), 0.001f);
            assertEquals(1f, NeonIgnition.intensity(letter, NeonIgnition.DURATION_MS), 0);
            if (letter < 4) assertEquals(0f, NeonIgnition.intensity(letter + 1, start + 100), 0);
        }
    }

    @Test
    public void finalLetterReachesPeakAtTheEndOfTheTimeline() {
        assertTrue(NeonIgnition.intensity(4, NeonIgnition.DURATION_MS - 1) < 1f);
        assertEquals(1f, NeonIgnition.intensity(4, NeonIgnition.DURATION_MS), 0);
        assertEquals(1f, NeonIgnition.intensity(4, NeonIgnition.DURATION_MS + 250), 0);
    }
}
