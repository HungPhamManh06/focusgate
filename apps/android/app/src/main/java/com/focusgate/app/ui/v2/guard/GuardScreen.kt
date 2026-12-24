package com.focusgate.app.ui.v2.guard

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.v2.nav.AppNavigator

@Composable
fun GuardScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().padding(16.dp)) {
        Text("GuardPlaceholder")
    }
}
