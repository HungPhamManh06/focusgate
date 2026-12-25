package com.focusgate.app.ui.v2.discover

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.TimeCapsulesSheetContent
import com.focusgate.app.ui.v2.nav.AppNavigator

/** Discover Time Capsules — live server-backed future letters. */
@Composable
fun DiscoverLettersScreen(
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
        TimeCapsulesSheetContent(isVi = isVi)
    }
}
