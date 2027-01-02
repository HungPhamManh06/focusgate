package com.focusgate.app.policy

import java.time.Instant

data class EarnedPass(val remaining: Int, val expiresAt: Long) {
    companion object {
        fun allowed(minutes: Int, balance: Int) = minutes in 5..minOf(60, balance)

        internal fun parse(response: Map<*, *>, minutes: Int): EarnedPass {
            val remaining = (response["earnedMinutesBalance"] as Number).toInt()
            check(remaining >= 0 && (response["consumedMinutes"] as Number).toInt() == minutes)
            return EarnedPass(remaining, Instant.parse(response["unlockPassUntil"] as String).toEpochMilli())
        }
    }
}
