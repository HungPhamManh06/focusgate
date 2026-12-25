package com.focusgate.app.ui.v2.discover

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.focusgate.app.ui.ReplaySheetContent
import com.focusgate.app.ui.v2.nav.AppNavigator

/** Discover Replay — live 7-day focus & streak replay. */
@Composable
fun DiscoverReplayScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxSize()) {
        ReplaySheetContent(isVi = isVi)
    }
}
