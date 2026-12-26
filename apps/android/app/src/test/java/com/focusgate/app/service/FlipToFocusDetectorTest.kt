package com.focusgate.app.service

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FlipToFocusDetectorTest {

    private fun flatFaceDown(detector: FlipToFocusDetector, startMs: Long, samples: Int, stepMs: Long = 500L): Boolean? {
        var result: Boolean? = null
        for (i in 0 until samples) {
            val changed = detector.onSample(0f, 0f, -9.81f, startMs + i * stepMs)
            if (changed != null) result = changed
        }
        return result
    }

    @Test
    fun `flat face down triggers after the dwell window`() {
        val detector = FlipToFocusDetector()
        assertNull(detector.onSample(0f, 0f, -9.81f, 1_000L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 2_000L))
        assertEquals(true, detector.onSample(0f, 0f, -9.81f, 2_500L))
        assertTrue(detector.reportedFaceDown)
        assertTrue(detector.isCurrentlyFaceDown)
    }

    @Test
    fun `repeated samples after trigger do not re-trigger`() {
        val detector = FlipToFocusDetector()
        flatFaceDown(detector, 0L, 4)
        for (i in 0 until 10) {
            assertNull(detector.onSample(0f, 0f, -9.81f, 2_000L + i * 500L))
        }
    }

    @Test
    fun `short face down bump does not trigger`() {
        val detector = FlipToFocusDetector()
        assertNull(detector.onSample(0f, 0f, -9.81f, 0L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 500L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 1_000L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 1_400L))
        // Back to flat face up before the 1.5s dwell completes.
        assertNull(detector.onSample(0f, 0f, 9.81f, 1_600L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 1_800L))
        assertFalse(detector.reportedFaceDown)
    }

    @Test
    fun `face down dwell restarts after interruption`() {
        val detector = FlipToFocusDetector()
        assertNull(detector.onSample(0f, 0f, -9.81f, 0L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 1_000L))
        assertNull(detector.onSample(0f, 0f, 9.81f, 1_200L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 1_500L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 2_500L))
        assertEquals(true, detector.onSample(0f, 0f, -9.81f, 3_000L))
    }

    @Test
    fun `lift face up triggers after the debounce window`() {
        val detector = FlipToFocusDetector()
        flatFaceDown(detector, 0L, 4)
        assertNull(detector.onSample(0f, 0f, 9.81f, 3_000L))
        assertNull(detector.onSample(0f, 0f, 9.81f, 3_200L))
        assertEquals(false, detector.onSample(0f, 0f, 9.81f, 3_450L))
        assertFalse(detector.reportedFaceDown)
        assertFalse(detector.isCurrentlyFaceDown)
    }

    @Test
    fun `short lift bounce does not trigger face up`() {
        val detector = FlipToFocusDetector()
        flatFaceDown(detector, 0L, 4)
        assertNull(detector.onSample(0f, 0f, 9.81f, 3_000L))
        assertNull(detector.onSample(0f, 0f, 9.81f, 3_200L))
        // Phone is put face down again before the 400ms debounce ends.
        assertNull(detector.onSample(0f, 0f, -9.81f, 3_300L))
        assertTrue(detector.reportedFaceDown)
        assertTrue(detector.isCurrentlyFaceDown)
    }

    @Test
    fun `tilted phone is not treated as flat face down`() {
        val detector = FlipToFocusDetector()
        // z is negative but the phone leans sideways more than the tilt limit.
        for (i in 0 until 6) {
            assertNull(detector.onSample(4.5f, 0f, -8.8f, i * 500L))
        }
        assertFalse(detector.reportedFaceDown)
        assertFalse(detector.isCurrentlyFaceDown)
    }

    @Test
    fun `pocket orientation is not treated as flat face down`() {
        val detector = FlipToFocusDetector()
        for (i in 0 until 6) {
            assertNull(detector.onSample(7f, 6f, -5f, i * 500L))
        }
        assertFalse(detector.reportedFaceDown)
        assertFalse(detector.isCurrentlyFaceDown)
    }

    @Test
    fun `flat face up never triggers`() {
        val detector = FlipToFocusDetector()
        for (i in 0 until 10) {
            assertNull(detector.onSample(0f, 0f, 9.81f, i * 500L))
        }
        assertFalse(detector.reportedFaceDown)
        assertFalse(detector.isCurrentlyFaceDown)
    }

    @Test
    fun `reset clears state so face down can trigger again`() {
        val detector = FlipToFocusDetector()
        flatFaceDown(detector, 0L, 4)
        assertTrue(detector.reportedFaceDown)
        detector.reset()
        assertFalse(detector.reportedFaceDown)
        assertFalse(detector.isCurrentlyFaceDown)
        assertNull(detector.onSample(0f, 0f, -9.81f, 5_000L))
        assertNull(detector.onSample(0f, 0f, -9.81f, 6_000L))
        assertEquals(true, detector.onSample(0f, 0f, -9.81f, 6_500L))
    }

    @Test
    fun `current face down uses hysteresis threshold`() {
        val detector = FlipToFocusDetector()
        // Strongly negative z but above the flat trigger threshold: still face down.
        assertNull(detector.onSample(0f, 0f, -7.8f, 0L))
        assertTrue(detector.isCurrentlyFaceDown)
        assertFalse(detector.reportedFaceDown)
        // Between -7.5 and -4.0: not currently face down, but not lifted either.
        assertNull(detector.onSample(0f, 0f, -5f, 100L))
        assertFalse(detector.isCurrentlyFaceDown)
        assertFalse(detector.reportedFaceDown)
    }
}
