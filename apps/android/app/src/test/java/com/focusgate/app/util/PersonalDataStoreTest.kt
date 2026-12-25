package com.focusgate.app.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PersonalDataStoreTest {

    @Test
    fun encodesAndParsesRewardShop() {
        val items = listOf(
            PersonalRewardItem("coffee", "Coffee", 60),
            PersonalRewardItem("custom-1", "Long walk", 45, "walk"),
        )
        val encoded = PersonalDataStore.encodeRewards(items)
        val parsed = PersonalDataStore.parseRewards(encoded)
        assertEquals(items, parsed)
    }

    @Test
    fun clampsRewardCostAndSkipsInvalidEntries() {
        val raw = """[
            {"id":"a","title":"Ok","costMinutes":9999},
            {"id":"","title":"Missing id","costMinutes":30},
            {"id":"b","costMinutes":30},
            "nope"
        ]"""
        val parsed = PersonalDataStore.parseRewards(raw)
        assertEquals(listOf(PersonalRewardItem("a", "Ok", 600)), parsed)
        assertNull(PersonalDataStore.parseRewards("not json"))
        assertNull(PersonalDataStore.parseRewards(null))
    }

    @Test
    fun encodesAndParsesClaimedRewards() {
        val claimed = listOf(
            ClaimedRewardRecord("c1", "Coffee", "", 60, "25/12 10:00"),
            ClaimedRewardRecord("c2", "Movie", "", 90, "24/12 21:00"),
        )
        val parsed = PersonalDataStore.parseClaimed(PersonalDataStore.encodeClaimed(claimed))
        assertEquals(claimed, parsed)
        assertNull(PersonalDataStore.parseClaimed("{bad"))
    }

    @Test
    fun backupRoundTripKeepsOnlySafeEntries() {
        val payload = PersonalDataStore.buildBackupPayload(
            personal = mapOf(
                PersonalDataStore.KEY_REWARD_SHOP to "[{\"id\":\"a\"}]",
                "focusgate:personal-reward-claimed" to "[]",
                "unrelated" to "skip me",
            ),
            preferences = mapOf(
                "policy_language" to "vi",
                "auto_night_oled" to true,
                "app_theme_preset" to "obsidian",
            ),
            exportedAt = "2026-12-25T00:00:00Z",
        )
        val backup = PersonalDataStore.parseBackup(payload)
        assertEquals(2, backup.personal.size)
        assertFalse(backup.personal.containsKey("unrelated"))
        assertEquals("vi", backup.preferences["policy_language"])
        assertEquals(true, backup.preferences["auto_night_oled"])
        val root = FgJson.parseObject(payload)!!
        assertEquals(6, (root["keysCount"] as Number).toInt())
        assertTrue((root["app"] as String).contains("FocusGate"))
    }

    @Test
    fun backupRejectsInvalidOrForeignFilesAndSecrets() {
        val bad = "{\"foo\":\"bar\"}"
        try {
            PersonalDataStore.parseBackup(bad)
            throw AssertionError("Expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
            // expected
        }

        val withSecrets = """{
            "localStorage": {"focusgate:personal-motto": "Keep going", "evil": "x"},
            "preferences": {"access_token": "secret", "refresh_token": "secret", "policy_language": "en"}
        }"""
        val backup = PersonalDataStore.parseBackup(withSecrets)
        assertEquals("Keep going", backup.personal["focusgate:personal-motto"])
        assertFalse(backup.personal.containsKey("evil"))
        assertEquals("en", backup.preferences["policy_language"])
        assertFalse(backup.preferences.containsKey("access_token"))
        assertFalse(backup.preferences.containsKey("refresh_token"))
    }

    @Test
    fun jsonCodecRoundTripsEscapedStringsAndNestedValues() {
        val original = mapOf(
            "text" to "line1\n\"quoted\" \\ slash",
            "list" to listOf(1, 2.5, true, null, "x"),
            "nested" to mapOf("a" to 1),
        )
        val encoded = FgJson.stringify(original)
        val decoded = FgJson.parseObject(encoded)!!
        assertEquals("line1\n\"quoted\" \\ slash", decoded["text"])
        val list = decoded["list"] as List<*>
        assertEquals(2.5, (list[1] as Number).toDouble(), 0.0)
        assertEquals(true, list[2])
        assertNull(list[3])
        assertEquals("x", list[4])
    }
}
