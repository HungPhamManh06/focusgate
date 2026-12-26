package com.focusgate.app.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.focusgate.app.util.AgentPreferences

private const val GAME_LOOP_STORAGE_KEY = "focusgate:game-loop:v1"
private const val GAME_LOOP_COINS_SYNC_KEY = "focusgate:game-loop:coins-sync:v1"

/** The WebView may only load the FocusGate web app or local dev hosts. */
private fun isAllowedWebHost(host: String?): Boolean {
    val h = host?.lowercase() ?: return false
    val appHost = runCatching { java.net.URI(AgentPreferences.DEFAULT_API_BASE_URL).host?.lowercase() }.getOrNull()
    return h == appHost || h == "localhost" || h == "127.0.0.1" || h == "10.0.2.2"
}

/** External media stays out of the app WebView, which cannot reliably host every provider player. */
private fun isExternalMediaHost(host: String?): Boolean {
    val value = host?.lowercase()?.trimEnd('.') ?: return false
    return value == "youtu.be" ||
        value == "youtube.com" || value.endsWith(".youtube.com") ||
        value == "tiktok.com" || value.endsWith(".tiktok.com")
}

private fun openExternalMedia(context: Context, uri: Uri): Boolean {
    if (!isExternalMediaHost(uri.host)) return false
    return runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }.getOrDefault(false)
}

/** Two-way wallet bridge between the web game loop and native Android coins. */
private class WebCoinsBridge(
    private val context: Context,
    private val webView: WebView,
) {
    /** Web coin change: apply only when it is newer than the native wallet. */
    @JavascriptInterface
    fun onCoinsChanged(coins: Int, updatedAtMs: Long) {
        if (coins < 0) return
        webView.post {
            AgentPreferences.setSanctuaryCoinsFromWeb(context, coins, updatedAtMs)
        }
    }

    /** Called once after a page loads with the web wallet, or -1 when empty. */
    @JavascriptInterface
    fun onWebCoinsReady(coins: Int, updatedAtMs: Long) {
        webView.post {
            val nativeUpdatedAt = AgentPreferences.getSanctuaryCoinsUpdatedAt(context)
            if (coins >= 0 && updatedAtMs >= nativeUpdatedAt) {
                AgentPreferences.setSanctuaryCoinsFromWeb(context, coins, updatedAtMs)
            } else {
                pushNativeCoins()
            }
        }
    }

    fun pushNativeCoins() {
        val nativeCoins = AgentPreferences.getSanctuaryCoins(context)
        val stamp = maxOf(AgentPreferences.getSanctuaryCoinsUpdatedAt(context), System.currentTimeMillis())
        val js = "(function(){try{" +
            "var k='$GAME_LOOP_STORAGE_KEY';" +
            "var raw=localStorage.getItem(k);" +
            "var s=raw?JSON.parse(raw):{};" +
            "if(!s||typeof s!=='object'){s={};}" +
            "s.coins=$nativeCoins;" +
            "localStorage.setItem(k,JSON.stringify(s));" +
            "localStorage.setItem('$GAME_LOOP_COINS_SYNC_KEY',JSON.stringify({coins:$nativeCoins,updatedAtMs:$stamp}));" +
            "window.dispatchEvent(new CustomEvent('focusgate:game-loop-updated',{detail:s}));" +
            "}catch(e){}})();"
        webView.evaluateJavascript(js, null)
    }

    companion object {
        fun pageReadyScript(): String =
            "(function(){try{" +
                "var raw=localStorage.getItem('$GAME_LOOP_STORAGE_KEY');" +
                "if(raw){var s=JSON.parse(raw);" +
                "if(s&&typeof s.coins==='number'){" +
                "var u=0;var m=localStorage.getItem('$GAME_LOOP_COINS_SYNC_KEY');" +
                "if(m){try{var p=JSON.parse(m);if(p&&typeof p.updatedAtMs==='number'){u=p.updatedAtMs;}}catch(e2){}}" +
                "window.FocusGateNative.onWebCoinsReady(s.coins,u);return;}}" +
                "window.FocusGateNative.onWebCoinsReady(-1,0);" +
                "}catch(e){try{window.FocusGateNative.onWebCoinsReady(-1,0);}catch(_){}}})();"
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun WebDashboardScreen(
    isVi: Boolean,
    onSyncToNative: () -> Unit,
    requestedUrl: String? = null,
    requestedUrlVersion: Int = 0,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var canGoBack by remember { mutableStateOf(false) }
    var progress by remember { mutableIntStateOf(100) }
    var currentUrl by remember {
        mutableStateOf(requestedUrl ?: AgentPreferences.DEFAULT_API_BASE_URL)
    }

    LaunchedEffect(requestedUrl, requestedUrlVersion) {
        val nextUrl = requestedUrl ?: return@LaunchedEffect
        currentUrl = nextUrl
        webViewRef?.loadUrl(nextUrl)
    }

    BackHandler(enabled = canGoBack) {
        webViewRef?.goBack()
    }

    val baseUrl = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
    val quickRoutes = if (isVi) {
        listOf(
            "Tổng quan" to "$baseUrl/",
            "Phòng 3D" to "$baseUrl/?view=room",
            "Kế hoạch" to "$baseUrl/planner",
            "Nhiệm vụ" to "$baseUrl/tasks",
            "Tập trung" to "$baseUrl/focus",
            "Hạng" to "$baseUrl/rank",
            "Ví thưởng" to "$baseUrl/wallet",
            "Thống kê" to "$baseUrl/statistics",
            "Khám phá" to "$baseUrl/discover",
            "Xả hơi" to "$baseUrl/relax",
            "Thiết bị" to "$baseUrl/devices",
            "Cài đặt" to "$baseUrl/settings",
        )
    } else {
        listOf(
            "Home" to "$baseUrl/",
            "3D Room" to "$baseUrl/?view=room",
            "Planner" to "$baseUrl/planner",
            "Tasks" to "$baseUrl/tasks",
            "Focus" to "$baseUrl/focus",
            "Rank" to "$baseUrl/rank",
            "Wallet" to "$baseUrl/wallet",
            "Stats" to "$baseUrl/statistics",
            "Discover" to "$baseUrl/discover",
            "Chill" to "$baseUrl/relax",
            "Devices" to "$baseUrl/devices",
            "Settings" to "$baseUrl/settings",
        )
    }

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    onClick = {
                        if (canGoBack) {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            webViewRef?.goBack()
                        }
                    },
                ) {
                    Text(
                        text = if (isVi) "← Lùi" else "← Back",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (canGoBack) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f),
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    )
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        webViewRef?.reload()
                    },
                ) {
                    Text(
                        text = if (isVi) "↻ Tải lại" else "↻ Reload",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    )
                }
            }
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.primaryContainer,
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    onSyncToNative()
                },
            ) {
                Text(
                    text = if (isVi) "Đồng bộ sang App" else "Sync to App",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            quickRoutes.forEach { (label, targetUrl) ->
                val isCurrent = currentUrl.trimEnd('/') == targetUrl.trimEnd('/')
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (isCurrent) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest,
                    border = BorderStroke(
                        1.dp,
                        if (isCurrent) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                    ),
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        currentUrl = targetUrl
                        webViewRef?.loadUrl(targetUrl)
                    },
                ) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Medium,
                        color = if (isCurrent) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                    )
                }
            }
        }
        Text(
            text = if (isVi) {
                "↔ Đã đăng nhập: xu đồng bộ theo tài khoản trên mọi thiết bị. Chưa đăng nhập: xu chỉ đồng bộ giữa trang web này (trong WebView) và app trên cùng điện thoại."
            } else {
                "↔ Signed in: coins sync with your account on every device. Signed out: game coins only sync between this web page (in the WebView) and the app on the same phone."
            },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 2.dp),
        )
        if (progress in 1..99) {
            LinearProgressIndicator(
                progress = { progress / 100f },
                modifier = Modifier.fillMaxWidth(),
            )
        } else {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        // Keep video surfaces on the GPU. Compose overlays can otherwise leave
                        // embedded players audible while their video layer stays black.
                        setLayerType(View.LAYER_TYPE_HARDWARE, null)
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.useWideViewPort = true
                        settings.loadWithOverviewMode = true
                        val cookieManager = CookieManager.getInstance()
                        cookieManager.setAcceptCookie(true)
                        cookieManager.setAcceptThirdPartyCookies(this, true)

                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(
                                view: WebView?,
                                request: WebResourceRequest?,
                            ): Boolean {
                                val uri = request?.url ?: return false
                                val scheme = uri.scheme?.lowercase()
                                if (scheme != "http" && scheme != "https") return true
                                if (request.isForMainFrame && isExternalMediaHost(uri.host)) {
                                    return openExternalMedia(ctx, uri)
                                }
                                // Block other sites so only the FocusGate app can reach the coin bridge.
                                return !isAllowedWebHost(uri.host)
                            }

                            override fun onPageFinished(view: WebView?, url: String?) {
                                super.onPageFinished(view, url)
                                canGoBack = view?.canGoBack() == true
                                if (url != null) currentUrl = url
                                val host = url?.let { runCatching { android.net.Uri.parse(it).host }.getOrNull() }
                                if (isAllowedWebHost(host)) {
                                    view?.evaluateJavascript(WebCoinsBridge.pageReadyScript(), null)
                                }
                            }
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                progress = newProgress
                            }
                        }
                        addJavascriptInterface(
                            WebCoinsBridge(ctx.applicationContext, this),
                            "FocusGateNative",
                        )
                        loadUrl(currentUrl)
                        webViewRef = this
                    }
                },
                update = { view ->
                    webViewRef = view
                    canGoBack = view.canGoBack()
                },
            )
        }
    }
}
