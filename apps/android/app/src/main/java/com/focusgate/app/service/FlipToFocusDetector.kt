package com.focusgate.app.service

import kotlin.math.abs

/**
 * Pure detector for "phone lying flat face-down" vs "phone lifted face-up".
 *
 * No Android dependencies so the thresholds and debounce rules can be
 * unit-tested on the JVM. A face-down reading must stay flat for
 * [faceDownDwellMs] before it is reported, and a lift must stay face-up for
 * [faceUpDwellMs]. This rejects pocket/table bumps and short shakes.
 */
class FlipToFocusDetector(
    private val faceDownDwellMs: Long = 1_500L,
    private val faceUpDwellMs: Long = 400L,
    private val flatTiltLimit: Float = 3.8f,
    private val faceDownZ: Float = -8.0f,
    private val faceUpZ: Float = -4.0f,
    private val currentFaceDownZ: Float = -7.5f,
) {
    private var faceDownSinceMs: Long? = null
    private var faceUpSinceMs: Long? = null

    /** Best current estimate of orientation, including samples inside the dwell window. */
    var isCurrentlyFaceDown: Boolean = false
        private set

    /** Last state reported to the callback. */
    var reportedFaceDown: Boolean = false
        private set

    /**
     * Feeds one accelerometer sample. Returns true when the phone just became
     * reliably face-down, false when it just became reliably face-up, and null
     * when the state did not change.
     */
    fun onSample(x: Float, y: Float, z: Float, nowMs: Long): Boolean? {
        val flat = abs(x) < flatTiltLimit && abs(y) < flatTiltLimit
        val flatFaceDown = flat && z < faceDownZ
        isCurrentlyFaceDown = flat && z < currentFaceDownZ

        if (flatFaceDown) {
            faceUpSinceMs = null
            val since = faceDownSinceMs ?: nowMs.also { faceDownSinceMs = it }
            if (!reportedFaceDown && nowMs - since >= faceDownDwellMs) {
                reportedFaceDown = true
                isCurrentlyFaceDown = true
                return true
            }
        } else if (z > faceUpZ) {
            faceDownSinceMs = null
            val since = faceUpSinceMs ?: nowMs.also { faceUpSinceMs = it }
            if (reportedFaceDown && nowMs - since >= faceUpDwellMs) {
                reportedFaceDown = false
                isCurrentlyFaceDown = false
                return false
            }
        }
        return null
    }

    /** Clears all timing and orientation state (sensor stopped or restarted). */
    fun reset() {
        faceDownSinceMs = null
        faceUpSinceMs = null
        reportedFaceDown = false
        isCurrentlyFaceDown = false
    }
}
