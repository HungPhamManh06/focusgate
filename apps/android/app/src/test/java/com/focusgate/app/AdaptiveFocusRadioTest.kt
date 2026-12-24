package com.focusgate.app

import com.focusgate.app.util.AdaptiveFocusRadio
import com.focusgate.app.util.AdaptiveRadioStation
import com.focusgate.app.util.SoundscapeMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AdaptiveFocusRadioTest {

    @Test
    fun layersAdvanceAtSessionThresholds() {
        assertEquals(0, AdaptiveFocusRadio.layerForElapsedSeconds(0.0))
        assertEquals(0, AdaptiveFocusRadio.layerForElapsedSeconds(599.9))
        assertEquals(1, AdaptiveFocusRadio.layerForElapsedSeconds(600.0))
        assertEquals(1, AdaptiveFocusRadio.layerForElapsedSeconds(1499.0))
        assertEquals(2, AdaptiveFocusRadio.layerForElapsedSeconds(1500.0))
        assertEquals(2, AdaptiveFocusRadio.layerForElapsedSeconds(2999.0))
        assertEquals(3, AdaptiveFocusRadio.layerForElapsedSeconds(3000.0))
        assertEquals(3, AdaptiveFocusRadio.layerForElapsedSeconds(99999.0))
    }

    @Test
    fun stationsMapToAdaptiveSoundscapeModes() {
        for (station in AdaptiveRadioStation.entries) {
            val mode = AdaptiveFocusRadio.modeFor(station)
            assertTrue(mode.isAdaptiveRadio)
            assertEquals(station, AdaptiveFocusRadio.stationFor(mode))
        }
        assertNull(AdaptiveFocusRadio.stationFor(SoundscapeMode.BROWN))
        assertNull(AdaptiveFocusRadio.stationFor(SoundscapeMode.AMBIENT))
    }

    @Test
    fun chordsGrowWithEachLayer() {
        for (station in AdaptiveRadioStation.entries) {
            val sizes = (0..3).map { AdaptiveFocusRadio.chordFor(station, it).size }
            assertTrue(sizes.zipWithNext().all { (a, b) -> b > a })
            val root = AdaptiveFocusRadio.chordFor(station, 0).first()
            assertEquals(1.0, root, 0.0001)
        }
    }

    @Test
    fun sampleStaysBoundedAndFiniteAcrossAllStationsAndLayers() {
        for (station in AdaptiveRadioStation.entries) {
            val envelopes = DoubleArray(4) { 1.0 }
            for (t in listOf(0.0, 12.5, 610.0, 1510.0, 3050.0, 7200.0)) {
                val value = AdaptiveFocusRadio.sample(station, t, envelopes)
                assertTrue("sample must be finite", value.isFinite())
                assertTrue("sample must be bounded: $value", value in -1.0..1.0)
            }
        }
    }

    @Test
    fun earlierLayersDoNotFallSilentWhenDeeperLayersJoin() {
        val station = AdaptiveRadioStation.DEEP
        val full = AdaptiveFocusRadio.sample(station, 120.0, doubleArrayOf(1.0, 1.0, 1.0, 1.0))
        val quiet = AdaptiveFocusRadio.sample(station, 120.0, doubleArrayOf(1.0, 0.0, 0.0, 0.0))
        assertTrue(kotlin.math.abs(quiet) > 0.001)
        assertTrue(kotlin.math.abs(full - quiet) > 0.0001)
    }
}
