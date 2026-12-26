package com.focusgate.app.service

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.RingtoneManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Ultra-low-power Flip-to-Focus accelerometer detector.
 *
 * Uses the wake-up accelerometer when available so face-down detection still
 * works while the screen is off. The detection math lives in
 * [FlipToFocusDetector] and is shared with unit tests.
 */
class FlipToFocusController(
    context: Context,
    private val onFaceDownChanged: (isFaceDown: Boolean) -> Unit,
) : SensorEventListener {

    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    private val accelerometer = sensorManager?.let { sm ->
        sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true)
            ?: sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    }
    private val detector = FlipToFocusDetector()

    private var registered = false

    fun isAvailable(): Boolean = accelerometer != null

    fun isCurrentlyFaceDown(): Boolean = detector.isCurrentlyFaceDown

    fun start() {
        if (registered || accelerometer == null) return
        detector.reset()
        sensorManager?.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_NORMAL)
        registered = true
    }

    fun stop() {
        if (!registered) {
            detector.reset()
            return
        }
        sensorManager?.unregisterListener(this)
        registered = false
        detector.reset()
    }

    override fun onSensorChanged(event: SensorEvent?) {
        val values = event?.values ?: return
        if (values.size < 3) return
        val next = detector.onSample(
            x = values[0],
            y = values[1],
            z = values[2],
            nowMs = System.currentTimeMillis(),
        ) ?: return
        onFaceDownChanged(next)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    companion object {
        fun hasAccelerometer(context: Context): Boolean {
            val sm = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return false
            return sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true) != null ||
                sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) != null
        }

        @Suppress("DEPRECATION")
        fun vibrateConfirm(context: Context) {
            runCatching {
                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                    vm?.defaultVibrator
                } else {
                    context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                } ?: return
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(
                        VibrationEffect.createWaveform(longArrayOf(0, 80, 70, 110), -1),
                    )
                } else {
                    vibrator.vibrate(longArrayOf(0, 80, 70, 110), -1)
                }
            }
        }

        /**
         * Fires the user-selected end-of-session / end-of-break alert:
         * - "sound": plays default notification chime
         * - "vibrate": plays 3-pulse distinctive vibration
         * - "both": plays both chime and vibration
         */
        @Suppress("DEPRECATION")
        fun triggerSessionAlert(context: Context, mode: String) {
            if (mode == "vibrate" || mode == "both") {
                runCatching {
                    val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                        vm?.defaultVibrator
                    } else {
                        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                    }
                    if (vibrator != null) {
                        val pattern = longArrayOf(0, 180, 110, 180, 110, 260)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
                        } else {
                            vibrator.vibrate(pattern, -1)
                        }
                    }
                }
            }
            if (mode == "sound" || mode == "both") {
                runCatching {
                    val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                        ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    if (uri != null) {
                        val ringtone = RingtoneManager.getRingtone(context.applicationContext, uri)
                        ringtone?.play()
                    }
                }
            }
        }
    }
}
