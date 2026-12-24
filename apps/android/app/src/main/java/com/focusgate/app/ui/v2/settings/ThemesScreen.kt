package com.focusgate.app.ui.v2.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.v2.nav.AppNavigator

@Composable
fun ThemesScreen(
    nav: AppNavigator,
    isVi: Boolean,
    currentPreset: String,
    onThemePresetChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().padding(16.dp)) {
        Text("ThemesPlaceholder")
    }
}
