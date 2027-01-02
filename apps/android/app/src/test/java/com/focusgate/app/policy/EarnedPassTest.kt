package com.focusgate.app.policy

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class EarnedPassTest {
    @Test fun boundedByBalanceAndPerPassLimit() {
        for (balance in listOf(0, 4, 5, 10, 23, 60, 90)) {
            for (minutes in -1..61) {
                assertEquals(minutes in 5..60 && minutes <= balance, EarnedPass.allowed(minutes, balance))
            }
        }
    }

    @Test fun passAndPolicyUseTheSameExpiry() {
        val expires = "2027-01-02T08:40:00.000Z"
        val pass = EarnedPass.parse(mapOf("earnedMinutesBalance" to 7, "consumedMinutes" to 23,
            "unlockPassUntil" to expires), 23)
        assertEquals(7, pass.remaining)
        assertEquals(Instant.parse(expires).toEpochMilli(), pass.expiresAt)
        assertEquals(pass.expiresAt, RemotePolicySync.parsePolicyJson("""{"unlockPassUntil":"$expires"}""").passUntil)
        assertNull(RemotePolicySync.parsePolicyJson("{}").passUntil)
    }

    @Test(expected = IllegalStateException::class)
    fun rejectMismatchedReceipt() {
        EarnedPass.parse(mapOf("earnedMinutesBalance" to 7, "consumedMinutes" to 10,
            "unlockPassUntil" to "2027-01-02T08:40:00Z"), 23)
    }
}
