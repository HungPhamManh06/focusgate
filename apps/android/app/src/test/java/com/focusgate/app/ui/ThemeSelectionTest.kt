package com.focusgate.app.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class ThemeSelectionTest {
    @Test fun scheduledOledDoesNotReplaceTheDaytimePalette() {
        for (id in listOf("auto", "smarthome", "crimson", "obsidian", "matcha", "nordic", "espresso", "velvet", "wellness")) {
            for (hour in 0..23) {
                assertEquals(id, effectiveTheme(id, false, hour))
                assertEquals(if (hour in 6..21) id else "obsidian", effectiveTheme(id, true, hour))
            }
        }
    }
}
