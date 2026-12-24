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
}
