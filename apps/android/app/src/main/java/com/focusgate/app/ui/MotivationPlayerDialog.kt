package com.focusgate.app.ui

import android.annotation.SuppressLint
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.platform.LocalConfiguration
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.delay
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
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
 * In-app player for a motivation card: YouTube / TikTok / Facebook / Instagram
 * play inside the app instead of leaving for the provider app.
 *
 * Why TikTok needed its own path (all of this is Android-WebView specific):
 * 1. **Third-party cookies** are off by default in WebView. TikTok's video CDN
 *    answers `403`, the player SDK reports `3001 PLAYBACK_ERROR` / `1004` and the
 *    frame stays black — that is the "TikTok lỗi" users see. Cookies are enabled
 *    in [prepareForVideo] and on every player WebView.
 * 2. **No referer** breaks the player too: the request is sent with the provider's
 *    own origin (see [MotivationStationEngine.playerReferer]).
 * 3. **Autoplay / control messaging** only works from a host page, so TikTok is
 *    loaded inside [tiktokHostHtml] which talks to the official Embed Player over
 *    `postMessage` (`onPlayerReady` → `play`, `onPlayerError` → fallback).
 * 4. **Nothing is silent**: `player/v1` → `embed/v2` → source page, with a spinner,
 *    a readable error and always an "Mở bằng app …" escape hatch.
 *
 * Vertical players (TikTok, Instagram reels) get a 9:16 box; everything else 16:9.
 */
@SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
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
    val tiktokId = MotivationStationEngine.tiktokVideoId(card.url)
    val tiktokAlt = MotivationStationEngine.tiktokEmbedFallback(card)
    val vertical = MotivationStationEngine.embedIsVertical(card.provider, card.url)
    val referer = MotivationStationEngine.playerReferer(card.provider)

    val sources = remember(card.id, targetUrl, embed, source, tiktokId, tiktokAlt) {
        buildPlayerSources(
            targetUrl = targetUrl,
            embed = embed,
            source = source,
            tiktokId = tiktokId,
            tiktokAlt = tiktokAlt,
            vertical = vertical,
            referer = referer,
        )
    }
    if (sources.isEmpty()) return

    var stage by remember(card.id) { mutableStateOf(0) }
    var reloadKey by remember(card.id) { mutableStateOf(0) }
    var loading by remember(card.id) { mutableStateOf(true) }
    var errorText by remember(card.id) { mutableStateOf<String?>(null) }
    // Without the system WebView package nothing can play; say so instead of a black box.
    val webViewMissing by remember {
        mutableStateOf(runCatching { WebView.getCurrentWebViewPackage() == null }.getOrDefault(false))
    }

    var resumed by remember { mutableStateOf(false) }
    LifecycleResumeEffect(Unit) {
        resumed = true
        onPauseOrDispose { resumed = false }
    }
    val playerHeight = (LocalConfiguration.current.screenHeightDp * 0.54f).coerceIn(170f, 520f).dp
    val index = stage.coerceIn(0, sources.lastIndex)
    val current = sources[index]
    val hasFallback = sources.size > 1
    val alive = remember(card.id, index, reloadKey, resumed) { java.util.concurrent.atomic.AtomicBoolean(true) }

    // Player failed → try the next strategy; on the last one, explain instead of a black box.
    val advance: (String) -> Unit = advance@{ code ->
        if (!alive.compareAndSet(true, false)) return@advance
        if (index < sources.lastIndex) {
            stage = index + 1
            loading = true
            errorText = null
        } else {
            loading = false
            errorText = if (code.isNotEmpty()) {
                if (isVi) {
                    "Không phát được trong app (mã $code). Thử lại hoặc mở bằng app gốc."
                } else {
                    "Cannot play in the app (code $code). Retry or open the original app."
                }
            } else if (isVi) {
                "Nguồn này chặn phát trong app. Thử \"Trang gốc\" hoặc mở bằng app gốc."
            } else {
                "This source blocks in-app playback. Try the source page or the original app."
            }
        }
    }

    LaunchedEffect(alive, loading, resumed) {
        if (resumed && loading && !webViewMissing) {
            delay(20_000)
            advance("")
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            contentColor = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 16.dp),
        ) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()).padding(12.dp),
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
                        .then(
                            if (webViewMissing || errorText != null) Modifier.height(0.dp)
                            else if (current.vertical) Modifier.height(playerHeight)
                            else Modifier.aspectRatio(16f / 9f),
                        )
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.Black),
                ) {
                    if (resumed && !webViewMissing && errorText == null) key(index, reloadKey) {
                        AndroidView(
                            modifier = Modifier.fillMaxSize(),
                            factory = { viewContext ->
                                alive.set(true)
                                WebView(viewContext).apply {
                                    prepareForVideo()
                                    webChromeClient = WebChromeClient()
                                    setOnLongClickListener { true }
                                    if (current.hostHtml != null) {
                                        addJavascriptInterface(
                                            MotivJsBridge(
                                                onReady = {
                                                    if (alive.get()) loading = false
                                                },
                                                onError = { code -> advance(code) },
                                                onTimeout = { advance("") },
                                            ),
                                            JS_BRIDGE_NAME,
                                        )
                                    }
                                    webViewClient = object : WebViewClient() {
                                        override fun onPageStarted(
                                            view: WebView?,
                                            pageUrl: String?,
                                            favicon: Bitmap?,
                                        ) {
                                            if (alive.get()) loading = true
                                        }

                                        override fun onPageFinished(view: WebView?, pageUrl: String?) {
                                            if (!alive.get()) return
                                            loading = false
                                            val web = view ?: return
                                            // Hosted TikTok reports through the JS bridge; images and
                                            // the last resort have nothing to fall back to.
                                            if (current.hostHtml != null) return
                                            if (index >= sources.lastIndex) return
                                            probePlayback(
                                                web = web,
                                                attempt = 0,
                                                isAlive = { alive.get() },
                                                onFailed = { advance("") },
                                            )
                                        }

                                        override fun onReceivedError(
                                            view: WebView?,
                                            request: WebResourceRequest?,
                                            error: WebResourceError?,
                                        ) {
                                            if (request?.isForMainFrame != true) return
                                            advance(error?.errorCode?.toString().orEmpty())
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
                                    if (current.hostHtml != null) {
                                        loadDataWithBaseURL(
                                            current.baseUrl,
                                            current.hostHtml,
                                            "text/html",
                                            "utf-8",
                                            null,
                                        )
                                    } else {
                                        current.url?.let { target ->
                                            loadUrl(
                                                target,
                                                mutableMapOf(
                                                    "Referer" to current.referer,
                                                    "Origin" to current.referer.trimEnd('/'),
                                                ),
                                            )
                                        }
                                    }
                                }
                            },
                            onRelease = { view ->
                                alive.set(false)
                                runCatching {
                                    view.stopLoading()
                                    view.removeJavascriptInterface(JS_BRIDGE_NAME)
                                    view.onPause()
                                    view.destroy()
                                }
                            },
                        )
                    }

                    if (loading && !webViewMissing && resumed) {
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
                        color = MaterialTheme.colorScheme.error,
                        lineHeight = 14.sp,
                    )
                }

                errorText?.let { text ->
                    Text(
                        text = text,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error,
                        lineHeight = 14.sp,
                    )
                }

                Text(
                    text = when {
                        targetUrl != null -> if (isVi) {
                            "Ảnh đang mở trong app."
                        } else {
                            "Image opened inside the app."
                        }
                        index > 0 -> if (isVi) {
                            "Trình phát gốc lỗi nên đang thử cách khác để phát ngay trong app."
                        } else {
                            "The original player failed, trying another way to play inside the app."
                        }
                        hasFallback -> if (isVi) {
                            "Phát ngay trong app. Video riêng tư hoặc chặn vùng thì dùng \"Trang gốc\" / \"Mở bằng app\"."
                        } else {
                            "Plays inside the app. Private or region-locked videos need \"Source page\" / \"Open in app\"."
                        }
                        else -> if (isVi) {
                            "Đang mở trang gốc trong app."
                        } else {
                            "Showing the original page inside the app."
                        }
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    lineHeight = 14.sp,
                )

                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    TextButton(onClick = {
                        stage = 0
                        loading = true
                        errorText = null
                        reloadKey += 1
                    }) {
                        Text(text = if (isVi) "Thử lại" else "Retry", style = MaterialTheme.typography.labelLarge)
                    }
                    if (hasFallback && targetUrl == null) {
                        TextButton(
                            onClick = {
                                stage = if (index < sources.lastIndex) sources.lastIndex else 0
                                errorText = null
                                loading = true
                            },
                        ) {
                            Text(
                                text = if (index < sources.lastIndex) {
                                    if (isVi) "Trang gốc" else "Source page"
                                } else {
                                    if (isVi) "Dùng trình phát" else "Use player"
                                },
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                    }
                    TextButton(
                        onClick = {
                            val target = source ?: current.url
                            if (target != null) {
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target)))
                                }
                            }
                        },
                        enabled = source != null || current.url != null,
                    ) {
                        Text(
                            text = if (isVi) {
                                "Mở bằng app ${MotivationStationEngine.providerLabel(card.provider, true)}"
                            } else {
                                "Open in the ${MotivationStationEngine.providerLabel(card.provider, false)} app"
                            },
                            style = MaterialTheme.typography.labelLarge,
                        )
                    }
                }

                card.note?.let { note ->
                    Text(
                        text = note,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                    )
                }
            }
        }
    }

}

/** Where the player should load: a plain URL or a host page that wraps an iframe. */
private data class PlayerSource(
    val url: String?,
    val hostHtml: String?,
    val baseUrl: String,
    val referer: String,
    val vertical: Boolean,
)

private fun buildPlayerSources(
    targetUrl: String?,
    embed: String?,
    source: String?,
    tiktokId: String?,
    tiktokAlt: String?,
    vertical: Boolean,
    referer: String,
): List<PlayerSource> {
    if (targetUrl != null) {
        return listOf(PlayerSource(targetUrl, null, targetUrl, referer, vertical))
    }
    val list = mutableListOf<PlayerSource>()
    if (tiktokId != null) {
        // Official Embed Player inside a host page: only a host can send `play` and
        // receive `onPlayerError`, which is what drives the automatic fallback.
        list += PlayerSource(
            url = null,
            hostHtml = tiktokHostHtml(
                "https://www.tiktok.com/player/v1/$tiktokId" +
                    "?autoplay=1&loop=0&music_info=0&description=0&progress_bar=1",
            ),
            baseUrl = "https://focusgate.app/",
            referer = referer,
            vertical = true,
        )
        if (tiktokAlt != null) {
            list += PlayerSource(tiktokAlt, null, tiktokAlt, referer, true)
        }
    } else if (embed != null) {
        list += PlayerSource(embed, null, embed, referer, vertical)
    }
    if (source != null && list.none { it.url == source }) {
        list += PlayerSource(source, null, source, "https://focusgate.app/", vertical)
    }
    return list
}

/**
 * TikTok's web player refuses to autoplay when it is the top-level document and
 * reports its errors nowhere, so it is mounted inside this host page: the page
 * forwards `play` on `onPlayerReady` and reports `onPlayerError` / a 9s timeout
 * back to [MotivJsBridge].
 */
private fun tiktokHostHtml(iframeUrl: String): String = """
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
  html, body { margin: 0; padding: 0; height: 100%; background: #000; overflow: hidden; }
  iframe { width: 100%; height: 100%; border: 0; display: block; }
</style>
</head>
<body>
<iframe id="fg-player" src="$iframeUrl"
  allow="autoplay; fullscreen; encrypted-media; picture-in-picture; storage-access"
  allowfullscreen></iframe>
<script>
(function () {
  var frame = document.getElementById('fg-player');
  var playing = false;
  var reported = false;
  function fail(code) {
    if (reported) return;
    reported = true;
    try { FocusGatePlayer.error(String(code || '')); } catch (e) {}
  }
  function send(type) {
    try {
      frame.contentWindow.postMessage({ 'x-tiktok-player': true, type: type, value: null }, '*');
    } catch (e) {}
  }
  function sendValue(type, value) {
    try {
      frame.contentWindow.postMessage({ 'x-tiktok-player': true, type: type, value: value }, '*');
    } catch (e) {}
  }
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || !data['x-tiktok-player']) return;
    var value = data.value;
    if (data.type === 'onPlayerReady') {
      playing = true;
      sendValue('mute', 0);
      send('play');
      try { FocusGatePlayer.ready(); } catch (e) {}
      return;
    }
    if (data.type === 'onStateChange') {
      if (value === 1 || value === 3) playing = true;
      return;
    }
    if (data.type === 'onPlayerError') {
      var code = (value && typeof value === 'object') ? (value.errorCode || value.code || '') : value;
      fail(code);
    }
  });
  setTimeout(function () {
    if (playing) return;
    var video = document.querySelector('video');
    if (video && video.readyState >= 2) return;
    try { FocusGatePlayer.timeout(); } catch (e) {}
  }, 9000);
})();
</script>
</body>
</html>
""".trimIndent()

/** Bridge the host page uses to tell the WebView what the player is doing. */
class MotivJsBridge(
    private val onReady: () -> Unit,
    private val onError: (String) -> Unit,
    private val onTimeout: () -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun ready() {
        main.post { onReady() }
    }

    @JavascriptInterface
    fun error(code: String?) {
        val value = code ?: ""
        main.post { onError(value) }
    }

    @JavascriptInterface
    fun timeout() {
        main.post { onTimeout() }
    }
}

private const val JS_BRIDGE_NAME = "FocusGatePlayer"

/** Runs in the page: has a video started, or did the provider print an error? */
private const val PROBE_JS =
    "(function(){" +
        "var v=document.querySelector('video');" +
        "if(v&&(v.readyState>=2||!v.paused)){return 'OK';}" +
        "var t=(document.body&&document.body.innerText)||'';" +
        "if(/unable to load player|something went wrong|couldn.t find this video|video currently unavailable|this video is unavailable|isn.t available/i.test(t)){return 'ERROR';}" +
        "if(v){return 'WAIT';}" +
        "return 'NONE';})()"

/**
 * Ask the loaded page whether a video is really playing. `OK` keeps the frame,
 * `ERROR` is an explicit provider error, and after three tries anything that is
 * still not playing falls through to the next strategy ([onFailed]).
 */
private fun probePlayback(
    web: WebView,
    attempt: Int,
    isAlive: () -> Boolean,
    onFailed: () -> Unit,
) {
    web.postDelayed({
        if (!isAlive()) return@postDelayed
        web.evaluateJavascript(PROBE_JS) { raw ->
            if (!isAlive()) return@evaluateJavascript
            when (raw?.trim('"').orEmpty()) {
                "OK" -> Unit
                "ERROR" -> onFailed()
                else -> if (attempt < 2) {
                    probePlayback(web, attempt + 1, isAlive, onFailed)
                } else {
                    onFailed()
                }
            }
        }
    }, if (attempt == 0) 3000L else 4000L)
}

/**
 * Settings that make embedded video play on Android (see the class note).
 * Third-party cookies are the TikTok fix: its CDN answers 403 without them.
 */
@SuppressLint("SetJavaScriptEnabled")
private fun WebView.prepareForVideo() {
    setBackgroundColor(android.graphics.Color.BLACK)
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.databaseEnabled = true
    settings.mediaPlaybackRequiresUserGesture = false
    settings.useWideViewPort = true
    settings.loadWithOverviewMode = true
    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    settings.cacheMode = WebSettings.LOAD_DEFAULT
    settings.userAgentString = CHROME_MOBILE_UA
    val cookies = CookieManager.getInstance()
    cookies.setAcceptCookie(true)
    cookies.setAcceptThirdPartyCookies(this, true)
    cookies.flush()
}

/**
 * Chrome-on-Android UA without the `; wv` marker, so the provider players treat
 * the WebView as a normal browser (the default agent is refused by TikTok/Meta).
 */
private const val CHROME_MOBILE_UA =
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) " +
        "Chrome/124.0.0.0 Mobile Safari/537.36"
