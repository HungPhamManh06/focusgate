package com.focusgate.app.util

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.focusgate.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

data class AppUpdateInfo(
    val versionCode: Int,
    val versionName: String,
    val downloadUrl: String,
    val releaseNotes: String,
)

object AppUpdater {
    private const val RELEASES_LIST_URL =
        "https://api.github.com/repos/HungPhamManh06/focusgate/releases?per_page=30"

    /** Pure helper for unit testing tag parsing (`android-v0.1.64` -> 64). */
    fun parseVersionCodeFromTag(tag: String): Int? {
        val trimmed = tag.trim()
        val match = Regex("""(\d+)$""").find(trimmed) ?: return null
        return match.groupValues[1].toIntOrNull()
    }

    suspend fun checkForUpdate(): AppUpdateInfo? = withContext(Dispatchers.IO) {
        // The side-by-side review package cannot be updated with a production APK.
        if (BuildConfig.APPLICATION_ID.endsWith(".preview")) return@withContext null
        val conn = (URL(RELEASES_LIST_URL).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8_000
            readTimeout = 8_000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "FocusGate-Android/${BuildConfig.VERSION_NAME}")
        }
        try {
            if (conn.responseCode !in 200..299) return@withContext null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val releases = JSONArray(body)
            var best: AppUpdateInfo? = null

            for (r in 0 until releases.length()) {
                val json: JSONObject = releases.optJSONObject(r) ?: continue
                if (json.optBoolean("draft", false)) continue
                val tag = json.optString("tag_name", "")
                if (tag.startsWith("windows-", ignoreCase = true)) continue
                val remoteCode = parseVersionCodeFromTag(tag) ?: continue
                if (remoteCode <= BuildConfig.VERSION_CODE) continue

                val assets = json.optJSONArray("assets") ?: continue
                var apkUrl: String? = null
                for (i in 0 until assets.length()) {
                    val asset = assets.optJSONObject(i) ?: continue
                    val name = asset.optString("name", "")
                    if (name.endsWith(".apk", ignoreCase = true)) {
                        apkUrl = asset.optString("browser_download_url", "").takeIf { it.isNotBlank() }
                        break
                    }
                }
                if (apkUrl == null) continue

                val candidate = AppUpdateInfo(
                    versionCode = remoteCode,
                    versionName = tag.removePrefix("android-"),
                    downloadUrl = apkUrl,
                    releaseNotes = json.optString("body", ""),
                )
                if (best == null || candidate.versionCode > best.versionCode) {
                    best = candidate
                }
            }
            best
        } catch (_: Throwable) {
            null
        } finally {
            conn.disconnect()
        }
    }

    suspend fun downloadAndInstall(
        context: Context,
        update: AppUpdateInfo,
        onProgress: ((percent: Int, downloadedMb: Float, totalMb: Float, speedMbps: Float) -> Unit)? = null,
    ): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(updatesDir, "focusgate-${update.versionCode}.apk")

                val conn = (URL(update.downloadUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 15_000
                    readTimeout = 60_000
                    setRequestProperty("User-Agent", "FocusGate-Android/${BuildConfig.VERSION_NAME}")
                }
                try {
                    if (conn.responseCode !in 200..299) {
                        error("HTTP ${conn.responseCode} downloading update")
                    }
                    val totalBytes = conn.contentLengthLong.coerceAtLeast(-1L)
                    val startedMs = System.currentTimeMillis()
                    var downloaded = 0L
                    var lastReportMs = 0L
                    conn.inputStream.use { input ->
                        FileOutputStream(apkFile).use { output ->
                            val buf = ByteArray(65536)
                            while (true) {
                                val read = input.read(buf)
                                if (read <= 0) break
                                output.write(buf, 0, read)
                                downloaded += read
                                val now = System.currentTimeMillis()
                                if (onProgress != null && (now - lastReportMs >= 250L || (totalBytes > 0L && downloaded >= totalBytes))) {
                                    lastReportMs = now
                                    val elapsedSec = ((now - startedMs).coerceAtLeast(1L)) / 1000f
                                    val dlMb = downloaded / (1024f * 1024f)
                                    val totMb = if (totalBytes > 0L) totalBytes / (1024f * 1024f) else 0f
                                    val pct = if (totalBytes > 0L) ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100) else 0
                                    val speed = dlMb / elapsedSec
                                    onProgress(pct, dlMb, totMb, speed)
                                }
                            }
                        }
                    }
                } finally {
                    conn.disconnect()
                }

                val uri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    apkFile,
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(installIntent)
            }
        }
}
