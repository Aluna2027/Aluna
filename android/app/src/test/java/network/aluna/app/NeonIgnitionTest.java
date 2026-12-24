package network.aluna.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class NeonIgnitionTest {
    @Test
    public void lightsLettersInOrderAndEndsAtFullIntensity() {
        assertTrue(NeonIgnition.DURATION_MS >= 600 && NeonIgnition.DURATION_MS <= 900);
        for (int letter = 0; letter < 5; letter++) {
            long start = letter * NeonIgnition.LETTER_DELAY_MS;
            assertEquals(0f, NeonIgnition.intensity(letter, start), 0);
            assertEquals(0.5f, NeonIgnition.intensity(letter, start + 100), 0.001f);
            assertEquals(1f, NeonIgnition.intensity(letter, NeonIgnition.DURATION_MS), 0);
            if (letter < 4) assertEquals(0f, NeonIgnition.intensity(letter + 1, start + 100), 0);
        }
    }

    @Test
    public void aStartupStallDoesNotSkipTheRemainingLetters() {
        assertEquals(16, NeonIgnition.advance(0, 16));
        long afterStall = NeonIgnition.advance(0, 900);
        assertTrue(NeonIgnition.intensity(0, afterStall) > 0);
        assertEquals(0f, NeonIgnition.intensity(1, afterStall), 0);
        assertEquals(NeonIgnition.DURATION_MS, NeonIgnition.advance(NeonIgnition.DURATION_MS - 1, 16));
    }
}
