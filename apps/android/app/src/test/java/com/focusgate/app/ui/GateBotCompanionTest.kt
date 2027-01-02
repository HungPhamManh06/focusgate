package com.focusgate.app.ui

import com.focusgate.app.util.GateSettings
import org.junit.Assert.*
import org.junit.Test

class GateBotCompanionTest {
    @Test fun privacyAndQuietHours() {
        val hidden = GateSettings()
        assertFalse(hidden.revealTitle)
        assertTrue(hidden.copy(showTask=true).revealTitle)
        assertFalse(hidden.copy(disabled=setOf("lock"),showTask=true).revealTitle)
        assertTrue(hidden.quiet(0))
        assertFalse(hidden.quiet(15))
        assertFalse(hidden.copy(quietStart=6,quietEnd=6).quiet(6))
    }

    @Test fun onlyNavigateOnActionOrExplicitStudioLink() {
        assertNull(gateDestination(null, "start_focus", false))
        assertEquals("studio",gateDestination(null,"start_focus",true))
        assertEquals("studio",gateDestination("/focus?studio=1",null,false))
        assertEquals("mood",gateDestination("/focus?mood=1",null,false))
        assertEquals("roadmap",gateDestination("/roadmap",null,false))
        assertTrue("Tổng kết tuần" in gatePrompts(true))
    }
}
