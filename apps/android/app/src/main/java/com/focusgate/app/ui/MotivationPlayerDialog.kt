package com.focusgate.app.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.focusgate.app.util.MotivationCard
import com.focusgate.app.util.MotivationStationEngine

/**
 * In-app player for a motivation card.
 *
 * Loads the official embed for YouTube / TikTok / Facebook / Instagram in a
 * `WebView`, so the video plays inside the app instead of kicking the user out to
 * TikTok or the browser (which is what "Mở" used to do).
 *
 * Three things break embedded video on Android and are handled here:
 * 1. **No `Referer`** — YouTube answers "Error 153 / video player configuration
 *    error" when the request has no referer, which is the default in a WebView.
 *    We send `Referer`/`Origin` of the app and the matching embed origin.
 * 2. **The default WebView user agent** ends with `…; wv)` and TikTok/Meta serve a
 *    "browser not supported" page for it. We present a plain Chrome mobile UA.
 * 3. **Silent failures** — a blocked or unavailable video used to be a black box.
 *    Now there is a spinner, an error line, "Thử lại" and always an
 *    "Mở bằng app …" escape hatch (plus the source page inside the same WebView).
 *
 * Vertical players (TikTok, Instagram reels) get a 9:16 box; everything else 16:9.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun MotivationPlayerDialog(
    card: MotivationCard,
    isVi: Boolean,
    onDismiss: () -> Unit,
    targetUrl: String? = null,
) {
    val context = LocalContext.current
    val embed = MotivationStationEngine.embedUrl(card)
    val source = card.url
    val initial = targetUrl ?: embed ?: source
    if (initial == null) return

    val vertical = MotivationStationEngine.embedIsVertical(card.provider, card.url)

    var useSourcePage by remember(card.id) { mutableStateOf(targetUrl != null) }
    var reloadKey by remember(card.id) { mutableStateOf(0) }
    var loading by remember(card.id) { mutableStateOf(true) }
    var errorText by remember(card.id) { mutableStateOf<String?>(null) }
    // Without the system WebView package nothing can play; say so instead of a black box.
    val webViewMissing by remember {
        mutableStateOf(runCatching { WebView.getCurrentWebViewPackage() == null }.getOrDefault(false))
    }

    val url = when {
        useSourcePage -> targetUrl ?: source ?: initial
        else -> embed ?: initial
    }

    fun openExternally() {
        val target = source ?: url
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target))) }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = Color(0xFF080B14),
            contentColor = Color(0xFFF3E1BD),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 16.dp),
        ) {
            Column(
                modifier = Modifier.padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "${card.provider.emoji} ${card.title}",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = onDismiss) {
                        Text(text = if (isVi) "Đóng" else "Close", fontSize = 12.sp)
                    }
                }

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (vertical) Modifier.height(520.dp) else Modifier.aspectRatio(16f / 9f))
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.Black),
                ) {
                    key(reloadKey, url) {
                        AndroidView(
                            modifier = Modifier.fillMaxSize(),
                            factory = { viewContext ->
                                WebView(viewContext).apply {
                                    configureForVideo(initialUrl = url)
                                    webViewClient = object : WebViewClient() {
                                        override fun onPageStarted(
                                            view: WebView?,
                                            pageUrl: String?,
                                            favicon: Bitmap?,
                                        ) {
                                            loading = true
                                        }

                                        override fun onPageFinished(view: WebView?, pageUrl: String?) {
                                            loading = false
                                        }

                                        override fun onReceivedError(
                                            view: WebView?,
                                            request: WebResourceRequest?,
                                            error: WebResourceError?,
                                        ) {
                                            if (request?.isForMainFrame != true) return
                                            loading = false
                                            errorText = if (isVi) {
                                                "Không tải được trang phát (lỗi ${error?.errorCode ?: 0}). Thử lại hoặc mở bằng app gốc."
                                            } else {
                                                "Could not load the player (error ${error?.errorCode ?: 0}). Retry or open in the original app."
                                            }
                                        }

                                        override fun shouldOverrideUrlLoading(
                                            view: WebView?,
                                            request: WebResourceRequest?,
                                        ): Boolean {
                                            val next = request?.url?.toString() ?: return false
                                            // tiktok://, instagram://, intent://, market:// …
                                            // must leave the WebView, otherwise the tap does nothing.
                                            if (!next.startsWith("http", ignoreCase = true)) {
                                                runCatching {
                                                    viewContext.startActivity(
                                                        Intent(Intent.ACTION_VIEW, Uri.parse(next)),
                                                    )
                                                }
                                                return true
                                            }
                                            return false
                                        }
                                    }
                                    webChromeClient = WebChromeClient()
                                    setOnLongClickListener { true }
                                }
                            },
                            onRelease = { view ->
                                runCatching {
                                    view.stopLoading()
                                    view.loadUrl("about:blank")
                                    view.destroy()
                                }
                            },
                        )
                    }

                    if (loading) {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(26.dp))
                        }
                    }
                }

                if (webViewMissing) {
                    Text(
                        text = if (isVi) {
                            "Máy chưa có Android System WebView — vào CH Play cài/cập nhật \"Android System WebView\" rồi mở lại."
                        } else {
                            "Android System WebView is missing — install/update it from the Play Store and try again."
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFFFB7185),
                        lineHeight = 14.sp,
                    )
                }

                errorText?.let { text ->
                    Text(
                        text = text,
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFFFB7185),
                        lineHeight = 14.sp,
                    )
                }

                Text(
                    text = when {
                        embed != null && !useSourcePage -> if (isVi) {
                            "Phát ngay trong app. Video riêng tư hoặc bị chặn vùng thì dùng \"Trang gốc\" / \"Mở bằng app\"."
                        } else {
                            "Plays inside the app. Private or region-locked videos need \"Source page\" / \"Open in app\"."
                        }
                        isVi -> "Đang mở trang gốc trong app."
                        else -> "Showing the original page inside the app."
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = Color(0xFFB9A88A),
                    lineHeight = 14.sp,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    TextButton(onClick = { reloadKey += 1 }) {
                        Text(text = if (isVi) "Thử lại" else "Retry", fontSize = 11.sp)
                    }
                    if (embed != null && source != null && targetUrl == null) {
                        TextButton(
                            onClick = {
                                useSourcePage = !useSourcePage
                                errorText = null
                            },
                        ) {
                            Text(
                                text = if (useSourcePage) {
                                    if (isVi) "Dùng trình phát" else "Use player"
                                } else {
                                    if (isVi) "Trang gốc" else "Source page"
                                },
                                fontSize = 11.sp,
                            )
                        }
                    }
                    TextButton(onClick = { openExternally() }, enabled = source != null || url.isNotBlank()) {
                        Text(
                            text = if (isVi) {
                                "Mở bằng app ${MotivationStationEngine.providerLabel(card.provider, true)}"
                            } else {
                                "Open in the ${MotivationStationEngine.providerLabel(card.provider, false)} app"
                            },
                            fontSize = 11.sp,
                        )
                    }
                }

                card.note?.let { note ->
                    Text(
                        text = note,
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFFB9A88A),
                        maxLines = 2,
                    )
                }
            }
        }
    }
}

/**
 * WebView settings that make embedded video actually play on Android.
 *
 * - JS + DOM storage: every provider player is a JS app.
 * - `mediaPlaybackRequiresUserGesture = false`: the tap that opened the dialog is
 *   the gesture; without this the player stays paused on many devices.
 * - Chrome UA (no `wv`): TikTok/Meta reject the default `; wv)` agent.
 * - `Referer`/`Origin`: YouTube refuses to start without them (error 153).
 */
@SuppressLint("SetJavaScriptEnabled")
private fun WebView.configureForVideo(initialUrl: String) {
    setBackgroundColor(android.graphics.Color.BLACK)
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.databaseEnabled = true
    settings.mediaPlaybackRequiresUserGesture = false
    settings.loadsImagesAutomatically = true
    settings.useWideViewPort = true
    settings.loadWithOverviewMode = true
    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    settings.userAgentString = CHROME_MOBILE_UA
    loadUrl(
        initialUrl,
        mutableMapOf(
            "Referer" to REFERER,
            "Origin" to REFERER.trimEnd('/'),
        ),
    )
}

private const val REFERER = "https://focusgate.app/"

/**
 * Chrome-on-Android UA without the `; wv` marker, so the provider players treat
 * the WebView as a normal browser (the default agent is refused by TikTok/Meta).
 */
private const val CHROME_MOBILE_UA =
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) " +
        "Chrome/124.0.0.0 Mobile Safari/537.36"
