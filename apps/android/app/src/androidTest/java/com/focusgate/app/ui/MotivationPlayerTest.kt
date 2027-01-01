package com.focusgate.app.ui

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.SystemClock
import android.util.Base64
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.viewinterop.AndroidView
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.util.MotivationCard
import com.focusgate.app.util.MotivationKind
import com.focusgate.app.util.MotivationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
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
        assertEquals("playing", runPlayer("""
            emit('onCurrentTime', {currentTime:0.1});
            emit('onCurrentTime', {currentTime:0.5});
        """))
    }

    @Test fun frozenFirstFrameDoesNotConfirmPlayback() {
        assertEquals("timeout", runPlayer("""
            emit('onCurrentTime', {currentTime:0.01});
            emit('onCurrentTime', {currentTime:0.01});
        """))
    }

    @Test fun playerFailureSkipsToFallback() {
        assertEquals("3001", runPlayer("emit('onPlayerError', {errorCode:3001})"))
    }

    @OptIn(ExperimentalMaterial3Api::class)
    private fun openFromSheet(url: String, localPage: String? = null) {
        val card = MotivationCard(
            "smoke", "TikTok", url, null, MotivationKind.VIDEO,
            MotivationProvider.TIKTOK, null, emptyList(), false, 0, null, 0L,
        )
        val open = mutableStateOf(false)
        compose.setContent {
            FocusGateTheme {
                ModalBottomSheet(
                    onDismissRequest = {},
                    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                ) {
                    Button(onClick = { open.value = true }) { Text("Phát") }
                    if (open.value) MotivationPlayerDialog(
                        card, isVi = true, onDismiss = { open.value = false }, targetUrl = localPage,
                    )
                }
            }
        }
        compose.onNodeWithText("Phát").performClick()
    }

    @Test fun localVideoRendersInDialog() {
        // A changing canvas stream exercises the real video surface without network or codecs.
        val html = """
            <meta name="viewport" content="width=device-width">
            <body style="margin:0">
            <video autoplay playsinline muted style="width:100%;height:100vh;object-fit:cover"></video>
            <script>
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            let light = true;
            setInterval(() => {
                ctx.fillStyle = (light = !light) ? '#fff' : '#555';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }, 500);
            document.querySelector('video').srcObject = canvas.captureStream(6);
            </script>
        """.trimIndent()
        val page = "data:text/html;base64," + Base64.encodeToString(html.toByteArray(), Base64.NO_WRAP)
        openFromSheet("https://www.tiktok.com/@test/video/123456789", page)
        compose.onNodeWithText("Đóng").assertExists()
        assertVideoMoves()
    }

    // Optional live smoke check. No third-party requests in the regular test suite.
    @Test fun liveTikTokVideo() {
        val args = InstrumentationRegistry.getArguments()
        val id = args.getString("tiktokId").orEmpty()
        val author = args.getString("tiktokAuthor", "test")
        assumeTrue(id.matches(Regex("[0-9]{6,25}")))
        openFromSheet("https://www.tiktok.com/@$author/video/$id?lang=vi-VN")
        compose.waitUntil(75_000) {
            runCatching {
                compose.onNodeWithText("Chạm vào video để điều khiển phát và âm thanh.").fetchSemanticsNode()
            }.isSuccess
        }
        assertVideoMoves()
    }

    private fun assertVideoMoves() {
        // Player events alone do not prove the Android surface is actually rendering.
        // Only sample the centre of the test device, away from controls and loading indicators.
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        fun pixels(): List<Int> {
            val frame = checkNotNull(automation.takeScreenshot())
            return try {
                List(400) { i ->
                    val c = frame.getPixel(frame.width * (30 + 2 * (i % 20)) / 100,
                        frame.height * (40 + i / 20) / 100)
                    (Color.red(c) + Color.green(c) + Color.blue(c)) / 3
                }
            } finally {
                frame.recycle()
            }
        }
        var previous = pixels()
        repeat(20) {
            SystemClock.sleep(370)
            val next = pixels()
            val changed = previous.indices.count { kotlin.math.abs(previous[it] - next[it]) > 15 }
            if (changed > 10 && previous.count { it > 16 } > 40 && next.count { it > 16 } > 40) return
            previous = next
        }
        fail("No moving picture visible in the player")
    }
}
