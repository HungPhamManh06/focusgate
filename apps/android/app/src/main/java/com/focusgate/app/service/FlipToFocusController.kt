package com.focusgate.app.service

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager

/**
 * Ultra-low-power Flip-to-Focus accelerometer detector.
 * Detects when the phone is placed face-down on a desk (z < -8.2 m/s^2 for 1.5s)
 * and emits state transitions so FocusSanctuaryOverlay can auto-engage Deep Focus + Auto-DND.
 */
class FlipToFocusController(
    context: Context,
    private val onFaceDownChanged: (isFaceDown: Boolean) -> Unit,
) : SensorEventListener {

    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    private val accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

    private var registered = false
    private var faceDownSinceMs = 0L
    private var lastReportedFaceDown = false

    fun isAvailable(): Boolean = accelerometer != null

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
    }

    override fun onSensorChanged(event: SensorEvent?) {
        val values = event?.values ?: return
        if (values.size < 3) return
        val z = values[2]
        val now = System.currentTimeMillis()

        if (z < -8.2f) {
            if (faceDownSinceMs == 0L) faceDownSinceMs = now
            if (!lastReportedFaceDown && now - faceDownSinceMs >= 1_500L) {
                lastReportedFaceDown = true
                onFaceDownChanged(true)
            }
        } else if (z > -3.5f) {
            faceDownSinceMs = 0L
            if (lastReportedFaceDown) {
                lastReportedFaceDown = false
                onFaceDownChanged(false)
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
