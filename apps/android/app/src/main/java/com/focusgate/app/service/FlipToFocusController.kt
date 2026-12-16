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
import kotlin.math.abs

/**
 * Ultra-low-power Flip-to-Focus accelerometer detector.
 * Detects when the phone is placed FLAT face-down on a desk
 * (|x| < 3.8, |y| < 3.8, z < -8.0 m/s^2 for 1.5s) — preventing pocket false triggers —
 * and reliably detects lifting face-up (z > -4.0 m/s^2) even after screen-off / wake cycles.
 */
class FlipToFocusController(
    context: Context,
    private val onFaceDownChanged: (isFaceDown: Boolean) -> Unit,
) : SensorEventListener {

    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    private val accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

    private var registered = false
    private var faceDownSinceMs = 0L
    private var faceUpSinceMs = 0L

    @Volatile
    private var lastReportedFaceDown = false

    @Volatile
    private var lastZ = 9.8f

    fun isAvailable(): Boolean = accelerometer != null

    fun isCurrentlyFaceDown(): Boolean = lastZ < -7.5f

    fun seedFaceDownState(faceDown: Boolean) {
        lastReportedFaceDown = faceDown
    }

    fun start() {
        if (registered || accelerometer == null) return
        sensorManager?.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_NORMAL)
        registered = true
    }

    fun stop() {
        if (!registered) return
        sensorManager?.unregisterListener(this)
        registered = false
        faceDownSinceMs = 0L
        faceUpSinceMs = 0L
    }

    override fun onSensorChanged(event: SensorEvent?) {
        val values = event?.values ?: return
        if (values.size < 3) return
        val x = values[0]
        val y = values[1]
        val z = values[2]
        lastZ = z
        val now = System.currentTimeMillis()

        val flatFaceDown = abs(x) < 3.8f && abs(y) < 3.8f && z < -8.0f
        if (flatFaceDown) {
            faceUpSinceMs = 0L
            if (faceDownSinceMs == 0L) faceDownSinceMs = now
            if (!lastReportedFaceDown && now - faceDownSinceMs >= 1_500L) {
                lastReportedFaceDown = true
                onFaceDownChanged(true)
            }
        } else if (z > -4.0f) {
            faceDownSinceMs = 0L
            if (faceUpSinceMs == 0L) faceUpSinceMs = now
            // Brief 400ms debounce so accidental table bumps don't trigger false lift
            if (lastReportedFaceDown && now - faceUpSinceMs >= 400L) {
                lastReportedFaceDown = false
                onFaceDownChanged(false)
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    companion object {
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
