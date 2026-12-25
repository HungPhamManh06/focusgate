package com.focusgate.app.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MotivationStationClientTest {

    private val stationJson = """
        {
          "items": [
            {
              "id": "11111111-1111-1111-1111-111111111111",
              "title": "Vì sao mình bắt đầu",
              "url": "https://youtu.be/dQw4w9WgXcQ",
              "storagePath": null,
              "kind": "video",
              "provider": "youtube",
              "note": "Nhớ lý do nhé",
              "tags": ["focus", "why"],
              "pinned": true,
              "viewCount": 4,
              "lastViewedAtMs": 1700000000000,
              "createdAtMs": 1690000000000
            },
            {
              "id": "22222222-2222-2222-2222-222222222222",
              "title": "Ảnh bàn làm việc",
              "url": null,
              "storagePath": "d3f1c2b4-1111-2222-3333-444455556666/photo.jpg",
              "kind": "image",
              "provider": "upload",
              "note": null,
              "tags": [],
              "pinned": false,
              "viewCount": 0,
              "lastViewedAtMs": null,
              "createdAtMs": 1690000000001
            }
          ],
          "stats": {
            "total": 2, "videos": 1, "images": 1, "links": 0,
            "pinned": 1, "views": 4, "lastViewedAtMs": 1700000000000,
            "tags": ["focus", "why"]
          }
        }
    """.trimIndent()

    @Test
    fun parsesASnapshotFromTheServer() {
        val snapshot = MotivationStationClient.parseStation(stationJson)
        assertEquals(2, snapshot?.cards?.size)
        val first = snapshot!!.cards[0]
        assertEquals("Vì sao mình bắt đầu", first.title)
        assertEquals(MotivationKind.VIDEO, first.kind)
        assertEquals(MotivationProvider.YOUTUBE, first.provider)
        assertEquals(listOf("focus", "why"), first.tags)
        assertTrue(first.pinned)
        assertEquals(4, first.viewCount)
        assertEquals(1_700_000_000_000L, first.lastViewedAtMs)
        assertEquals(1_690_000_000_000L, first.createdAtMs)

        val second = snapshot.cards[1]
        assertEquals(MotivationKind.IMAGE, second.kind)
        assertEquals(MotivationProvider.UPLOAD, second.provider)
        assertNull(second.url)
        assertEquals("d3f1c2b4-1111-2222-3333-444455556666/photo.jpg", second.storagePath)
        assertNull(second.lastViewedAtMs)

        assertEquals(2, snapshot.stats.total)
        assertEquals(1, snapshot.stats.videos)
        assertEquals(1, snapshot.stats.images)
        assertEquals(4, snapshot.stats.views)
        assertEquals(listOf("focus", "why"), snapshot.stats.tags)
    }

    @Test
    fun treatsUnknownKindsAndProvidersAsSafeDefaults() {
        val json = """
            {"items":[{"id":"x","title":"t","kind":"weird","provider":"myspace","url":"https://a.com"}],"stats":{}}
        """.trimIndent()
        val card = MotivationStationClient.parseStation(json)?.cards?.single()
        assertEquals(MotivationKind.LINK, card?.kind)
        assertEquals(MotivationProvider.OTHER, card?.provider)
        assertEquals(0, MotivationStationClient.parseStation(json)?.stats?.total)
    }

    @Test
    fun rejectsBodiesThatAreNotSnapshots() {
        assertNull(MotivationStationClient.parseStation(null))
        assertNull(MotivationStationClient.parseStation(""))
        assertNull(MotivationStationClient.parseStation("not json"))
        assertNull(MotivationStationClient.parseStation("""{"error":"Unauthorized"}"""))
    }

    @Test
    fun unwrapsWriteResponses() {
        val wrapped = """{"snapshot":$stationJson}"""
        assertEquals(2, MotivationStationClient.parseSnapshotWrapper(wrapped)?.cards?.size)
        // The GET body is already a snapshot; the same helper accepts it too.
        assertEquals(2, MotivationStationClient.parseSnapshotWrapper(stationJson)?.cards?.size)
        assertNull(MotivationStationClient.parseSnapshotWrapper("""{"error":"nope"}"""))
    }

    @Test
    fun parsesTheDailyNudge() {
        val nudge = """
            {"item":{"id":"11111111-1111-1111-1111-111111111111","title":"Thẻ","kind":"video","provider":"youtube","url":"https://youtu.be/dQw4w9WgXcQ","tags":[],"viewCount":0,"createdAtMs":1},
             "shownToday":false,"nudgeEnabled":true}
        """.trimIndent()
        val parsed = MotivationStationClient.parseNudge(nudge)
        assertEquals("Thẻ", parsed?.card?.title)
        assertFalse(parsed!!.shownToday)
        assertTrue(parsed.nudgeEnabled)

        val empty = MotivationStationClient.parseNudge("""{"item":null,"shownToday":true,"nudgeEnabled":false}""")
        assertNull(empty?.card)
        assertTrue(empty!!.shownToday)
        assertFalse(empty.nudgeEnabled)

        assertNull(MotivationStationClient.parseNudge(null))
        assertNull(MotivationStationClient.parseNudge("""{"error":"Unauthorized"}"""))
    }
}
