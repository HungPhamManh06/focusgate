package com.focusgate.app.ui

import android.annotation.SuppressLint
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.viewinterop.AndroidView
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.util.MotivationCard
import com.focusgate.app.util.MotivationKind
import com.focusgate.app.util.MotivationProvider
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

class MotivationPlayerTest {
    @get:Rule val compose = createComposeRule()

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun runPlayer(frameScript: String): String? {
        val events = LinkedBlockingQueue<String>()
        val url = "https://www.tiktok.com/player/v1/123456789"
        val page = """
            <script>
            function emit(type, value) {
                parent.postMessage({'x-tiktok-player':true,type,value},'https://focusgate.app');
            }
            emit('onPlayerReady');
            emit('onStateChange', 3);
            $frameScript
            </script>
        """.trimIndent()
        compose.setContent {
            AndroidView(factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true
                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                            WebResourceResponse("text/html", "UTF-8", page.byteInputStream())
                    }
                    addJavascriptInterface(
                        MotivJsBridge({ events.add("playing") }, { events.add(it) }, { events.add("timeout") }),
                        "FocusGatePlayer",
                    )
                    loadDataWithBaseURL("https://focusgate.app/", tiktokHostHtml(url, true), "text/html", "utf-8", null)
                }
            }, onRelease = { it.destroy() })
        }
        return events.poll(25, TimeUnit.SECONDS)
    }

    @Test fun readyAndBufferingNeverCountAsPlayback() {
        assertEquals("timeout", runPlayer("emit('onCurrentTime', {currentTime:0})"))
    }

    @Test fun playbackProgressConfirmsStart() {
        assertEquals("playing", runPlayer("emit('onCurrentTime', {currentTime:0.5})"))
    }

    @Test fun playerFailureSkipsToFallback() {
        assertEquals("3001", runPlayer("emit('onPlayerError', {errorCode:3001})"))
    }

    // Optional live smoke check. No third-party requests in the regular test suite.
    @Test fun liveTikTokVideo() {
        val args = InstrumentationRegistry.getArguments()
        val id = args.getString("tiktokId").orEmpty()
        val author = args.getString("tiktokAuthor", "test")
        assumeTrue(id.matches(Regex("[0-9]{6,25}")))
        val card = MotivationCard(
            "smoke", "TikTok", "https://www.tiktok.com/@$author/video/$id?lang=vi-VN", null, MotivationKind.VIDEO,
            MotivationProvider.TIKTOK, null, emptyList(), false, 0, null, 0L,
        )
        compose.setContent {
            FocusGateTheme { MotivationPlayerDialog(card, isVi = true, onDismiss = {}) }
        }
        compose.waitUntil(75_000) {
            runCatching {
                compose.onNodeWithText("Chạm vào video để điều khiển phát và âm thanh.").fetchSemanticsNode()
            }.isSuccess
        }
    }
}
