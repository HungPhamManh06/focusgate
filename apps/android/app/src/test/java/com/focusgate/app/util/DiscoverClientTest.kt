package com.focusgate.app.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DiscoverClientTest {

    @Test
    fun parsesVictoryNoteList() {
        val json = """
            {
              "notes": [
                { "id": "n1", "body": "Finished the report", "isPinned": true, "createdAt": "2026-12-24T09:00:00Z" },
                { "id": "n2", "body": "Walked 5km", "isPinned": false, "createdAt": "2026-12-23T09:00:00Z" },
                { "id": "n3", "body": "Missing createdAt" }
              ]
            }
        """.trimIndent()
        val notes = DiscoverClient.parseVictoryNotes(json)
        assertEquals(3, notes?.size)
        assertEquals("n1", notes!![0].id)
        assertTrue(notes[0].isPinned)
        assertEquals("Walked 5km", notes[1].body)
        assertFalse(notes[1].isPinned)
    }

    @Test
    fun parsesEmptyNoteListAndRejectsInvalidJson() {
        assertEquals(emptyList<VictoryNote>(), DiscoverClient.parseVictoryNotes("""{"notes":[]}"""))
        assertNull(DiscoverClient.parseVictoryNotes(null))
        assertNull(DiscoverClient.parseVictoryNotes("not json"))
    }

    @Test
    fun parsesSingleNoteAndDrawResult() {
        val created = """{"id":"n1","body":"Win","isPinned":false,"createdAt":"2026-12-24T09:00:00Z"}"""
        assertEquals("Win", DiscoverClient.parseVictoryNote(created)?.body)
        assertEquals("Win", DiscoverClient.parseDrawnVictoryNote("""{"note":$created}""")?.body)
        assertNull(DiscoverClient.parseDrawnVictoryNote("""{"note":null}"""))
    }

    @Test
    fun parsesTimeCapsuleList() {
        val json = """
            {
              "capsules": [
                {
                  "id": "c1", "unlockKind": "date", "unlockDate": "2027-01-24",
                  "targetFocusMinutes": null, "currentFocusMinutes": null,
                  "createdAt": "2026-12-24T10:00:00Z", "state": "sealed"
                },
                {
                  "id": "c2", "unlockKind": "focus_minutes", "unlockDate": null,
                  "targetFocusMinutes": 300, "currentFocusMinutes": 120,
                  "createdAt": "2026-12-22T10:00:00Z", "state": "opened"
                },
                { "id": "bad", "unlockKind": "unknown", "createdAt": "2026-12-24T10:00:00Z" }
              ]
            }
        """.trimIndent()
        val capsules = DiscoverClient.parseTimeCapsules(json)
        assertEquals(2, capsules?.size)
        val first = capsules!![0]
        assertEquals("date", first.unlockKind)
        assertEquals("2027-01-24", first.unlockDate)
        assertEquals("sealed", first.state)
        assertNull(first.targetFocusMinutes)
        val second = capsules[1]
        assertEquals("focus_minutes", second.unlockKind)
        assertEquals(300, second.targetFocusMinutes)
        assertEquals(120, second.currentFocusMinutes)
        assertEquals("opened", second.state)
    }

    @Test
    fun parsesOpenedLetterBody() {
        val json = """
            {
              "id": "c1", "unlockKind": "date", "unlockDate": "2026-12-01",
              "createdAt": "2026-11-01T00:00:00Z", "state": "opened",
              "body": "Remember why you started."
            }
        """.trimIndent()
        assertEquals("Remember why you started.", DiscoverClient.parseOpenedBody(json))
        assertNull(DiscoverClient.parseOpenedBody("""{"unlockKind":"date"}"""))
        assertNull(DiscoverClient.parseOpenedBody(null))
    }

    @Test
    fun parsesReplaySummary() {
        val json = """
            {
              "today": "2026-12-24",
              "summary": {
                "periodDays": 30, "startDate": "2026-11-25", "endDate": "2026-12-24",
                "hasActivity": true, "focusMinutes": 420, "previousFocusMinutes": 300,
                "focusDeltaPercent": 40, "validSessionCount": 14, "completedSessionCount": 16,
                "validRate": 0.875, "activeDays": 12, "peakHour": 9,
                "tasksCompleted": 27, "previousTasksCompleted": 20, "topCategory": "study",
                "guardHeldDays": 18, "shieldDays": 3, "rescuedDays": 1,
                "brokenDays": 2, "blockedAttempts": 11, "coinsEarned": 150, "xpEarned": 320,
                "titleId": "steady_keeper"
              }
            }
        """.trimIndent()
        val summary = DiscoverClient.parseReplaySummary(json)
        assertEquals(30, summary?.periodDays)
        assertTrue(summary?.hasActivity == true)
        assertEquals(420, summary?.focusMinutes)
        assertEquals(300, summary?.previousFocusMinutes)
        assertEquals(9, summary?.peakHour)
        assertEquals(27, summary?.tasksCompleted)
        assertEquals(11, summary?.blockedAttempts)
        assertEquals("steady_keeper", summary?.titleId)
        assertNull(DiscoverClient.parseReplaySummary("""{"today":"2026-12-24"}"""))
    }
}
