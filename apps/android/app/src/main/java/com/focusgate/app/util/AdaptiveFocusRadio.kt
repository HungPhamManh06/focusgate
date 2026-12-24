package com.focusgate.app.util

import kotlin.math.PI
import kotlin.math.sin

/**
 * Pure deterministic math for Adaptive Focus Radio on Android.
 *
 * Three procedural stations evolve through four time-based layers over a focus
 * session (0–10m, 10–25m, 25–50m, 50m+). No audio hardware is touched here so
 * the schedule and chord progressions stay JVM-testable.
 */
enum class AdaptiveRadioStation(
    val stationId: String,
    val labelEn: String,
    val labelVi: String,
    val rootHz: Double,
    val tempoHz: Double,
) {
    DEEP("deep", "Deep Focus", "Tập trung sâu", 73.42, 0.25),
    CALM("calm", "Calm Clarity", "Tĩnh tâm", 87.31, 0.15),
    NIGHT("night", "Night Watch", "Đêm yên", 55.0, 0.12),
}

object AdaptiveFocusRadio {
    /** Seconds spent in the session when each new layer joins the mix. */
    val layerThresholdsSeconds: List<Int> = listOf(0, 10 * 60, 25 * 60, 50 * 60)

    val layerLabelsEn: List<String> = listOf("Ground", "Pulse", "Air", "Shimmer")
    val layerLabelsVi: List<String> = listOf("Nền", "Nhịp", "Khí", "Lung linh")

    fun stationFor(mode: SoundscapeMode): AdaptiveRadioStation? = when (mode) {
        SoundscapeMode.RADIO_DEEP -> AdaptiveRadioStation.DEEP
        SoundscapeMode.RADIO_CALM -> AdaptiveRadioStation.CALM
        SoundscapeMode.RADIO_NIGHT -> AdaptiveRadioStation.NIGHT
        else -> null
    }

    fun modeFor(station: AdaptiveRadioStation): SoundscapeMode = when (station) {
        AdaptiveRadioStation.DEEP -> SoundscapeMode.RADIO_DEEP
        AdaptiveRadioStation.CALM -> SoundscapeMode.RADIO_CALM
        AdaptiveRadioStation.NIGHT -> SoundscapeMode.RADIO_NIGHT
    }

    /** 0..3 layer index for elapsed session seconds. */
    fun layerForElapsedSeconds(elapsedSeconds: Double): Int {
        if (elapsedSeconds <= 0.0) return 0
        var layer = 0
        for (index in layerThresholdsSeconds.indices) {
            if (elapsedSeconds >= layerThresholdsSeconds[index].toDouble()) {
                layer = index
            }
        }
        return layer.coerceIn(0, layerThresholdsSeconds.lastIndex)
    }

    /** Semitone offsets (from the station root) for the layer pad chord. */
    fun chordFor(station: AdaptiveRadioStation, layer: Int): List<Double> {
        val clamped = layer.coerceIn(0, 3)
        val baseSemitones = when (station) {
            AdaptiveRadioStation.DEEP -> listOf(1.0, 1.5, 2.0, 2.5) // root, fifth, octave, twelfth
            AdaptiveRadioStation.CALM -> listOf(1.0, 1.5, 2.0, 3.0) // open major color
            AdaptiveRadioStation.NIGHT -> listOf(1.0, 1.25, 1.5, 2.25) // minor third color
        }
        return when (clamped) {
            0 -> listOf(baseSemitones[0], baseSemitones[1])
            1 -> listOf(baseSemitones[0], baseSemitones[1], baseSemitones[2])
            2 -> baseSemitones
            else -> baseSemitones + listOf(baseSemitones[2] * 2.0, baseSemitones[3] * 2.0)
        }
    }

    /** Small additive pad sample (mono, roughly [-1, 1]) at session time [elapsedSeconds]. */
    fun sample(
        station: AdaptiveRadioStation,
        elapsedSeconds: Double,
        layerEnvelopes: DoubleArray,
    ): Double {
        val layer = layerForElapsedSeconds(elapsedSeconds)
        val chord = chordFor(station, layer)
        val t = elapsedSeconds
        val ground = sin(2.0 * PI * (station.rootHz / 2.0) * t) * 0.16 +
            sin(2.0 * PI * station.rootHz * t) * 0.11
        val fifth = sin(2.0 * PI * (station.rootHz * 1.5) * t) * 0.07
        val pulseIndex = ((t * station.tempoHz).toInt().coerceAtLeast(0)) % chord.size
        val pulseWave = 0.5 + 0.5 * sin(2.0 * PI * station.tempoHz * t)
        val pulse = sin(2.0 * PI * station.rootHz * chord[pulseIndex] * 2.0 * t) *
            pulseWave * pulseWave * 0.08
        val airEnvelope = 0.55 + 0.45 * sin(2.0 * PI * 0.05 * t)
        val air = sin(2.0 * PI * station.rootHz * 4.0 * t + 0.7 * sin(2.0 * PI * 0.07 * t)) *
            airEnvelope * 0.025
        val shimmerIndex = ((t * station.tempoHz * 2.0).toInt().coerceAtLeast(0)) % chord.size
        val shimmer = sin(2.0 * PI * station.rootHz * chord[shimmerIndex] * 3.0 * t) * 0.02

        val e0 = layerEnvelopes.getOrElse(0) { 1.0 }
        val e1 = layerEnvelopes.getOrElse(1) { 0.0 }
        val e2 = layerEnvelopes.getOrElse(2) { 0.0 }
        val e3 = layerEnvelopes.getOrElse(3) { 0.0 }
        val mixed = (ground + fifth) * e0 + pulse * e1 + air * e2 + shimmer * e3
        return mixed.coerceIn(-1.0, 1.0)
    }
}
