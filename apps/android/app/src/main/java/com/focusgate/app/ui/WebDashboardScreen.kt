package com.focusgate.app.ui

import android.annotation.SuppressLint
import android.webkit.WebResourceError
import android.webkit.WebResourceResponse
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.platform.LocalConfiguration
import com.focusgate.app.ui.v2.design.FgErrorState
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.ViewGroup.LayoutParams as ViewLayoutParams
import android.webkit.ValueCallback
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
private val TIKTOK_PLAYER_PATH = Regex("/player/v1/[0-9]{6,25}")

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
    immersive: Boolean = false,
    onRouteChanged: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    var pendingPicker by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        pendingPicker?.onReceiveValue(uri?.let { arrayOf(it) })
        pendingPicker = null
    }
    val haptic = LocalHapticFeedback.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var canGoBack by remember { mutableStateOf(false) }
    var progress by remember { mutableIntStateOf(100) }
    var currentUrl by remember {
        mutableStateOf(requestedUrl ?: AgentPreferences.DEFAULT_API_BASE_URL)
    }

    var failed by remember { mutableStateOf(false) }
    val missing = remember { runCatching { WebView.getCurrentWebViewPackage() == null }.getOrDefault(true) }
    if (missing) {
        FgErrorState(
            message = if (isVi) "Hãy cài đặt hoặc cập nhật Android System WebView để mở trang web." else "Install or update Android System WebView to open the dashboard.",
            modifier = modifier.padding(16.dp),
        )
        return
    }
    LifecycleResumeEffect(webViewRef) {
        val active = webViewRef
        active?.onResume()
        onPauseOrDispose {
            if (active?.isAttachedToWindow == true) {
                active.evaluateJavascript("document.querySelectorAll('video,audio').forEach(m=>m.pause())", null)
                active.onPause()
            }
        }
    }
    LaunchedEffect(webViewRef, requestedUrl, requestedUrlVersion) {
        val browser = webViewRef ?: return@LaunchedEffect
        val nextUrl = requestedUrl ?: AgentPreferences.DEFAULT_API_BASE_URL
        val target = Uri.parse(nextUrl)
        if (target.scheme !in listOf("https", "http") || !isAllowedWebHost(target.host)) {
            failed = true
            return@LaunchedEffect
        }
        if (immersive && browser.url != null) {
            browser.reload()
        } else {
            currentUrl = nextUrl
            browser.loadUrl(nextUrl)
        }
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
        if (!immersive) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    enabled = canGoBack,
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
        if (LocalConfiguration.current.screenHeightDp >= 560) {
            Text(
                text = if (isVi) "Đăng nhập để đồng bộ xu giữa các thiết bị." else "Sign in to sync coins across devices.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
            )
        }
        }
        if (progress in 1..99) {
            LinearProgressIndicator(
                progress = { progress / 100f },
                modifier = Modifier.fillMaxWidth(),
            )
        } else if (!immersive) {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        // Give viewport-sized media the measured height, including inside iframes.
                        layoutParams = ViewLayoutParams(ViewLayoutParams.MATCH_PARENT, ViewLayoutParams.MATCH_PARENT)
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.useWideViewPort = true
                        settings.loadWithOverviewMode = false
                        settings.allowFileAccess = false
                        settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        settings.setSupportZoom(true)
                        settings.builtInZoomControls = true
                        settings.displayZoomControls = false
                        if (immersive) {
                            settings.textZoom = (resources.configuration.fontScale.coerceAtLeast(1f) * 100).toInt()
                        }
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
                                    openExternalMedia(ctx, uri)
                                    return true
                                }
                                // Only the mobile dashboard has no native wallet bridge.
                                if (immersive && !request.isForMainFrame && scheme == "https" &&
                                    uri.host == "www.tiktok.com" && uri.path?.matches(TIKTOK_PLAYER_PATH) == true
                                ) return false
                                // Block other sites so only the FocusGate app can reach the coin bridge.
                                return !isAllowedWebHost(uri.host)
                            }

                            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                                currentUrl = url
                                failed = false
                            }

                            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                if (request.isForMainFrame) failed = true
                            }

                            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                                if (request.isForMainFrame && response.statusCode >= 400) failed = true
                            }

                            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                                canGoBack = view.canGoBack()
                                if (url != null) {
                                    currentUrl = url
                                    val uri = Uri.parse(url)
                                    if (immersive && uri.scheme == "https" && uri.host == Uri.parse(baseUrl).host &&
                                        !uri.path.orEmpty().startsWith("/auth/")) onRouteChanged(url)
                                }
                            }

                            override fun onPageFinished(view: WebView?, url: String?) {
                                super.onPageFinished(view, url)
                                canGoBack = view?.canGoBack() == true
                                if (url != null) currentUrl = url
                                val host = url?.let { runCatching { android.net.Uri.parse(it).host }.getOrNull() }
                                if (!failed && isAllowedWebHost(host) && immersive) {
                                    view?.evaluateJavascript(MOBILE_LAYOUT, null)
                                } else if (!failed && isAllowedWebHost(host)) {
                                    view?.evaluateJavascript(WebCoinsBridge.pageReadyScript(), null)
                                }
                            }
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onShowFileChooser(
                                webView: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams,
                            ): Boolean {
                                if (!immersive || pendingPicker != null || failed) return false
                                val page = Uri.parse(webView.url ?: return false)
                                if (page.scheme != "https" || page.host != Uri.parse(baseUrl).host) return false
                                val types = params.acceptTypes.flatMap { it.split(",") }.map { it.trim() }
                                    .filter { it.startsWith("image/") || it.startsWith("video/") }
                                if (types.isEmpty()) return false
                                pendingPicker = callback
                                return runCatching { picker.launch(types.toTypedArray()); true }.getOrElse {
                                    pendingPicker = null
                                    false
                                }
                            }
                            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                progress = newProgress
                            }
                        }
                        if (!immersive) addJavascriptInterface(
                            WebCoinsBridge(ctx.applicationContext, this),
                            "FocusGateNative",
                        )
                        webViewRef = this
                    }
                },
                onRelease = { view ->
                    pendingPicker?.onReceiveValue(null)
                    pendingPicker = null
                    view.stopLoading()
                    view.removeJavascriptInterface("FocusGateNative")
                    view.webChromeClient = null
                    view.webViewClient = WebViewClient()
                    view.onPause()
                    view.destroy()
                    webViewRef = null
                },
                update = { view ->
                    webViewRef = view
                    canGoBack = view.canGoBack()
                },
            )
            if (failed) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
                        FgErrorState(
                            message = if (isVi) "Không thể mở trang. Kiểm tra kết nối và thử lại." else "Page unavailable. Check your connection and retry.",
                            onRetry = { webViewRef?.reload() },
                            retryLabel = if (isVi) "Thử lại" else "Retry",
                        )
                    }
                }
            }
        }
    }
}
