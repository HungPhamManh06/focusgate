package com.focusgate.app.ui

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

/**
 * Native port of the web sound effects in `apps/web/lib/domain/gate-sfx.ts`
 * (playDicePourAndSlamSfx, playTabSwitchSfx, playTaiXiuWinSfx, playTaiXiuLossSfx).
 *
 * The web uses WebAudio oscillators and filtered noise; here the same envelopes and
 * frequencies are rendered once into PCM buffers and played through AudioTrack, so web and
 * Android sound the same.
 */
internal object LuckySfx {
    private const val RATE = 22_050
    private const val MASTER_GAIN = 2.4f

    private val cache = HashMap<String, ShortArray>()

    fun dicePourAndSlam() = play("pour") { renderPourAndSlam() }
    fun tabSwitch() = play("tab") { renderTabSwitch() }
    fun win() = play("win") { renderWin() }
    fun loss() = play("loss") { renderLoss() }

    private fun play(key: String, render: () -> ShortArray) {
        Thread {
            runCatching {
                val pcm = synchronized(cache) { cache.getOrPut(key, render) }
                val bytes = pcm.size * 2
                val track = AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(RATE)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build(),
                    )
                    .setBufferSizeInBytes(bytes)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()
                track.write(pcm, 0, pcm.size)
                track.play()
                Thread.sleep(pcm.size * 1000L / RATE + 120L)
                track.release()
            }
        }.apply { isDaemon = true }.start()
    }

    // ---- Renderers (same timings/frequencies/gains as gate-sfx.ts) ----

    private fun renderTabSwitch(): ShortArray {
        val m = Mixer(0.08f)
        m.osc(Wave.TRIANGLE, 0f, 0.06f, 420f, 520f, 0.045f, 0.008f)
        return m.finish()
    }

    private fun renderPourAndSlam(): ShortArray {
        val m = Mixer(0.75f)
        val clacks = listOf(
            Triple(0.07f, 2450f, 0.16f),
            Triple(0.13f, 2850f, 0.13f),
            Triple(0.18f, 2200f, 0.18f),
            Triple(0.25f, 3050f, 0.14f),
            Triple(0.31f, 2550f, 0.12f),
            Triple(0.38f, 2900f, 0.09f),
            Triple(0.44f, 2650f, 0.07f),
        )
        clacks.forEach { (t, freq, gain) ->
            m.clack(t, freq, gain)
            // Woody body tap beneath the click.
            m.osc(Wave.TRIANGLE, t, 0.032f, 420f, 140f, gain * 0.45f, 0f)
        }
        // Heavy bowl slam at 0.48s.
        m.osc(Wave.TRIANGLE, 0.48f, 0.18f, 145f, 44f, 0.24f, 0.01f)
        m.osc(Wave.SINE, 0.48f, 0.08f, 980f, 720f, 0.05f, 0f)
        return m.finish()
    }

    private fun renderWin(): ShortArray {
        val m = Mixer(0.9f)
        val chord = listOf(523.25f, 659.25f, 783.99f, 1046.5f)
        chord.forEachIndexed { idx, freq ->
            m.osc(
                if (idx == chord.lastIndex) Wave.TRIANGLE else Wave.SINE,
                idx * 0.055f, 0.58f, freq, freq, 0.11f, 0.02f,
            )
        }
        val coinFreqs = listOf(2280f, 2650f, 2410f, 2940f, 2720f, 3260f)
        coinFreqs.forEachIndexed { idx, freq ->
            m.osc(Wave.SINE, 0.14f + idx * 0.048f, 0.18f, freq, freq * 1.12f, 0.065f, 0.008f)
        }
        return m.finish()
    }

    private fun renderLoss(): ShortArray {
        val m = Mixer(0.45f)
        m.osc(Wave.TRIANGLE, 0f, 0.2f, 280f, 210f, 0.11f, 0.015f)
        m.osc(Wave.TRIANGLE, 0.11f, 0.2f, 210f, 145f, 0.11f, 0.015f)
        return m.finish()
    }

    // ---- Tiny synth ----

    private enum class Wave { SINE, TRIANGLE }

    private class Mixer(seconds: Float) {
        private val n = (seconds * RATE).toInt()
        private val buf = FloatArray(n)

        /**
         * Oscillator with an exponential frequency glide f0 -> f1 and the WebAudio-style gain
         * envelope: linear 0.001 -> peak over [attack], then exponential decay to 0.001.
         */
        fun osc(wave: Wave, start: Float, dur: Float, f0: Float, f1: Float, peak: Float, attack: Float) {
            val s0 = (start * RATE).toInt()
            val len = (dur * RATE).toInt()
            var phase = 0.0
            for (i in 0 until len) {
                val idx = s0 + i
                if (idx >= n) break
                val t = i.toFloat() / len
                val f = f0 * (f1 / f0).pow(t)
                phase += f.toDouble() / RATE
                val frac = (phase - floor(phase)).toFloat()
                val w = when (wave) {
                    Wave.SINE -> sin(2.0 * PI * phase).toFloat()
                    Wave.TRIANGLE -> 4f * abs(frac - 0.5f) - 1f
                }
                val ts = i.toFloat() / RATE
                val env = if (attack > 0f && ts < attack) {
                    0.001f + (peak - 0.001f) * ts / attack
                } else {
                    val decayLen = (dur - attack).coerceAtLeast(1e-4f)
                    peak * (0.001f / peak).pow(((ts - attack) / decayLen).coerceIn(0f, 1f))
                }
                buf[idx] += w * env
            }
        }

        /** Crisp acrylic die clack: 35ms decaying noise through a band-pass filter. */
        fun clack(start: Float, freq: Float, gain: Float) {
            val len = (RATE * 0.035f).toInt()
            val s0 = (start * RATE).toInt()
            val w0 = 2.0 * PI * freq / RATE
            val q = 4.2
            val alpha = sin(w0) / (2.0 * q)
            val a0 = 1.0 + alpha
            val b0 = alpha / a0
            val b2 = -alpha / a0
            val a1 = -2.0 * cos(w0) / a0
            val a2 = (1.0 - alpha) / a0
            var x1 = 0.0
            var x2 = 0.0
            var y1 = 0.0
            var y2 = 0.0
            val rnd = Random(freq.toInt())
            for (i in 0 until len) {
                val idx = s0 + i
                val x = (rnd.nextDouble() * 2.0 - 1.0) * exp(-i / (len * 0.28))
                val y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2
                x2 = x1; x1 = x; y2 = y1; y1 = y
                if (idx >= n) break
                val t = i.toFloat() / len
                val env = gain * (0.001f / gain).pow(t)
                buf[idx] += (y * 4.0).toFloat() * env
            }
        }

        fun finish(): ShortArray = ShortArray(n) { i ->
            (buf[i] * MASTER_GAIN).coerceIn(-1f, 1f).times(Short.MAX_VALUE).toInt().toShort()
        }
    }
}
