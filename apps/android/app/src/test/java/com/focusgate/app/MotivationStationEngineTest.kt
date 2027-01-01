package com.focusgate.app

import com.focusgate.app.util.MotivationCard
import com.focusgate.app.util.MotivationKind
import com.focusgate.app.util.MotivationProvider
import com.focusgate.app.util.MotivationStationEngine
import com.focusgate.app.util.MotivationStats
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class MotivationStationEngineTest {

    @Test
    fun recognisesYoutubeInEveryFormatAndStripsTracking() {
        val watch = MotivationStationEngine.parseLink(
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&utm_source=share&si=abc",
        )
        assertTrue(watch.ok)
        val watchLink = requireNotNull(watch.link)
        assertEquals(MotivationProvider.YOUTUBE, watchLink.provider)
        assertEquals(MotivationKind.VIDEO, watchLink.kind)
        assertEquals("dQw4w9WgXcQ", watchLink.videoId)
        // utm_*/si are share trackers: stripped, the rest kept and sorted.
        assertTrue(watchLink.url.startsWith("https://www.youtube.com/watch?"))
        assertFalse(watchLink.url.contains("utm_source"))
        assertFalse(watchLink.url.contains("si="))

        val short = MotivationStationEngine.parseLink("https://youtu.be/dQw4w9WgXcQ?t=10")
        assertEquals("dQw4w9WgXcQ", short.link?.videoId)
        assertEquals(MotivationKind.VIDEO, short.link?.kind)

        val shorts = MotivationStationEngine.parseLink("https://www.youtube.com/shorts/abc123XYZ_-")
        assertEquals("abc123XYZ_-", shorts.link?.videoId)

        // A playlist-only link is still a video card, it just cannot be embedded.
        val playlist = MotivationStationEngine.parseLink("https://www.youtube.com/playlist?list=PL123")
        assertEquals(MotivationProvider.YOUTUBE, playlist.link?.provider)
        assertNull(playlist.link?.videoId)
    }

    @Test
    fun rejectsDangerousAndInsecureLinks() {
        assertEquals("invalid_url", MotivationStationEngine.parseLink("").error)
        assertEquals("invalid_url", MotivationStationEngine.parseLink("   ").error)
        assertEquals("invalid_url", MotivationStationEngine.parseLink("javascript:alert(1)").error)
        assertEquals("invalid_url", MotivationStationEngine.parseLink("data:text/html;base64,xx").error)
        assertEquals("insecure_url", MotivationStationEngine.parseLink("http://youtube.com/watch?v=abc").error)
        assertEquals("invalid_url", MotivationStationEngine.parseLink("not-a-domain").error)

        val enabled = MotivationStationEngine.parseLink("  youtube.com/watch?v=abcdefghijk  ")
        assertTrue(enabled.ok)
        assertTrue(requireNotNull(enabled.link).url.startsWith("https://"))
    }

    @Test
    fun picksTheRightProviderAndKindForOtherSources() {
        val tiktok = MotivationStationEngine.parseLink("https://www.tiktok.com/@user/video/123")
        assertEquals(MotivationProvider.TIKTOK, tiktok.link?.provider)
        assertEquals(MotivationKind.VIDEO, tiktok.link?.kind)

        val facebook = MotivationStationEngine.parseLink("https://fb.watch/abcd1234/")
        assertEquals(MotivationProvider.FACEBOOK, facebook.link?.provider)

        // Instagram post and profile are links; reels are video.
        assertEquals(MotivationKind.LINK, MotivationStationEngine.parseLink("https://instagram.com/p/Cxyz/")?.link?.kind)
        assertEquals(MotivationKind.LINK, MotivationStationEngine.parseLink("https://instagram.com/someone")?.link?.kind)
        assertEquals(MotivationKind.VIDEO, MotivationStationEngine.parseLink("https://instagram.com/reel/Cxyz/")?.link?.kind)

        val image = MotivationStationEngine.parseLink("https://example.com/motivation.PNG?x=1")
        assertEquals(MotivationKind.IMAGE, image.link?.kind)
        assertEquals(MotivationProvider.OTHER, image.link?.provider)

        val plain = MotivationStationEngine.parseLink("https://example.com/blog/post")
        assertEquals(MotivationKind.LINK, plain.link?.kind)
        assertEquals(MotivationProvider.OTHER, plain.link?.provider)
    }

    @Test
    fun buildsAnInlinePlayerForEveryEmbeddableSource() {
        val youtube = card(id = "y", provider = MotivationProvider.YOUTUBE, kind = MotivationKind.VIDEO, url = "https://youtu.be/dQw4w9WgXcQ")
        assertEquals(
            "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&playsinline=1",
            MotivationStationEngine.embedUrl(youtube),
        )
        assertEquals(
            "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
            MotivationStationEngine.thumbnailFor(youtube),
        )
        assertFalse(MotivationStationEngine.embedIsVertical(youtube.provider, youtube.url))

        // TikTok: vertical official player, needs the numeric id from /video/<id>.
        val tiktok = card(
            id = "t",
            provider = MotivationProvider.TIKTOK,
            kind = MotivationKind.VIDEO,
            url = "https://www.tiktok.com/@a/video/7301234567890123456",
        )
        assertEquals("7301234567890123456", MotivationStationEngine.tiktokVideoId(tiktok.url))
        assertEquals("https://www.tiktok.com/player/v1/7301234567890123456", MotivationStationEngine.embedUrl(tiktok))
        assertTrue(MotivationStationEngine.embedIsVertical(tiktok.provider, tiktok.url))
        assertNull(MotivationStationEngine.thumbnailFor(tiktok))

        // `vm.tiktok.com/...` shortlinks carry no id: the app opens the page itself.
        val shortlink = card(
            id = "ts",
            provider = MotivationProvider.TIKTOK,
            kind = MotivationKind.VIDEO,
            url = "https://vm.tiktok.com/ZMabc123/",
        )
        assertNull(MotivationStationEngine.tiktokVideoId(shortlink.url))
        assertNull(MotivationStationEngine.embedUrl(shortlink))
        assertEquals("https://vm.tiktok.com/ZMabc123/", MotivationStationEngine.playerUrl(shortlink))

        // Facebook uses the plugins player.
        val facebook = card(
            id = "f",
            provider = MotivationProvider.FACEBOOK,
            kind = MotivationKind.VIDEO,
            url = "https://www.facebook.com/watch/?v=1234567890",
        )
        val fbEmbed = MotivationStationEngine.embedUrl(facebook)!!
        assertTrue(fbEmbed.startsWith("https://www.facebook.com/plugins/video.php?href="))
        assertTrue(fbEmbed.contains(java.net.URLEncoder.encode(facebook.url!!, "UTF-8")))
        assertFalse(MotivationStationEngine.embedIsVertical(facebook.provider, facebook.url))

        // Instagram reels/posts embed; reels are vertical, posts are not.
        val reel = card(
            id = "r",
            provider = MotivationProvider.INSTAGRAM,
            kind = MotivationKind.VIDEO,
            url = "https://www.instagram.com/reel/Cxyz123/",
        )
        assertEquals(MotivationStationEngine.InstagramCode("reel", "Cxyz123"), MotivationStationEngine.instagramShortcode(reel.url))
        assertEquals("https://www.instagram.com/reel/Cxyz123/embed/", MotivationStationEngine.embedUrl(reel))
        assertTrue(MotivationStationEngine.embedIsVertical(reel.provider, reel.url))

        val post = card(
            id = "p",
            provider = MotivationProvider.INSTAGRAM,
            kind = MotivationKind.LINK,
            url = "https://www.instagram.com/p/Cabc_9/",
        )
        assertEquals("https://www.instagram.com/p/Cabc_9/embed/", MotivationStationEngine.embedUrl(post))
        assertFalse(MotivationStationEngine.embedIsVertical(post.provider, post.url))

        val profile = card(
            id = "ig",
            provider = MotivationProvider.INSTAGRAM,
            kind = MotivationKind.LINK,
            url = "https://www.instagram.com/someone",
        )
        assertNull(MotivationStationEngine.instagramShortcode(profile.url))
        assertNull(MotivationStationEngine.embedUrl(profile))
        assertEquals("https://www.instagram.com/someone", MotivationStationEngine.playerUrl(profile))

        // Plain links and images are never embedded, but they still open.
        val image = card(id = "i", provider = MotivationProvider.OTHER, kind = MotivationKind.IMAGE, url = "https://example.com/a.jpg")
        assertNull(MotivationStationEngine.embedUrl(image))
        assertEquals("https://example.com/a.jpg", MotivationStationEngine.thumbnailFor(image))
        assertEquals("https://example.com/a.jpg", MotivationStationEngine.playerUrl(image))

        val plain = card(id = "pl", provider = MotivationProvider.OTHER, kind = MotivationKind.LINK, url = "https://example.com/post")
        assertNull(MotivationStationEngine.embedUrl(plain))
        assertNull(MotivationStationEngine.playerUrl(card(id = "none", url = null)))
    }

    @Test
    fun normalisesTagsLikeTheWebForm() {
        assertEquals(listOf("focus", "deep-work"), MotivationStationEngine.normalizeTags(" Focus, DEEP-WORK ,focus"))
        assertEquals(
            listOf("a", "b", "c", "d", "e", "f", "g", "h"),
            MotivationStationEngine.normalizeTags("a,b,c,d,e,f,g,h,i,j"),
        )
        assertEquals(listOf("x".repeat(MotivationStationEngine.TAG_MAX)), MotivationStationEngine.normalizeTags("x".repeat(40)))
        assertTrue(MotivationStationEngine.normalizeTags(null).isEmpty())
        assertTrue(MotivationStationEngine.normalizeTags("  ,  , ").isEmpty())
    }

    @Test
    fun validatesCardsAgainstTheServerRules() {
        val url = "https://youtu.be/dQw4w9WgXcQ"
        assertNull(MotivationStationEngine.validateInput("Tiêu đề", url))
        assertNull(MotivationStationEngine.validateInput("T", url, note = "ok", tags = listOf("a")))

        assertEquals("invalid_title", MotivationStationEngine.validateInput("   ", url))
        assertEquals("invalid_title", MotivationStationEngine.validateInput("x".repeat(121), url))
        assertEquals("invalid_note", MotivationStationEngine.validateInput("T", url, note = "x".repeat(501)))
        assertEquals("invalid_url", MotivationStationEngine.validateInput("T", null))
        assertEquals("invalid_source", MotivationStationEngine.validateInput("T", url, storagePath = "${"a".repeat(36)}/a.jpg"))
        assertEquals("invalid_url", MotivationStationEngine.validateInput("T", "http://youtu.be/x"))
        assertEquals("too_many_tags", MotivationStationEngine.validateInput("T", url, tags = List(9) { "t$it" }))
        assertEquals("invalid_tag", MotivationStationEngine.validateInput("T", url, tags = listOf("x".repeat(21))))

        // Uploaded image path: only "<uuid>/<file>" from our own bucket.
        val path = "d3f1c2b4-1111-2222-3333-444455556666/photo.jpg"
        assertNull(MotivationStationEngine.validateInput("Ảnh", null, storagePath = path))
        assertEquals("invalid_source", MotivationStationEngine.validateInput("Ảnh", null, storagePath = "../etc/passwd"))
        assertEquals("invalid_provider", MotivationStationEngine.validateInput("T", url, kind = MotivationKind.IMAGE, provider = MotivationProvider.YOUTUBE))
    }

    @Test
    fun explainsEveryProblemInBothLanguages() {
        val codes = listOf(
            "invalid_title", "invalid_note", "invalid_url", "insecure_url", "invalid_source",
            "invalid_kind", "invalid_provider", "invalid_tag", "too_many_tags", "decode_failed",
        )
        for (code in codes) {
            val vi = MotivationStationEngine.errorMessage(code, isVi = true)
            val en = MotivationStationEngine.errorMessage(code, isVi = false)
            assertTrue("empty VI message for $code", vi.isNotBlank())
            assertTrue("empty EN message for $code", en.isNotBlank())
            assertTrue(vi != en || code == "invalid_kind")
        }
    }

    @Test
    fun cardOfTheDayIsStableAndRotates() {
        val cards = (1..5).map { index -> card(id = "card-$index") }
        val first = MotivationStationEngine.pickCardOfDay(cards, "2026-12-18")
        val again = MotivationStationEngine.pickCardOfDay(cards, "2026-12-18")
        assertNotNull(first)
        assertEquals(first?.id, again?.id)
        val picked = requireNotNull(first)
        assertTrue(cards.any { it.id == picked.id })

        val picks = (1..30).map { day -> MotivationStationEngine.pickCardOfDay(cards, "2026-12-%02d".format(day))?.id }
        assertTrue("the draw never rotates", picks.distinct().size > 1)

        assertNull(MotivationStationEngine.pickCardOfDay(emptyList(), "2026-12-18"))
        assertEquals("only", MotivationStationEngine.pickCardOfDay(listOf(card(id = "only")), "2026-12-18")?.id)

        // Different cards on the same day → different pointers, same list.
        assertEquals(
            MotivationStationEngine.pickCardOfDay(listOf(card(id = "a"), card(id = "b")), "2026-12-18")?.id,
            MotivationStationEngine.pickCardOfDay(listOf(card(id = "a"), card(id = "b")), "2026-12-18")?.id,
        )
    }

    @Test
    fun dayKeyUsesTheLocalCalendar() {
        val calendar = Calendar.getInstance().apply {
            set(2026, Calendar.DECEMBER, 8, 23, 30, 0)
            set(Calendar.MILLISECOND, 0)
        }
        assertEquals("2026-12-08", MotivationStationEngine.dayKey(calendar.timeInMillis))
    }

    @Test
    fun formatsViewsAndSummaries() {
        assertEquals("3 lượt xem", MotivationStationEngine.formatViewCount(3, isVi = true))
        assertEquals("1 view", MotivationStationEngine.formatViewCount(1, isVi = false))
        assertEquals("0 views", MotivationStationEngine.formatViewCount(-4, isVi = false))

        val now = 1_700_000_000_000L
        assertEquals("Chưa xem", MotivationStationEngine.formatLastViewed(null, now, isVi = true))
        assertEquals("Vừa xem", MotivationStationEngine.formatLastViewed(now - 5_000L, now, isVi = true))
        assertEquals("5 phút trước", MotivationStationEngine.formatLastViewed(now - 5 * 60_000L, now, isVi = true))
        assertEquals("2 giờ trước", MotivationStationEngine.formatLastViewed(now - 2 * 3_600_000L, now, isVi = true))
        assertEquals("Hôm qua", MotivationStationEngine.formatLastViewed(now - 30 * 3_600_000L, now, isVi = true))
        assertEquals("3 days ago", MotivationStationEngine.formatLastViewed(now - 72 * 3_600_000L, now, isVi = false))

        val empty = MotivationStationEngine.summarize(MotivationStats(), isVi = true)
        assertTrue(empty.contains("Chưa có thẻ"))
        val filled = MotivationStationEngine.summarize(
            MotivationStats(total = 7, videos = 4, images = 2, links = 1, views = 19),
            isVi = false,
        )
        assertTrue(filled.contains("7 cards"))
        assertTrue(filled.contains("19 views"))
    }

    @Test
    fun labelsAndDefaultTitlesMatchTheWeb() {
        val youtube = requireNotNull(MotivationStationEngine.parseLink("https://youtu.be/dQw4w9WgXcQ").link)
        assertEquals("Video YouTube · dQw4w9WgXcQ", MotivationStationEngine.defaultTitleFor(youtube, isVi = true))
        val image = requireNotNull(MotivationStationEngine.parseLink("https://example.com/a.jpg").link)
        assertEquals("Ảnh Liên kết", MotivationStationEngine.defaultTitleFor(image, isVi = true))
        assertEquals("Uploaded image", MotivationStationEngine.providerLabel(MotivationProvider.UPLOAD, isVi = false))
        assertEquals("Ảnh", MotivationStationEngine.kindLabel(MotivationKind.IMAGE, isVi = true))
        assertEquals("Liên kết", MotivationStationEngine.providerLabel(MotivationProvider.OTHER, isVi = true))
        assertEquals("▶️", MotivationProvider.YOUTUBE.emoji)
    }

    @Test
    fun tiktokGetsASecondEmbedAndEachProviderItsOwnReferer() {
        val tiktok = card(
            id = "t1",
            provider = MotivationProvider.TIKTOK,
            url = "https://www.tiktok.com/@focus/video/7301234567890123456",
        )
        // player/v1 is the official player, embed/v2 is the retry after a 3001 error.
        assertEquals(
            "https://www.tiktok.com/player/v1/7301234567890123456",
            MotivationStationEngine.embedUrl(tiktok),
        )
        assertEquals(
            "https://www.tiktok.com/embed/v2/7301234567890123456",
            MotivationStationEngine.tiktokEmbedFallback(tiktok),
        )
        assertNull(
            MotivationStationEngine.tiktokEmbedFallback(
                card(id = "y1", provider = MotivationProvider.YOUTUBE, url = "https://youtu.be/dQw4w9WgXcQ"),
            ),
        )

        // A top-level WebView request has no referer; the player refuses that, so each
        // provider gets its own origin (YouTube error 153, TikTok CDN 403 without one).
        assertEquals("https://www.tiktok.com/", MotivationStationEngine.playerReferer(MotivationProvider.TIKTOK))
        assertEquals("https://www.facebook.com/", MotivationStationEngine.playerReferer(MotivationProvider.FACEBOOK))
        assertEquals("https://www.instagram.com/", MotivationStationEngine.playerReferer(MotivationProvider.INSTAGRAM))
        assertEquals("https://focusgate.app/", MotivationStationEngine.playerReferer(MotivationProvider.YOUTUBE))
    }

    @Test
    fun searchMatchesVietnameseAndRespectsBothFilters() {
        val pinned = card("a").copy(title = "Động lực", tags = listOf("Buổi sáng"), pinned = true)
        val other = card("b").copy(note = "Đọc sách")
        val cards = listOf(pinned, other)
        assertEquals(listOf(pinned), MotivationStationEngine.filterCards(cards, null, false, "DONG LUC"))
        assertEquals(listOf(pinned), MotivationStationEngine.filterCards(cards, MotivationKind.VIDEO, true, "#buoi sang"))
        assertEquals(listOf(other), MotivationStationEngine.filterCards(cards, null, false, "doc sach"))
        assertTrue(MotivationStationEngine.filterCards(cards, null, true, "sach").isEmpty())
        assertTrue(MotivationStationEngine.filterCards(cards, MotivationKind.IMAGE, true, "").isEmpty())
    }

    @Test
    fun randomDrawAvoidsImmediateRepeatWhenPossible() {
        val a = card("a")
        val b = card("b")
        assertEquals(b, MotivationStationEngine.drawCard(listOf(a, b), "a"))
        assertEquals(a, MotivationStationEngine.drawCard(listOf(a), "a"))
        assertNull(MotivationStationEngine.drawCard(emptyList(), null))
    }

    private fun card(
        id: String,
        provider: MotivationProvider = MotivationProvider.YOUTUBE,
        kind: MotivationKind = MotivationKind.VIDEO,
        url: String? = "https://youtu.be/dQw4w9WgXcQ",
    ) = MotivationCard(
        id = id,
        title = "Card $id",
        url = url,
        storagePath = null,
        kind = kind,
        provider = provider,
        note = null,
        tags = emptyList(),
        pinned = false,
        viewCount = 0,
        lastViewedAtMs = null,
        createdAtMs = 0L,
    )
}
