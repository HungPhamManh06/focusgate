package com.focusgate.app

import com.focusgate.app.util.MoodRecoveryLinkedFeature
import com.focusgate.app.util.RandomRestartCategory
import com.focusgate.app.util.RandomRestartChallenge
import com.focusgate.app.util.RandomRestartEngine
import com.focusgate.app.util.RandomRestartStage
import com.focusgate.app.util.RestartContinuationTask
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RandomRestartEngineTest {

    private val day = "2026-12-22"

    @Test
    fun `catalog has thirty-one unique localized challenges across five categories`() {
        val pool = RandomRestartEngine.CHALLENGES
        assertEquals(31, pool.size)
        assertEquals(31, pool.map { it.id }.toSet().size)
        assertTrue(pool.all { it.enabled })
        assertTrue(pool.all { it.title.isNotBlank() && it.titleVi.isNotBlank() })
        assertTrue(pool.all { it.description.isNotBlank() && it.descriptionVi.isNotBlank() })
        assertTrue(pool.all { it.instructions.isNotEmpty() && it.instructionsVi.isNotEmpty() })
        assertTrue(pool.all { it.durationSeconds in 60..300 })
        assertTrue(pool.all { it.rewardXp > 0 })

        val byCategory = pool.groupBy { it.category }
        assertEquals(11, byCategory[RandomRestartCategory.ENVIRONMENT]?.size)
        assertEquals(5, byCategory[RandomRestartCategory.ENERGY]?.size)
        assertEquals(5, byCategory[RandomRestartCategory.BRAIN]?.size)
        assertEquals(5, byCategory[RandomRestartCategory.ACTION]?.size)
        assertEquals(5, byCategory[RandomRestartCategory.MIND]?.size)

        val linked = pool.mapNotNull { it.linkedFeature }.toSet()
        assertEquals(
            setOf(
                MoodRecoveryLinkedFeature.VIBE,
                MoodRecoveryLinkedFeature.TWO_MINUTE,
                MoodRecoveryLinkedFeature.MINI_WIN,
                MoodRecoveryLinkedFeature.BREATH,
            ),
            linked,
        )
    }

    @Test
    fun `pick challenge uses category weights and clamps random edge values`() {
        val first = RandomRestartEngine.pickChallenge(random = { 0.0 })
        assertEquals("desk-reset", first?.id)
        assertEquals(RandomRestartCategory.ENVIRONMENT, first?.category)

        val last = RandomRestartEngine.pickChallenge(random = { 1.0 })
        assertNotNull(last)
        assertTrue(last!!.category in RandomRestartCategory.entries)

        val negative = RandomRestartEngine.pickChallenge(random = { -5.0 })
        assertEquals("desk-reset", negative?.id)

        val nan = RandomRestartEngine.pickChallenge(random = { Double.NaN })
        assertEquals("desk-reset", nan?.id)
    }

    @Test
    fun `pick challenge skips recent ids while another challenge exists`() {
        val recent = RandomRestartEngine.CHALLENGES.map { it.id }.filter { it != "water-break" }
        val picked = RandomRestartEngine.pickChallenge(recentIds = recent, random = { 0.5 })
        assertEquals("water-break", picked?.id)

        // When every challenge is recent, the pool still works instead of collapsing.
        val exhausted = RandomRestartEngine.pickChallenge(
            recentIds = RandomRestartEngine.CHALLENGES.map { it.id },
            random = { 0.42 },
        )
        assertNotNull(exhausted)
    }

    @Test
    fun `pick challenge respects disabled ids and linked features`() {
        val allExceptOne = RandomRestartEngine.CHALLENGES.map { it.id }.filter { it != "deep-breathing" }.toSet()
        val onlyBreath = RandomRestartEngine.pickChallenge(disabledIds = allExceptOne)
        assertEquals("deep-breathing", onlyBreath?.id)

        val withoutBreath = RandomRestartEngine.pickChallenge(
            disabledIds = allExceptOne - "deep-breathing",
            disabledFeatures = setOf(MoodRecoveryLinkedFeature.BREATH),
        )
        assertNull(withoutBreath)

        val noChallenges = RandomRestartEngine.pickChallenge(challenges = emptyList())
        assertNull(noChallenges)
    }

    @Test
    fun `roll marks challenge stage and keeps recent history newest first without duplicates`() {
        var session = RandomRestartEngine.createEmptySession(day)
        val first = RandomRestartEngine.rollNext(
            session = session,
            dateKey = day,
            random = { 0.0 },
        )
        assertEquals(RandomRestartStage.CHALLENGE, first.session.stage)
        assertEquals("desk-reset", first.session.challengeId)
        assertNull(first.session.challengeStartedAtMs)
        assertEquals(listOf("desk-reset"), first.session.recentIds)
        session = first.session

        val second = RandomRestartEngine.rollNext(
            session = session,
            dateKey = day,
            random = { 0.0 },
        )
        assertEquals(2, second.session.recentIds.size)
        assertTrue(second.session.recentIds.first() == second.challenge?.id)
        assertEquals(second.session.recentIds.size, second.session.recentIds.toSet().size)

        // The recent list never exceeds its cap.
        var rolling = second.session
        repeat(12) {
            rolling = RandomRestartEngine.rollNext(session = rolling, dateKey = day, random = { 0.5 }).session
        }
        assertTrue(rolling.recentIds.size <= RandomRestartEngine.RECENT_LIMIT)
    }

    @Test
    fun `ready complete and return to idle follow the web state machine`() {
        val rolled = RandomRestartEngine.rollNext(
            session = RandomRestartEngine.createEmptySession(day),
            dateKey = day,
            random = { 0.0 },
        ).session

        val ready = RandomRestartEngine.markReady(rolled, 1_000L)
        assertEquals(1_000L, ready.challengeStartedAtMs)
        // A second ready tap must not restart the countdown.
        assertEquals(1_000L, RandomRestartEngine.markReady(ready, 9_999L).challengeStartedAtMs)

        val completed = RandomRestartEngine.completeChallenge(ready, day)
        assertEquals(RandomRestartStage.COMPLETE, completed.stage)
        assertEquals(1, completed.completedToday)
        assertNull(completed.challengeStartedAtMs)
        assertEquals("desk-reset", completed.challengeId)

        val idle = RandomRestartEngine.returnToIdle(completed, day)
        assertEquals(RandomRestartStage.IDLE, idle.stage)
        assertNull(idle.challengeId)
        assertEquals(1, idle.completedToday)
        assertEquals(completed.recentIds, idle.recentIds)

        // Completion is only valid from the challenge stage.
        assertEquals(idle, RandomRestartEngine.completeChallenge(idle, day))
        assertEquals(idle, RandomRestartEngine.markReady(idle, 5_000L))
    }

    @Test
    fun `date rollover resets completed today and keeps recent history`() {
        var session = RandomRestartEngine.rollNext(
            session = RandomRestartEngine.createEmptySession("2026-12-21"),
            dateKey = "2026-12-21",
            random = { 0.0 },
        ).session
        session = RandomRestartEngine.completeChallenge(
            RandomRestartEngine.markReady(session, 100L),
            "2026-12-21",
        )
        assertEquals(1, session.completedToday)

        val nextDay = RandomRestartEngine.returnToIdle(session, day)
        assertEquals(day, nextDay.dateKey)
        assertEquals(0, nextDay.completedToday)
        assertEquals(session.recentIds, nextDay.recentIds)
    }

    @Test
    fun `session serialization round trips and rejects corrupt storage`() {
        val rolled = RandomRestartEngine.rollNext(
            session = RandomRestartEngine.createEmptySession(day),
            dateKey = day,
            random = { 0.0 },
        ).session
        val ready = RandomRestartEngine.markReady(rolled, 12_345L)
        val raw = RandomRestartEngine.serializeSession(ready)
        assertEquals(ready, RandomRestartEngine.parseSession(raw, day))

        val idleRaw = RandomRestartEngine.serializeSession(RandomRestartEngine.createEmptySession(day))
        assertEquals(RandomRestartEngine.createEmptySession(day), RandomRestartEngine.parseSession(idleRaw, day))

        // Corrupt or mismatched payloads are ignored rather than restored.
        assertNull(RandomRestartEngine.parseSession(null, day))
        assertNull(RandomRestartEngine.parseSession("", day))
        assertNull(RandomRestartEngine.parseSession("v2\n$day\nidle\n-\n-\n0\n", day))
        assertNull(RandomRestartEngine.parseSession("v1\n$day\nbogus\n-\n-\n0\n", day))
        assertNull(RandomRestartEngine.parseSession("v1\n$day\nidle\ndesk-reset\n-\n0\n", day))
        assertNull(RandomRestartEngine.parseSession("v1\n$day\nchallenge\n-\n-\n0\n", day))
        assertNull(RandomRestartEngine.parseSession("v1\n$day\ncomplete\ndesk-reset\n123\n1\n", day))
        assertNull(RandomRestartEngine.parseSession("v1\n$day\nchallenge\ndesk-reset\nabc\n0\n", day))
        assertNull(RandomRestartEngine.parseSession("v1\n$day\nchallenge\ndesk-reset\n123\n-1\n", day))
        assertNull(RandomRestartEngine.parseSession("too\nshort", day))
    }

    @Test
    fun `parse applies date rollover on stored yesterday session`() {
        val yesterdayRaw = RandomRestartEngine.serializeSession(
            RandomRestartEngine.createEmptySession("2026-12-21").copy(
                stage = RandomRestartStage.COMPLETE,
                challengeId = "desk-reset",
                completedToday = 3,
            ),
        )
        val parsed = RandomRestartEngine.parseSession(yesterdayRaw, day)
        assertNotNull(parsed)
        assertEquals(day, parsed!!.dateKey)
        assertEquals(0, parsed.completedToday)
        assertEquals(RandomRestartStage.COMPLETE, parsed.stage)
    }

    @Test
    fun `preferred continuation task prefers active then today plan then first open`() {
        assertNull(RandomRestartEngine.pickPreferredContinuationTask(emptyList()))
        val done = RestartContinuationTask("done", "Done", "completed", true)
        val firstOpen = RestartContinuationTask("first", "First open", "todo", false)
        val todayOpen = RestartContinuationTask("today", "Today", "todo", true)
        val active = RestartContinuationTask("active", "Active", "in_progress", false)

        assertEquals(active.id, RandomRestartEngine.pickPreferredContinuationTask(listOf(done, firstOpen, todayOpen, active))?.id)
        assertEquals(todayOpen.id, RandomRestartEngine.pickPreferredContinuationTask(listOf(done, firstOpen, todayOpen))?.id)
        assertEquals(firstOpen.id, RandomRestartEngine.pickPreferredContinuationTask(listOf(done, firstOpen))?.id)
        assertNull(RandomRestartEngine.pickPreferredContinuationTask(listOf(done)))
    }

    @Test
    fun `find challenge returns null for unknown or empty ids`() {
        assertNull(RandomRestartEngine.findChallenge(null))
        assertNull(RandomRestartEngine.findChallenge("missing"))
        assertNotNull(RandomRestartEngine.findChallenge("deep-breathing"))
        assertEquals(
            "Hít thở sâu",
            RandomRestartEngine.findChallenge("deep-breathing")?.titleVi,
        )
    }
}
