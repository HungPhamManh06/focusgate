package com.focusgate.app.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PartnersClientTest {

    @Test
    fun parsesOverviewWithPartnersAndPendingInvite() {
        val json = """
            {
              "pendingInviteCode": "ABC123",
              "partners": [
                {
                  "partnershipId": "p-1",
                  "partnerUserId": "u-1",
                  "displayName": "Minh",
                  "gateStatus": "focusing",
                  "remainingTasks": 2,
                  "completedToday": 3,
                  "lastCheer": { "message": "Keep going!", "createdAt": "2026-12-24T10:00:00Z" }
                }
              ]
            }
        """.trimIndent()
        val overview = PartnersClient.parseOverview(json)
        assertEquals("ABC123", overview?.pendingInviteCode)
        assertEquals(1, overview?.partners?.size)
        val partner = overview!!.partners[0]
        assertEquals("p-1", partner.partnershipId)
        assertEquals("u-1", partner.partnerUserId)
        assertEquals("Minh", partner.displayName)
        assertEquals("focusing", partner.gateStatus)
        assertEquals(2, partner.remainingTasks)
        assertEquals(3, partner.completedToday)
        assertEquals("Keep going!", partner.lastCheerMessage)
        assertEquals("2026-12-24T10:00:00Z", partner.lastCheerAt)
    }

    @Test
    fun parsesEmptyOverview() {
        val overview = PartnersClient.parseOverview("""{"pendingInviteCode":null,"partners":[]}""")
        assertTrue(overview != null)
        assertNull(overview?.pendingInviteCode)
        assertTrue(overview?.partners?.isEmpty() == true)
    }

    @Test
    fun rejectsBlankOrInvalidJson() {
        assertNull(PartnersClient.parseOverview(null))
        assertNull(PartnersClient.parseOverview(""))
        assertNull(PartnersClient.parseOverview("not json"))
    }

    @Test
    fun skipsPartnersWithoutIdsAndFallsBackForUnknownGateStatus() {
        val json = """
            {
              "partners": [
                { "displayName": "No ids", "gateStatus": "locked" },
                { "partnershipId": "p-2", "partnerUserId": "u-2", "gateStatus": "weird" }
              ]
            }
        """.trimIndent()
        val overview = PartnersClient.parseOverview(json)
        assertEquals(1, overview?.partners?.size)
        val partner = overview!!.partners[0]
        assertEquals("Partner", partner.displayName)
        assertEquals("open", partner.gateStatus)
        assertEquals(0, partner.remainingTasks)
        assertEquals(0, partner.completedToday)
        assertNull(partner.lastCheerMessage)
    }

    @Test
    fun parsesInviteCodeResponse() {
        assertEquals("XY99", PartnersClient.parseInviteCode("""{"inviteCode":"XY99"}"""))
        assertNull(PartnersClient.parseInviteCode("""{"inviteCode":""}"""))
        assertNull(PartnersClient.parseInviteCode("""{}"""))
        assertNull(PartnersClient.parseInviteCode(null))
    }

    @Test
    fun parsesCheerResponse() {
        assertTrue(PartnersClient.parseCheerSent("""{"sent":true}"""))
        assertFalse(PartnersClient.parseCheerSent("""{"sent":false}"""))
        assertFalse(PartnersClient.parseCheerSent("""not json"""))
        assertFalse(PartnersClient.parseCheerSent(null))
    }

    @Test
    fun gateStatusLabelsBilingual() {
        assertEquals("Đang tập trung", PartnersClient.gateStatusLabel("focusing", true))
        assertEquals("Focusing", PartnersClient.gateStatusLabel("focusing", false))
        assertEquals("Đang khóa cổng", PartnersClient.gateStatusLabel("locked", true))
        assertEquals("Gate locked", PartnersClient.gateStatusLabel("locked", false))
        assertEquals("Đã mở cổng", PartnersClient.gateStatusLabel("open", true))
        assertEquals("Gate open", PartnersClient.gateStatusLabel("open", false))
    }
}
