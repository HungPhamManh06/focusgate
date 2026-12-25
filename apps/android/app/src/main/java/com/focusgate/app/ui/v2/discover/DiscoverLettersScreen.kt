package com.focusgate.app.ui.v2.discover

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.focusgate.app.ui.TimeCapsulesSheetContent
import com.focusgate.app.ui.v2.nav.AppNavigator

/** Discover Time Capsules — live server-backed future letters. */
@Composable
fun DiscoverLettersScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxSize()) {
        TimeCapsulesSheetContent(isVi = isVi)
    }
}
