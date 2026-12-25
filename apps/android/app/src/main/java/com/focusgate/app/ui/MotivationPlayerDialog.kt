package com.focusgate.app.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.webkit.WebChromeClient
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
 * In-app player for a motivation card.
 *
 * Loads the official embed for YouTube / TikTok / Facebook / Instagram in a
 * `WebView`, so the video plays inside the app instead of kicking the user out to
 * TikTok or the browser (which is what "Mở" used to do). Cards we cannot embed —
 * shortlinks, plain links, uploaded images without a URL — fall back to the
 * source URL, and a "Mở bằng app khác" button is always available because some
 * sources refuse to play in an embedded frame.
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
    val target = targetUrl ?: MotivationStationEngine.playerUrl(card)
    if (target == null) return

    val vertical = MotivationStationEngine.embedIsVertical(card.provider, card.url)
    val isEmbed = MotivationStationEngine.embedUrl(card) != null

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
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { viewContext ->
                            WebView(viewContext).apply {
                                settings.javaScriptEnabled = true
                                settings.domStorageEnabled = true
                                settings.mediaPlaybackRequiresUserGesture = false
                                settings.loadsImagesAutomatically = true
                                settings.builtInZoomControls = true
                                settings.displayZoomControls = false
                                webViewClient = WebViewClient()
                                webChromeClient = WebChromeClient()
                                setBackgroundColor(android.graphics.Color.BLACK)
                                loadUrl(target)
                            }
                        },
                        onRelease = { view ->
                            view.stopLoading()
                            view.loadUrl("about:blank")
                            view.destroy()
                        },
                    )
                }

                Text(
                    text = if (isEmbed) {
                        if (isVi) {
                            "Phát ngay trong app. Không phát được (video riêng tư, chặn vùng, chặn cookie)? Mở bằng app gốc."
                        } else {
                            "Plays inside the app. Nothing to watch (private video, region lock, cookie blocking)? Open in the original app."
                        }
                    } else if (isVi) {
                        "Nguồn này không nhúng được — đang mở trang gốc trong app."
                    } else {
                        "This source cannot be embedded — showing the original page inside the app."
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
                    if (card.provider != MotivationProvider.YOUTUBE || !isEmbed) {
                        TextButton(
                            onClick = {
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(card.url ?: target)))
                                }
                            },
                            enabled = card.url != null,
                        ) {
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
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}
