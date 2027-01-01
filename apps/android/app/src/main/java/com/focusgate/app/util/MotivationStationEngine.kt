package com.focusgate.app.util

/**
 * Inspiration Station (Trạm động lực) rules, pure Kotlin.
 *
 * Same contract as the web engine (`apps/web/lib/domain/motivation-station.ts`) so
 * a link rejected on the phone is rejected in the browser too: only `https://`,
 * tracking parameters stripped, only YouTube is embeddable, everything else opens
 * in its own app. The server (migration 0052) still validates everything again.
 */
enum class MotivationKind(val apiValue: String) {
    VIDEO("video"),
    IMAGE("image"),
    LINK("link");

    companion object {
        fun fromApi(value: String?): MotivationKind =
            entries.firstOrNull { it.apiValue == value } ?: LINK
    }
}

enum class MotivationProvider(val apiValue: String, val emoji: String) {
    YOUTUBE("youtube", "▶️"),
    TIKTOK("tiktok", "🎵"),
    FACEBOOK("facebook", "📘"),
    INSTAGRAM("instagram", "📸"),
    UPLOAD("upload", "📷"),
    OTHER("other", "🔗");

    companion object {
        fun fromApi(value: String?): MotivationProvider =
            entries.firstOrNull { it.apiValue == value } ?: OTHER
    }
}

data class MotivationCard(
    val id: String,
    val title: String,
    val url: String?,
    val storagePath: String?,
    val kind: MotivationKind,
    val provider: MotivationProvider,
    val note: String?,
    val tags: List<String>,
    val pinned: Boolean,
    val viewCount: Int,
    val lastViewedAtMs: Long?,
    val createdAtMs: Long,
)

data class MotivationStats(
    val total: Int = 0,
    val videos: Int = 0,
    val images: Int = 0,
    val links: Int = 0,
    val pinned: Int = 0,
    val views: Int = 0,
    val lastViewedAtMs: Long? = null,
    val tags: List<String> = emptyList(),
)

data class MotivationSnapshot(
    val cards: List<MotivationCard>,
    val stats: MotivationStats,
)

data class MotivationNudge(
    val card: MotivationCard?,
    val shownToday: Boolean,
    val nudgeEnabled: Boolean,
)

/** Normalised link, ready to be saved as a card. */
data class ParsedMotivationLink(
    val url: String,
    val provider: MotivationProvider,
    val kind: MotivationKind,
    val videoId: String?,
)

/** Parse outcome: exactly one of [link] / [error] is set. */
data class MotivationLinkResult(
    val link: ParsedMotivationLink?,
    val error: String?,
) {
    val ok: Boolean get() = link != null
}

object MotivationStationEngine {
    private val marks = Regex("\\p{M}+")
    private fun searchKey(value: String) =
        java.text.Normalizer.normalize(value.lowercase(), java.text.Normalizer.Form.NFD)
            .replace(marks, "").replace('đ', 'd')

    fun filterCards(
        cards: List<MotivationCard>,
        kind: MotivationKind?,
        pinnedOnly: Boolean,
        query: String,
    ): List<MotivationCard> {
        val key = searchKey(query.trim().removePrefix("#"))
        return cards.filter { card ->
            (kind == null || card.kind == kind) && (!pinnedOnly || card.pinned) &&
                (key.isBlank() || key in searchKey(card.title) || key in searchKey(card.note.orEmpty()) ||
                    card.tags.any { key in searchKey(it) })
        }
    }

    fun drawCard(cards: List<MotivationCard>, previousId: String?): MotivationCard? =
        cards.filterNot { it.id == previousId }.randomOrNull() ?: cards.firstOrNull()

    const val TITLE_MAX = 120
    const val NOTE_MAX = 500
    const val URL_MAX = 2048
    const val MAX_TAGS = 8
    const val TAG_MAX = 20
    const val MAX_CARDS = 500

    /** Share trackers that only add noise — stripped before saving. */
    private val TRACKING_PARAMS = setOf(
        "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
        "si", "igshid", "igsh", "fbclid", "gclid", "feature", "ref", "ref_src",
        "share_app_id", "is_from_webapp", "sender_device", "web_id",
    )

    private val IMAGE_EXTENSIONS = listOf(".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")

    private val IMAGE_HOSTS = setOf(
        "i.imgur.com", "i.ytimg.com", "img.youtube.com", "pbs.twimg.com", "i.redd.it",
        "preview.redd.it", "images.unsplash.com", "lh3.googleusercontent.com", "ggpht.com",
        "i.ibb.co", "cdn.discordapp.com", "media.giphy.com", "i.giphy.com",
    )

    private val DANGEROUS_SCHEMES = listOf("javascript:", "data:", "vbscript:", "file:", "blob:", "about:")

    /** Parses one pasted link into a storable card, or explains why not. */
    fun parseLink(raw: String?): MotivationLinkResult {
        val trimmed = (raw ?: "").trim()
        if (trimmed.isEmpty()) return MotivationLinkResult(null, "invalid_url")
        for (scheme in DANGEROUS_SCHEMES) {
            if (trimmed.startsWith(scheme, ignoreCase = true)) {
                return MotivationLinkResult(null, "invalid_url")
            }
        }
        if (trimmed.startsWith("http://", ignoreCase = true)) {
            return MotivationLinkResult(null, "insecure_url")
        }

        val withScheme = if (trimmed.startsWith("https://", ignoreCase = true)) {
            "https://" + trimmed.substring(8)
        } else {
            "https://$trimmed"
        }

        // Everything after "https://" — searching the whole string would find the
        // scheme's own "//" and cut the authority to nothing.
        val afterScheme = withScheme.substring(8)
        val firstDelimiter = afterScheme.indexOfFirst { it == '/' || it == '?' || it == '#' }
        val authorityEnd = if (firstDelimiter < 0) afterScheme.length else firstDelimiter
        val authority = afterScheme.substring(0, authorityEnd)
        val hostRaw = authority.substringAfterLast('@').substringBefore(':').lowercase()
        val host = hostRaw.removePrefix("www.")
        if (host.isEmpty() || !host.contains('.')) return MotivationLinkResult(null, "invalid_url")

        val rest = afterScheme.substring(authorityEnd)
        val hashIndex = rest.indexOf('#')
        val withoutHash = if (hashIndex >= 0) rest.substring(0, hashIndex) else rest
        val queryIndex = withoutHash.indexOf('?')
        val rawPath = if (queryIndex >= 0) withoutHash.substring(0, queryIndex) else withoutHash
        val rawQuery = if (queryIndex >= 0) withoutHash.substring(queryIndex + 1) else ""
        val path = if (rawPath.startsWith("/")) rawPath else "/$rawPath"

        val kept = rawQuery.split('&')
            .filter { it.isNotEmpty() }
            .mapNotNull { pair ->
                val key = pair.substringBefore('=')
                if (TRACKING_PARAMS.contains(key.lowercase())) null else pair
            }
            .sorted()

        val normalized = buildString {
            append("https://")
            append(authority)
            append(path)
            if (kept.isNotEmpty()) {
                append('?')
                append(kept.joinToString("&"))
            }
        }
        if (normalized.length > URL_MAX) return MotivationLinkResult(null, "invalid_url")

        when {
            host == "youtube.com" || host == "m.youtube.com" || host == "music.youtube.com" ||
                host == "youtube-nocookie.com" -> {
                val videoId = youtubeId(host, path, rawQuery)
                return MotivationLinkResult(
                    ParsedMotivationLink(normalized, MotivationProvider.YOUTUBE, MotivationKind.VIDEO, videoId),
                    null,
                )
            }
            host == "youtu.be" -> {
                return MotivationLinkResult(
                    ParsedMotivationLink(normalized, MotivationProvider.YOUTUBE, MotivationKind.VIDEO, youtubeId(host, path, rawQuery)),
                    null,
                )
            }
            host == "tiktok.com" || host == "vm.tiktok.com" || host == "vt.tiktok.com" -> {
                return MotivationLinkResult(
                    ParsedMotivationLink(normalized, MotivationProvider.TIKTOK, MotivationKind.VIDEO, null),
                    null,
                )
            }
            host == "facebook.com" || host == "fb.watch" || host == "fb.com" -> {
                return MotivationLinkResult(
                    ParsedMotivationLink(normalized, MotivationProvider.FACEBOOK, MotivationKind.VIDEO, null),
                    null,
                )
            }
            host == "instagram.com" -> {
                val lower = path.lowercase()
                val isPost = lower.startsWith("/p/")
                val segments = lower.split('/').filter { it.isNotEmpty() }
                val isProfile = segments.size <= 1
                return MotivationLinkResult(
                    ParsedMotivationLink(
                        normalized,
                        MotivationProvider.INSTAGRAM,
                        if (isPost || isProfile) MotivationKind.LINK else MotivationKind.VIDEO,
                        null,
                    ),
                    null,
                )
            }
            looksLikeImage(host, path) -> {
                return MotivationLinkResult(
                    ParsedMotivationLink(normalized, MotivationProvider.OTHER, MotivationKind.IMAGE, null),
                    null,
                )
            }
        }

        return MotivationLinkResult(
            ParsedMotivationLink(normalized, MotivationProvider.OTHER, MotivationKind.LINK, null),
            null,
        )
    }

    /** YouTube only: 11-char id used for the inline player and the thumbnail. */
    private fun youtubeId(host: String, path: String, rawQuery: String): String? {
        val segments = path.split('/').filter { it.isNotEmpty() }
        val fromPath = when {
            host == "youtu.be" -> segments.firstOrNull()
            segments.firstOrNull() == "shorts" -> segments.getOrNull(1)
            segments.firstOrNull() == "embed" -> segments.getOrNull(1)
            segments.firstOrNull() == "live" -> segments.getOrNull(1)
            segments.firstOrNull() == "v" -> segments.getOrNull(1)
            else -> null
        }
        val candidate = fromPath ?: rawQuery.split('&')
            .firstOrNull { it.startsWith("v=") }
            ?.substringAfter('=')
        val id = candidate?.trim().orEmpty()
        if (id.isEmpty() || id.startsWith("PL")) return null
        return if (id.all { it.isLetterOrDigit() || it == '_' || it == '-' }) id else null
    }

    private fun looksLikeImage(host: String, path: String): Boolean {
        if (IMAGE_HOSTS.contains(host)) return true
        val lower = path.lowercase()
        return IMAGE_EXTENSIONS.any { lower.endsWith(it) }
    }

    // ── Inline players (in-app WebView) ─────────────────────────────────────

    /** Numeric id of a TikTok video: `…/@user/video/7312345678901234567`. */
    fun tiktokVideoId(url: String?): String? {
        if (url.isNullOrBlank()) return null
        val match = TIKTOK_VIDEO_ID.find(url) ?: return null
        return match.groupValues.getOrNull(1)?.takeIf { it.isNotEmpty() }
    }

    data class InstagramCode(val kind: String, val code: String)

    /** Instagram shortcode: `/reel/<code>/`, `/p/<code>/`, `/tv/<code>/`. */
    fun instagramShortcode(url: String?): InstagramCode? {
        if (url.isNullOrBlank()) return null
        val match = INSTAGRAM_CODE.find(url) ?: return null
        val raw = match.groupValues.getOrNull(1)?.lowercase().orEmpty()
        val code = match.groupValues.getOrNull(2).orEmpty()
        if (code.isEmpty()) return null
        val kind = when (raw) {
            "reel", "reels" -> "reel"
            "tv" -> "tv"
            else -> "p"
        }
        return InstagramCode(kind, code)
    }

    private val TIKTOK_VIDEO_ID = Regex("""/video/(\d{6,25})""", RegexOption.IGNORE_CASE)
    private val INSTAGRAM_CODE = Regex("/(reel|reels|p|tv)/([A-Za-z0-9_-]{5,32})", RegexOption.IGNORE_CASE)

    /**
     * Official embed URL for every provider we can play in-app, or null when the
     * only option is opening the source app. Mirrors the web engine.
     */
    fun embedUrl(card: MotivationCard): String? = embedUrl(card.provider, card.url)

    fun embedUrl(provider: MotivationProvider, url: String?): String? {
        if (url.isNullOrBlank()) return null
        return when (provider) {
            MotivationProvider.YOUTUBE -> {
                val id = parseLink(url).link?.videoId ?: return null
                "https://www.youtube.com/embed/$id?rel=0&modestbranding=1&playsinline=1"
            }
            MotivationProvider.TIKTOK -> tiktokVideoId(url)?.let { "https://www.tiktok.com/player/v1/$it" }
            MotivationProvider.FACEBOOK -> {
                val encoded = runCatching { java.net.URLEncoder.encode(url, "UTF-8") }.getOrNull() ?: return null
                "https://www.facebook.com/plugins/video.php?href=$encoded&show_text=false&width=560"
            }
            MotivationProvider.INSTAGRAM -> instagramShortcode(url)?.let {
                "https://www.instagram.com/${it.kind}/${it.code}/embed/"
            }
            else -> null
        }
    }

    /** Vertical players (TikTok, Instagram reels/tv) need a 9:16 frame. */
    fun embedIsVertical(provider: MotivationProvider, url: String?): Boolean = when (provider) {
        MotivationProvider.TIKTOK -> tiktokVideoId(url) != null
        MotivationProvider.INSTAGRAM -> instagramShortcode(url)?.kind.let { it == "reel" || it == "tv" }
        else -> false
    }

    /** What the in-app player should load: the embed when available, else the source. */
    fun playerUrl(card: MotivationCard): String? = embedUrl(card) ?: card.url

    /**
     * TikTok's second embed (`embed/v2`). `player/v1` is the official one but it
     * throws PLAYBACK_ERROR (3001) on Chromium when the video CDN refuses the
     * cookie-less request, so the player retries with this one before giving up.
     */
    fun tiktokEmbedFallback(card: MotivationCard): String? =
        tiktokEmbedFallback(card.provider, card.url)

    fun tiktokEmbedFallback(provider: MotivationProvider, url: String?): String? =
        if (provider == MotivationProvider.TIKTOK) {
            tiktokVideoId(url)?.let { "https://www.tiktok.com/embed/v2/$it" }
        } else {
            null
        }

    /**
     * `Referer` each provider expects on an embed request. YouTube refuses to
     * start without one (error 153) and TikTok only trusts its own origin, so the
     * header is per provider instead of a single constant.
     */
    fun playerReferer(provider: MotivationProvider): String = when (provider) {
        MotivationProvider.TIKTOK -> "https://www.tiktok.com/"
        MotivationProvider.FACEBOOK -> "https://www.facebook.com/"
        MotivationProvider.INSTAGRAM -> "https://www.instagram.com/"
        else -> "https://focusgate.app/"
    }

    /** Poster frame for link cards (uploaded images resolve through the server). */
    fun thumbnailFor(card: MotivationCard): String? = thumbnailFor(card.provider, card.kind, card.url)

    fun thumbnailFor(provider: MotivationProvider, kind: MotivationKind, url: String?): String? {
        if (url.isNullOrBlank()) return null
        if (provider == MotivationProvider.YOUTUBE) {
            val id = parseLink(url).link?.videoId ?: return null
            return "https://i.ytimg.com/vi/$id/hqdefault.jpg"
        }
        return if (kind == MotivationKind.IMAGE) url else null
    }

    /** Lowercase, de-duplicate, cap length and count — same as the add-form. */
    fun normalizeTags(input: String?): List<String> {
        val seen = LinkedHashSet<String>()
        for (entry in (input ?: "").split(',')) {
            val tag = entry.trim().lowercase()
            if (tag.isEmpty()) continue
            seen.add(tag.take(TAG_MAX))
            if (seen.size >= MAX_TAGS) break
        }
        return seen.toList()
    }

    /** Mirrors the RPC checks; returns an error code or null when the card is valid. */
    fun validateInput(
        title: String?,
        url: String?,
        storagePath: String? = null,
        note: String? = null,
        tags: List<String> = emptyList(),
        kind: MotivationKind? = null,
        provider: MotivationProvider? = null,
    ): String? {
        val cleanTitle = (title ?: "").trim()
        if (cleanTitle.length !in 1..TITLE_MAX) return "invalid_title"
        if ((note ?: "").trim().length > NOTE_MAX) return "invalid_note"

        val cleanUrl = (url ?: "").trim()
        val cleanPath = (storagePath ?: "").trim()
        if (cleanUrl.isNotEmpty() && cleanPath.isNotEmpty()) return "invalid_source"
        if (cleanUrl.isEmpty() && cleanPath.isEmpty()) return "invalid_url"
        if (cleanUrl.isNotEmpty()) {
            if (!cleanUrl.startsWith("https://", ignoreCase = true) || cleanUrl.length > URL_MAX) {
                return "invalid_url"
            }
        }
        if (cleanPath.isNotEmpty() && !OWNED_PATH.matches(cleanPath)) return "invalid_source"

        // `kind`/`provider` are enums on Android, so they are already the only
        // values the server accepts; they stay in the signature to keep the call
        // sites identical to the web form.
        if (kind != null && provider != null && kind == MotivationKind.IMAGE && provider == MotivationProvider.YOUTUBE) {
            return "invalid_provider"
        }

        if (tags.size > MAX_TAGS) return "too_many_tags"
        if (tags.any { it.trim().lowercase().length > TAG_MAX }) return "invalid_tag"
        return null
    }

    private val OWNED_PATH = Regex("^[0-9a-fA-F-]{36}/[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$")

    fun errorMessage(code: String, isVi: Boolean): String = when (code) {
        "invalid_title" -> if (isVi) "Tiêu đề cần 1–$TITLE_MAX ký tự." else "Title needs 1–$TITLE_MAX characters."
        "invalid_note" -> if (isVi) "Ghi chú tối đa $NOTE_MAX ký tự." else "Note is at most $NOTE_MAX characters."
        "invalid_url" -> if (isVi) "Cần một link https:// hợp lệ." else "A valid https:// link is required."
        "insecure_url" -> if (isVi) "Chỉ nhận link https:// (bảo mật)." else "Only https:// links are accepted."
        "invalid_source" -> if (isVi) "Mỗi thẻ chỉ nhận một nguồn: link hoặc ảnh đã tải lên." else "One source per card: a link or an uploaded image."
        "invalid_kind" -> if (isVi) "Loại thẻ không hợp lệ." else "Unknown card kind."
        "invalid_provider" -> if (isVi) "Nguồn không hợp lệ." else "Unknown provider."
        "invalid_tag" -> if (isVi) "Mỗi tag tối đa $TAG_MAX ký tự." else "Each tag is at most $TAG_MAX characters."
        "too_many_tags" -> if (isVi) "Tối đa $MAX_TAGS tag." else "At most $MAX_TAGS tags."
        else -> if (isVi) "Không lưu được thẻ này." else "Could not save this card."
    }

    /** "Video YouTube · dQw4w9WgXcQ" — the suggested title in the add form. */
    fun defaultTitleFor(parsed: ParsedMotivationLink, isVi: Boolean): String {
        val kind = kindLabel(parsed.kind, isVi)
        val provider = providerLabel(parsed.provider, isVi)
        val id = parsed.videoId
        return if (id.isNullOrBlank()) "$kind $provider" else "$kind $provider · $id"
    }

    fun providerLabel(provider: MotivationProvider, isVi: Boolean): String = when (provider) {
        MotivationProvider.YOUTUBE -> "YouTube"
        MotivationProvider.TIKTOK -> "TikTok"
        MotivationProvider.FACEBOOK -> "Facebook"
        MotivationProvider.INSTAGRAM -> "Instagram"
        MotivationProvider.UPLOAD -> if (isVi) "Ảnh đã tải lên" else "Uploaded image"
        MotivationProvider.OTHER -> if (isVi) "Liên kết" else "Link"
    }

    fun kindLabel(kind: MotivationKind, isVi: Boolean): String = when (kind) {
        MotivationKind.VIDEO -> if (isVi) "Video" else "Video"
        MotivationKind.IMAGE -> if (isVi) "Ảnh" else "Image"
        MotivationKind.LINK -> if (isVi) "Liên kết" else "Link"
    }

    /** djb2 + murmur3 finalizer — without the avalanche the last character wins. */
    private fun hash32(value: String): Int {
        var hash = 5381
        for (char in value) {
            hash = (hash shl 5) + hash + char.code
        }
        hash = hash xor (hash ushr 16)
        hash *= 0x85ebca6b.toInt()
        hash = hash xor (hash ushr 13)
        hash *= 0xc2b2ae35.toInt()
        hash = hash xor (hash ushr 16)
        return hash
    }

    /**
     * Deterministic "card of the day": the same date always picks the same card,
     * and a new day reshuffles. Used by 🎲 when the server answer is not available.
     */
    fun pickCardOfDay(cards: List<MotivationCard>, dayKey: String): MotivationCard? {
        if (cards.isEmpty()) return null
        var best: MotivationCard? = null
        var bestScore = Int.MIN_VALUE
        var hasBest = false
        for (card in cards) {
            val score = hash32("$dayKey:${card.id}")
            if (!hasBest || Integer.compareUnsigned(score, bestScore) > 0) {
                bestScore = score
                best = card
                hasBest = true
            }
        }
        return best
    }

    /** Local `YYYY-MM-DD`; the nudge seed shared with the web. */
    fun dayKey(dateMs: Long): String {
        val calendar = java.util.Calendar.getInstance()
        calendar.timeInMillis = dateMs
        val year = calendar.get(java.util.Calendar.YEAR)
        val month = calendar.get(java.util.Calendar.MONTH) + 1
        val day = calendar.get(java.util.Calendar.DAY_OF_MONTH)
        return "%04d-%02d-%02d".format(year, month, day)
    }

    fun formatViewCount(count: Int, isVi: Boolean): String {
        val safe = count.coerceAtLeast(0)
        return if (isVi) "$safe lượt xem" else "$safe view${if (safe == 1) "" else "s"}"
    }

    /** "Hôm nay" / "Hôm qua" / "3 ngày trước". */
    fun formatLastViewed(lastViewedAtMs: Long?, nowMs: Long, isVi: Boolean): String {
        if (lastViewedAtMs == null || lastViewedAtMs <= 0L) return if (isVi) "Chưa xem" else "Not opened yet"
        val diff = (nowMs - lastViewedAtMs).coerceAtLeast(0L)
        val minutes = diff / 60_000L
        if (minutes < 1) return if (isVi) "Vừa xem" else "Just now"
        if (minutes < 60) return if (isVi) "$minutes phút trước" else "$minutes min ago"
        val hours = minutes / 60
        if (hours < 24) return if (isVi) "$hours giờ trước" else "${hours}h ago"
        val days = hours / 24
        if (days == 1L) return if (isVi) "Hôm qua" else "Yesterday"
        return if (isVi) "$days ngày trước" else "$days days ago"
    }

    fun summarize(stats: MotivationStats, isVi: Boolean): String {
        if (stats.total == 0) {
            return if (isVi) "Chưa có thẻ nào — dán link đầu tiên để bắt đầu."
            else "No cards yet — paste your first link to start."
        }
        return if (isVi) {
            "${stats.total} thẻ · ${stats.videos} video · ${stats.images} ảnh · ${stats.views} lượt xem"
        } else {
            "${stats.total} cards · ${stats.videos} videos · ${stats.images} images · ${stats.views} views"
        }
    }
}
