package com.focusgate.app.ui.v2.discover

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.VictoryJarSheetContent
import com.focusgate.app.ui.v2.nav.AppNavigator

/** Discover Victory Jar — live server-backed victory notes, pin, draw, and delete. */
@Composable
fun DiscoverJarScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 28.dp),
    ) {
        VictoryJarSheetContent(isVi = isVi)
    }
}
