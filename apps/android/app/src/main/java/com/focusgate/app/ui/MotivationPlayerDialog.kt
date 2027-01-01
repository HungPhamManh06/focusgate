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
import android.view.ViewGroup.LayoutParams as ViewLayoutParams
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
import com.focusgate.app.util.MotivationProvider
import com.focusgate.app.util.MotivationStationEngine

/**
 * An embed can finish loading long before playback starts. The hosted TikTok
 * player reports progress through the bridge. Direct pages use a DOM probe.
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
    val isTikTok = card.provider == MotivationProvider.TIKTOK
    val tiktokId = if (isTikTok) MotivationStationEngine.tiktokVideoId(card.url) else null
    val tiktokAlt = MotivationStationEngine.tiktokEmbedFallback(card)
    val vertical = isTikTok || MotivationStationEngine.embedIsVertical(card.provider, card.url)
    val referer = MotivationStationEngine.playerReferer(card.provider)

    val sources = remember(card.id, targetUrl, embed, source, tiktokId, tiktokAlt, isVi) {
        buildPlayerSources(
            targetUrl = targetUrl,
            embed = embed,
            source = source,
            tiktokId = tiktokId,
            tiktokAlt = tiktokAlt,
            vertical = vertical,
            referer = referer,
            isVi = isVi,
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

    var playerReady by remember(alive) { mutableStateOf(false) }

    // Player failed → try the next strategy; on the last one, explain instead of a black box.
    val advance: (String) -> Unit = advance@{ code ->
        if (!alive.compareAndSet(true, false)) return@advance
        if (com.focusgate.app.BuildConfig.DEBUG) android.util.Log.d("MotivationPlayer", "Fallback from stage $index, code=$code")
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

    LaunchedEffect(alive, loading, resumed, playerReady) {
        if (resumed && loading && !webViewMissing) {
            // A cold WebView can take longer to load the player SDK than to buffer video.
            delay(when {
                current.hostHtml != null && !playerReady -> 30_000L
                isTikTok -> 16_000L
                else -> 20_000L
            })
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
                                    // AndroidView defaults to WRAP_CONTENT. Chromium then resolves
                                    // percentage heights and vh to zero even in a measured Compose box.
                                    layoutParams = ViewLayoutParams(ViewLayoutParams.MATCH_PARENT, ViewLayoutParams.MATCH_PARENT)
                                    prepareForVideo(useSystemAgent = current.hostHtml != null)
                                    webChromeClient = WebChromeClient()
                                    setOnLongClickListener { true }
                                    if (current.hostHtml != null) {
                                        addJavascriptInterface(
                                            MotivJsBridge(
                                                onReady = {
                                                    if (alive.get()) playerReady = true
                                                },
                                                onPlaying = {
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
                                            navigation++
                                            if (alive.get()) loading = true
                                        }

                                        private var navigation = 0

                                        override fun onPageFinished(view: WebView, pageUrl: String?) {
                                            if (!alive.get() || current.hostHtml != null) return
                                            // Also check the last TikTok page, including short links.
                                            if (!isTikTok) loading = false
                                            if (!isTikTok && index == sources.lastIndex) return
                                            val page = ++navigation
                                            probePlayback(
                                                web = view,
                                                attempt = 0,
                                                isAlive = { alive.get() && page == navigation },
                                                tikTok = isTikTok,
                                                onPlayable = { loading = false },
                                                onFailed = { advance("") },
                                            )
                                        }

                                        override fun onReceivedHttpError(
                                            view: WebView,
                                            request: WebResourceRequest,
                                            response: android.webkit.WebResourceResponse,
                                        ) {
                                            if (request.isForMainFrame) advance(response.statusCode.toString())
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
                                            // Only launch another app in response to a user gesture.
                                            if (!next.startsWith("http", ignoreCase = true)) {
                                                if (!request.hasGesture() || !request.isForMainFrame) return true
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
                            contentAlignment = if (current.hostHtml != null) Alignment.TopCenter else Alignment.Center,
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

                if (!webViewMissing && errorText == null) Text(
                    text = when {
                        targetUrl != null -> if (isVi) {
                            "Ảnh đang mở trong app."
                        } else {
                            "Image opened inside the app."
                        }
                        isTikTok && loading && playerReady -> if (isVi) {
                            "Đang chờ hình ảnh đầu tiên…"
                        } else {
                            "Waiting for video to start…"
                        }
                        isTikTok && loading -> if (isVi) {
                            "Đang tải video TikTok… (${index + 1}/${sources.size})"
                        } else {
                            "Loading TikTok video… (${index + 1}/${sources.size})"
                        }
                        isTikTok && errorText == null -> if (isVi) {
                            "Chạm vào video để điều khiển phát và âm thanh."
                        } else {
                            "Tap the video for playback and sound controls."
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
    isVi: Boolean,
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
                    "?embed_from=oembed&autoplay=1&controls=1&music_info=0&description=0&volume_control=1",
                isVi,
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

/** A ready iframe or a buffering event alone does not prove a frame was played. */
internal fun tiktokHostHtml(iframeUrl: String, isVi: Boolean): String = """
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  iframe { width: 100%; height: 100%; border: 0; display: block; }
  button { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    padding: 14px 22px; border: 0; border-radius: 28px; background: white; color: black;
    font: bold 16px sans-serif; white-space: nowrap; }
</style>
</head>
<body>
<iframe id="fg-player" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>
<button hidden id="start">▶ ${if (isVi) "Chạm để phát" else "Tap to play"}</button>
<script>
(function () {
  const frame = document.getElementById('fg-player');
  const start = document.getElementById('start');
  const origin = 'https://www.tiktok.com';
  let started = false;
  let paused = false;
  let timer;
  let lastTime = null;
  function watch() {
    if (!timer) timer = setTimeout(() => FocusGatePlayer.timeout(), 10000);
  }
  function stopWatch() {
    clearTimeout(timer);
    timer = null;
  }
  function send(type) {
    frame.contentWindow.postMessage({ 'x-tiktok-player': true, type }, origin);
  }
  start.onclick = () => {
    start.hidden = true;
    paused = false;
    stopWatch();
    watch();
    send('play');
    send('unMute');
  };
  window.addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    const data = event.data;
    if (!data || !data['x-tiktok-player']) return;
    const value = data.value;
    switch (data.type) {
      case 'onPlayerReady':
        if (!started) {
          watch();
          FocusGatePlayer.ready();
          send('play');
          send('unMute');
          // Some WebViews decline autoplay without emitting error 3002.
          setTimeout(() => { if (!started) start.hidden = false; }, 2500);
        }
        break;
      case 'onCurrentTime': {
        const time = Number(value && value.currentTime);
        if (!Number.isFinite(time) || time < 0) break;
        if (!paused && lastTime !== null && time > lastTime) {
          stopWatch();
          watch();
          start.hidden = true;
          if (!started) FocusGatePlayer.playing();
          started = true;
        }
        lastTime = time;
        break;
      }
      case 'onStateChange':
        if (value === 1 || value === 3) {
          paused = false;
          watch();
        } else if (value === 2 || value === 0) {
          if (started) {
            paused = true;
            stopWatch();
          } else if (value === 2) {
            start.hidden = false;
          }
        }
        break;
      case 'onPlayerError':
      case 'onError':
        const code = Number(value && (value.errorCode || value.code || value));
        if (code === 3002) {
          start.hidden = false;
        } else {
          stopWatch();
          FocusGatePlayer.error(String(code || ''));
        }
        break;
    }
  });
  // Install the listener before the first navigation, even for a cached iframe.
  frame.src = '$iframeUrl';
})();
</script>
</body>
</html>
""".trimIndent()

/** Bridge the host page uses to tell the WebView what the player is doing. */
class MotivJsBridge(
    private val onPlaying: () -> Unit,
    private val onError: (String) -> Unit,
    private val onTimeout: () -> Unit,
    private val onReady: () -> Unit = {},
) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun ready() {
        main.post { onReady() }
    }

    @JavascriptInterface
    fun playing() {
        main.post { onPlaying() }
    }

    @JavascriptInterface
    fun error(code: String?) {
        val value = code?.toIntOrNull()?.toString().orEmpty()
        main.post { onError(value) }
    }

    @JavascriptInterface
    fun timeout() {
        main.post { onTimeout() }
    }
}

private const val JS_BRIDGE_NAME = "FocusGatePlayer"

// The direct TikTok pages can show a poster with readyState=2 indefinitely.
// Request playback once, then verify the clock advanced between samples.
internal const val TIKTOK_PROBE_JS = """
    (() => {
      const v = document.querySelector('video');
      if (!v) return 'WAIT';
      if (v.error) return 'ERROR';
      const previous = v.__fgTime;
      v.__fgTime = v.currentTime;
      if (previous === undefined && v.paused && !v.ended) {
        v.playsInline = true;
        v.controls = true;
        v.play().catch(() => {});
      }
      return !v.paused && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > previous
        ? 'OK' : 'WAIT';
    })()
"""

/** Probe for other providers, whose controls may require a tap. */
private const val PROBE_JS =
    "(function(){" +
        "var v=document.querySelector('video');" +
        "if(v&&v.error)return 'ERROR';" +
        "if(v&&v.readyState>=2&&v.videoWidth>0)return 'OK';" +
        "var t=(document.body&&document.body.innerText)||'';" +
        "if(/unable to load player|something went wrong|couldn.t find this video|video currently unavailable|this video is unavailable|isn.t available/i.test(t)){return 'ERROR';}" +
        "if(v){return 'WAIT';}" +
        "return 'NONE';})()"

/**
 * Poll TikTok more frequently to start a paused video and observe time advancing.
 * Ignore callbacks that arrive after navigation, retry or dismissal.
 */
private fun probePlayback(
    web: WebView,
    attempt: Int,
    isAlive: () -> Boolean,
    tikTok: Boolean,
    onPlayable: () -> Unit,
    onFailed: () -> Unit,
) {
    web.postDelayed({
        if (!isAlive()) return@postDelayed
        web.evaluateJavascript(if (tikTok) TIKTOK_PROBE_JS else PROBE_JS) { raw ->
            if (!isAlive()) return@evaluateJavascript
            when (raw?.trim('"').orEmpty()) {
                "OK" -> onPlayable()
                "ERROR" -> onFailed()
                else -> if (attempt < (if (tikTok) 10 else 2)) {
                    probePlayback(web, attempt + 1, isAlive, tikTok, onPlayable, onFailed)
                } else {
                    onFailed()
                }
            }
        }
    }, if (tikTok) 1000L else if (attempt == 0) 3000L else 4000L)
}

/** Keep the real WebView version for the official iframe so it can negotiate media support. */
@SuppressLint("SetJavaScriptEnabled")
private fun WebView.prepareForVideo(useSystemAgent: Boolean) {
    setBackgroundColor(android.graphics.Color.BLACK)
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.databaseEnabled = true
    settings.mediaPlaybackRequiresUserGesture = false
    settings.useWideViewPort = true
    settings.loadWithOverviewMode = true
    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    settings.cacheMode = WebSettings.LOAD_DEFAULT
    if (!useSystemAgent) settings.userAgentString = CHROME_MOBILE_UA
    val cookies = CookieManager.getInstance()
    cookies.setAcceptCookie(true)
    cookies.setAcceptThirdPartyCookies(this, true)
    cookies.flush()
}

/** Existing compatibility setting for direct provider pages. */
private const val CHROME_MOBILE_UA =
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) " +
        "Chrome/124.0.0.0 Mobile Safari/537.36"
