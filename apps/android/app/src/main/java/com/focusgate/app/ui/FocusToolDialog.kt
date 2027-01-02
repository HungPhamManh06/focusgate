package com.focusgate.app.ui

import android.view.WindowManager
import androidx.activity.ComponentDialog
import androidx.activity.addCallback
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCompositionContext
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalContext
import androidx.core.view.WindowCompat

/** Non-floating window so the timer and the bottom controls share the same safe area. */
@Composable
internal fun FocusToolDialog(onBack: () -> Unit, lightBackground: Boolean = false, content: @Composable () -> Unit) {
    val context = LocalContext.current
    val parent = rememberCompositionContext()
    val currentBack by rememberUpdatedState(onBack)
    val currentContent by rememberUpdatedState(content)
    DisposableEffect(context, parent, lightBackground) {
        val dialog = ComponentDialog(context, android.R.style.Theme_Material_NoActionBar)
        val window = checkNotNull(dialog.window)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val root = ComposeView(dialog.context)
        root.setParentCompositionContext(parent)
        root.setContent { currentContent() }
        dialog.setContentView(root)
        dialog.onBackPressedDispatcher.addCallback { currentBack() }
        dialog.show()
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = lightBackground
            isAppearanceLightNavigationBars = lightBackground
        }
        onDispose {
            dialog.dismiss()
            root.disposeComposition()
        }
    }
}
