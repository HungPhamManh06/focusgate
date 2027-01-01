package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
internal fun MobileDashboard(
    initialUrl: String?,
    onRouteChanged: (String) -> Unit,
    isVi: Boolean,
    monitoring: Boolean,
    onGuard: () -> Unit,
    onNative: () -> Unit,
    onSync: () -> Unit,
    onAlarm: (() -> Unit)?,
) {
    val startUrl = remember { initialUrl }
    var reload by remember { mutableIntStateOf(0) }
    // Native controls remain available during login, navigation and network failures.
    Surface(Modifier.fillMaxSize()) {
        Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                TextButton(onClick = onGuard, contentPadding = PaddingValues(horizontal = 8.dp)) {
                    NavGuardIcon(active = monitoring)
                    Spacer(Modifier.width(6.dp))
                    Text(if (isVi) "Bảo vệ" else "Guard")
                    Spacer(Modifier.width(6.dp))
                    Surface(
                        Modifier.size(7.dp), shape = CircleShape,
                        color = if (monitoring) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                    ) {}
                }
                if (onAlarm != null) {
                    TextButton(onClick = onAlarm, modifier = Modifier.weight(1f)) {
                        Text("GateBot", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                } else Spacer(Modifier.weight(1f))
                TextButton(onClick = { reload++; onSync() }, contentPadding = PaddingValues(horizontal = 6.dp)) {
                    Text(if (isVi) "Tải lại" else "Reload")
                }
                FilledTonalButton(onClick = onNative, contentPadding = PaddingValues(horizontal = 12.dp)) {
                    Text("Android")
                }
            }
            WebDashboardScreen(
                isVi = isVi, onSyncToNative = onSync, requestedUrlVersion = reload,
                requestedUrl = startUrl, onRouteChanged = onRouteChanged,
                immersive = true, modifier = Modifier.weight(1f).fillMaxWidth(),
            )
        }
    }
}

// Scoped to the APK. Use CSS pixels at device width, including on older installs.
internal const val MOBILE_LAYOUT = """
(() => {
  const viewport = document.querySelector('meta[name="viewport"]') || document.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width,initial-scale=1,viewport-fit=cover';
  if (!viewport.isConnected) document.head.appendChild(viewport);
  if (document.getElementById('fg-android-layout')) return;
  const style = document.createElement('style');
  style.id = 'fg-android-layout';
  style.textContent = `
    @media (max-width: 767px) {
      html { -webkit-text-size-adjust: 100%; font-size: 16px; }
      body { overflow-wrap: anywhere; }
      main :is(input:not([type=checkbox],[type=radio],[type=range]),select,textarea),
      .di-panel :is(input:not([type=range]),select) { font-size: 16px; min-height: 44px; }
      main :is(.fg-button,button:not([role=switch],[role=checkbox])):not(dialog *) {
        min-height: 44px;
      }
      main .text-xs { font-size: .8125rem; line-height: 1.4; }
      main .text-sm { font-size: .9375rem; line-height: 1.45; }
      .fg-dock :is(a,button) { min-height: 50px; font-size: 12px; }
      .fg-topbar :is(button,a) { min-height: 42px; }
      [data-focus-island][data-open=true] { max-width: calc(100vw - 16px); }
    }
  `;
  document.head.appendChild(style);
})();
"""
