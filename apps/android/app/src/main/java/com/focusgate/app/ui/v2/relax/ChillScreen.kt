package com.focusgate.app.ui.v2.relax

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.focusgate.app.ui.ChillLoungeSheetContent
import com.focusgate.app.ui.v2.nav.AppNavigator

/** Chill Lounge - minimal wrapper for ChillLoungeSheetContent. */
@Composable
fun ChillScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.fillMaxSize()) {
            ChillLoungeSheetContent(
                isVi = isVi,
                onDismiss = { },
            )
        }
    }
}