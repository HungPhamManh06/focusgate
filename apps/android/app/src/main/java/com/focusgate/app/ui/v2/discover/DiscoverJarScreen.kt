package com.focusgate.app.ui.v2.discover

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.focusgate.app.ui.VictoryJarSheetContent
import com.focusgate.app.ui.v2.nav.AppNavigator

/** Discover Victory Jar — live server-backed victory notes, pin, draw, and delete. */
@Composable
fun DiscoverJarScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxSize()) {
        VictoryJarSheetContent(isVi = isVi)
    }
}
