package com.focusgate.app.rank

import com.focusgate.app.policy.RemotePolicySync
import com.focusgate.app.ui.rank.RankLabels
import com.focusgate.app.ui.rank.RankSummaryState
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class RankClientTest {

    private class MemoryStore(
        var entry: StoredRankSnapshot? = null,
        var ownerUserId: String? = "user-1",
        var ownerDeviceId: String? = "dev-1",
    ) : RankSnapshotStore {
        var lastRawJson: String? = null
        var writeCount = 0
        var clearCount = 0

        override fun read(expectedUserId: String?, expectedDeviceId: String?): StoredRankSnapshot? {
            if (expectedUserId.isNullOrBlank() || expectedDeviceId.isNullOrBlank()) return null
            if (ownerUserId != expectedUserId || ownerDeviceId != expectedDeviceId) return null
            return entry
        }

        override fun write(
            userId: String,
            deviceId: String,
            snapshot: RankSnapshot,
            rawJson: String,
            fetchedAtMs: Long,
        ) {
            ownerUserId = userId
            ownerDeviceId = deviceId
            entry = StoredRankSnapshot(snapshot, fetchedAtMs)
            lastRawJson = rawJson
            writeCount += 1
        }

        override fun clearIfMatches(expectedUserId: String?, expectedDeviceId: String?): Boolean {
            if (expectedUserId.isNullOrBlank() || expectedDeviceId.isNullOrBlank()) return false
            if (ownerUserId == expectedUserId && ownerDeviceId == expectedDeviceId) {
                entry = null
                ownerUserId = null
                ownerDeviceId = null
                clearCount += 1
                return true
            }
            return false
        }
    }

    private class InMemoryKeyValueBacking : RankKeyValueBacking {
        private val strings = mutableMapOf<String, String>()
        private val longs = mutableMapOf<String, Long>()
        private val ints = mutableMapOf<String, Int>()

        override fun getString(key: String): String? = strings[key]
        override fun getLong(key: String): Long = longs[key] ?: 0L
        override fun getInt(key: String): Int = ints[key] ?: 0

        fun putLegacyUnenveloped(rawJson: String, fetchedAtMs: Long) {
            strings[RankSnapshotCache.KEY_SNAPSHOT_JSON] = rawJson
            longs[RankSnapshotCache.KEY_FETCHED_AT_MS] = fetchedAtMs
        }

        override fun putSnapshot(
            userId: String,
            deviceId: String,
            contractVersion: Int,
            rawJson: String,
            fetchedAtMs: Long,
        ) {
            strings[RankSnapshotCache.KEY_USER_ID] = userId
            strings[RankSnapshotCache.KEY_DEVICE_ID] = deviceId
            ints[RankSnapshotCache.KEY_CONTRACT_VERSION] = contractVersion
            strings[RankSnapshotCache.KEY_SNAPSHOT_JSON] = rawJson
            longs[RankSnapshotCache.KEY_FETCHED_AT_MS] = fetchedAtMs
        }

        override fun clear() {
            strings.clear()
            longs.clear()
            ints.clear()
        }
    }

    private class FakeTransport(
        private val handler: (String, Map<String, String>) -> RankHttpResponse,
    ) : RankTransport {
        val calls = mutableListOf<Pair<String, Map<String, String>>>()

        override fun get(url: String, headers: Map<String, String>): RankHttpResponse {
            calls += url to headers
            return handler(url, headers)
        }
    }

    private fun validPayload(
        contractVersion: Int = 1,
        seasonXp: Int = 640,
        lifetimeXp: Int = 1200,
        questProgress: Int = 1,
        questTarget: Int = 2,
        completedDaily: Int = 1,
        totalDaily: Int = 2,
        extraActiveQuest: Boolean = false,
        overrideDomains: String? = null,
    ): String {
        val domainsJson = overrideDomains ?: """
            [
              { "domain": "knowledge", "xp": 210, "tier": "bronze", "nextTier": "silver", "xpToNextTier": 290, "percentToNextTier": 42 },
              { "domain": "english", "xp": 150, "tier": "bronze", "nextTier": "silver", "xpToNextTier": 350, "percentToNextTier": 30 },
              { "domain": "career", "xp": 180, "tier": "bronze", "nextTier": "silver", "xpToNextTier": 320, "percentToNextTier": 36 },
              { "domain": "health", "xp": 60, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 40, "percentToNextTier": 60 },
              { "domain": "personal", "xp": 40, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 60, "percentToNextTier": 40 }
            ]
        """.trimIndent()

        val activeQuests = buildList {
            add(
                """
                {
                  "id": "q-1",
                  "title": "Deep Work Sprint",
                  "titleVi": "Phiên Tập Trung Sâu",
                  "period": "daily",
                  "domain": "career",
                  "status": "active",
                  "progress": $questProgress,
                  "target": $questTarget,
                  "xpReward": 30,
                  "xpGranted": 0,
                  "expiresAt": "2026-12-05T16:59:59.000Z"
                }
                """.trimIndent(),
            )
            if (extraActiveQuest) {
                for (i in 2..7) {
                    add(
                        """
                        {
                          "id": "q-$i",
                          "title": "Quest $i",
                          "titleVi": "Nhiệm vụ $i",
                          "period": "daily",
                          "domain": "knowledge",
                          "status": "active",
                          "progress": 0,
                          "target": 1,
                          "xpReward": 20,
                          "xpGranted": 0,
                          "expiresAt": "2026-12-05T16:59:59.000Z"
                        }
                        """.trimIndent(),
                    )
                }
            }
        }.joinToString(",")

        return """
            {
              "contractVersion": $contractVersion,
              "seasonXp": $seasonXp,
              "lifetimeXp": $lifetimeXp,
              "tier": {
                "tier": "silver",
                "tierIndex": 2,
                "nextTier": "gold",
                "xpToNextTier": 360,
                "percentToNextTier": 28,
                "isMaxTier": false
              },
              "season": {
                "id": "2026-s1",
                "label": "Season 1 · Discipline",
                "startsAt": "2026-01-01T00:00:00.000Z",
                "endsAt": "2026-04-01T00:00:00.000Z",
                "totalDays": 90,
                "remainingDays": 18,
                "timezone": "Asia/Ho_Chi_Minh",
                "isActive": true
              },
              "domains": $domainsJson,
              "challenges": {
                "daily": { "total": $totalDaily, "completed": $completedDaily },
                "weekly": { "total": 2, "completed": 1 },
                "dailyXp": 90,
                "dailyCap": 180,
                "active": [$activeQuests]
              },
              "boss": {
                "title": "Weekly Deep Output",
                "titleVi": "Boss Tuần Chuyên Sâu",
                "domain": "career",
                "progress": 3,
                "target": 5,
                "percent": 60,
                "status": "active",
                "xpReward": 120,
                "xpGranted": 0
              },
              "identity": {
                "badge": {
                  "title": "First Spark",
                  "titleVi": "Tia Lửa Đầu",
                  "icon": "✦",
                  "color": "#f59e0b"
                },
                "title": {
                  "title": "Night Builder",
                  "titleVi": "Người Xây Đêm",
                  "icon": "◆",
                  "color": "#38bdf8"
                }
              },
              "recentAchievements": [
                {
                  "achievementTitle": "Career Builder",
                  "achievementTitleVi": "Xây Dựng Sự Nghiệp",
                  "cosmeticTitle": "First Spark",
                  "cosmeticTitleVi": "Tia Lửa Đầu",
                  "cosmeticIcon": "✦",
                  "cosmeticColor": "#f59e0b",
                  "unlockedAt": "2026-12-05T07:30:00.000Z",
                  "xpGranted": 25
                }
              ],
              "updatedAt": "2026-12-05T08:00:00.000Z"
            }
        """.trimIndent()
    }

    @Test
    fun `parses valid server summary preserving Vietnamese and English strings`() {
        val snapshot = RankSnapshotParser.parse(validPayload())

        assertEquals(1, snapshot.contractVersion)
        assertEquals(640, snapshot.seasonXp)
        assertEquals(1200, snapshot.lifetimeXp)
        assertEquals("silver", snapshot.tier.tier)
        assertEquals("gold", snapshot.tier.nextTier)
        assertEquals(360, snapshot.tier.xpToNextTier)
        assertEquals(28, snapshot.tier.percentToNextTier)
        assertEquals(18, snapshot.season?.remainingDays)
        assertEquals(5, snapshot.domains.size)
        assertEquals("knowledge", snapshot.domains[0].domain)
        assertEquals("Phiên Tập Trung Sâu", snapshot.challenges.active[0].titleVi)
        assertEquals("Boss Tuần Chuyên Sâu", snapshot.boss?.titleVi)
        assertEquals("First Spark", snapshot.badge?.title)
        assertEquals("Tia Lửa Đầu", snapshot.badge?.titleVi)
        assertEquals("Xây Dựng Sự Nghiệp", snapshot.recentAchievements[0].achievementTitleVi)

        assertEquals("Bạc", RankLabels.tier("silver", isVi = true))
        assertEquals("Silver", RankLabels.tier("silver", isVi = false))
        assertEquals("Sự nghiệp", RankLabels.domain("career", isVi = true))
        assertEquals("Career", RankLabels.domain("career", isVi = false))
    }

    @Test
    fun `zero XP and empty optional fields remain valid without fabrication`() {
        val zeroDomains = """
            [
              { "domain": "knowledge", "xp": 0, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 100, "percentToNextTier": 0 },
              { "domain": "english", "xp": 0, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 100, "percentToNextTier": 0 },
              { "domain": "career", "xp": 0, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 100, "percentToNextTier": 0 },
              { "domain": "health", "xp": 0, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 100, "percentToNextTier": 0 },
              { "domain": "personal", "xp": 0, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 100, "percentToNextTier": 0 }
            ]
        """.trimIndent()
        val raw = """
            {
              "contractVersion": 1,
              "seasonXp": 0,
              "lifetimeXp": 0,
              "tier": {
                "tier": "iron",
                "tierIndex": 0,
                "nextTier": "bronze",
                "xpToNextTier": 100,
                "percentToNextTier": 0,
                "isMaxTier": false
              },
              "season": null,
              "domains": $zeroDomains,
              "challenges": {
                "daily": { "total": 0, "completed": 0 },
                "weekly": { "total": 0, "completed": 0 },
                "dailyXp": 0,
                "dailyCap": 180,
                "active": []
              },
              "boss": null,
              "identity": { "badge": null, "title": null },
              "recentAchievements": [],
              "updatedAt": "2026-12-05T08:00:00.000Z"
            }
        """.trimIndent()

        val snapshot = RankSnapshotParser.parse(raw)
        assertEquals(0, snapshot.seasonXp)
        assertEquals(0, snapshot.lifetimeXp)
        assertNull(snapshot.season)
        assertNull(snapshot.boss)
        assertNull(snapshot.badge)
        assertNull(snapshot.title)
        assertTrue(snapshot.recentAchievements.isEmpty())
    }

    @Test(expected = RankContractException::class)
    fun `rejects wrong contractVersion`() {
        RankSnapshotParser.parse(validPayload(contractVersion = 2))
    }

    @Test(expected = RankContractException::class)
    fun `rejects malformed JSON`() {
        RankSnapshotParser.parse("{ not-valid-json")
    }

    @Test(expected = RankContractException::class)
    fun `rejects lifetimeXp below seasonXp`() {
        RankSnapshotParser.parse(validPayload(seasonXp = 500, lifetimeXp = 400))
    }

    @Test(expected = RankContractException::class)
    fun `rejects quest progress exceeding target`() {
        RankSnapshotParser.parse(validPayload(questProgress = 5, questTarget = 2))
    }

    @Test(expected = RankContractException::class)
    fun `rejects completed quests exceeding total`() {
        RankSnapshotParser.parse(validPayload(completedDaily = 3, totalDaily = 2))
    }

    @Test(expected = RankContractException::class)
    fun `rejects more than 6 active quests`() {
        RankSnapshotParser.parse(validPayload(extraActiveQuest = true))
    }

    @Test(expected = RankContractException::class)
    fun `rejects incomplete domain list`() {
        val incomplete = """
            [
              { "domain": "knowledge", "xp": 10, "tier": "iron", "nextTier": "bronze", "xpToNextTier": 90, "percentToNextTier": 10 }
            ]
        """.trimIndent()
        RankSnapshotParser.parse(validPayload(overrideDomains = incomplete))
    }

    @Test
    fun `repository hits single read-only GET endpoint with bearer token and caches valid response`() {
        val store = MemoryStore()
        val transport = FakeTransport { _, _ -> RankHttpResponse(200, validPayload()) }
        val repo = RankRepository(
            transport = transport,
            store = store,
            baseUrl = "https://focusgate.example/",
            nowMs = { 1_700_000_000_000L },
        )

        val result = repo.load(accessToken = "tok-123", deviceId = "dev-1", userId = "user-1")
        assertTrue(result is RankLoadResult.Fresh)
        val fresh = result as RankLoadResult.Fresh
        assertEquals(640, fresh.snapshot.seasonXp)
        assertEquals(1, transport.calls.size)
        assertEquals("https://focusgate.example/api/agent/rank?deviceId=dev-1", transport.calls[0].first)
        assertEquals("Bearer tok-123", transport.calls[0].second["Authorization"])
        assertEquals(1, store.writeCount)
        assertNotNull(store.read("user-1", "dev-1"))
    }

    @Test
    fun `unauthorized 401 and revoked 403 return explicit error results without overwriting cache`() {
        val initialSnapshot = RankSnapshotParser.parse(validPayload())
        val store = MemoryStore(StoredRankSnapshot(initialSnapshot, 1_700_000_000_000L))

        val repo401 = RankRepository(
            transport = FakeTransport { _, _ -> RankHttpResponse(401, """{"error":"unauthorized"}""") },
            store = store,
            baseUrl = "https://focusgate.example",
        )
        assertTrue(repo401.load("expired", "dev-1", "user-1") is RankLoadResult.Unauthorized)
        assertTrue(repo401.load(null, "dev-1", "user-1") is RankLoadResult.Unauthorized)
        assertEquals(0, store.writeCount)
        assertEquals(640, store.read("user-1", "dev-1")?.snapshot?.seasonXp)

        val repo403 = RankRepository(
            transport = FakeTransport { _, _ -> RankHttpResponse(403, """{"error":"revoked"}""") },
            store = store,
            baseUrl = "https://focusgate.example",
        )
        assertTrue(repo403.load("tok", "dev-revoked", "user-1") is RankLoadResult.Revoked)
        assertEquals(0, store.writeCount)
    }

    @Test
    fun `network failure and 500 server error keep cached snapshot and report failure instead of zero XP`() {
        val initialSnapshot = RankSnapshotParser.parse(validPayload())
        val store = MemoryStore(StoredRankSnapshot(initialSnapshot, 1_700_000_000_000L))

        val repoTimeout = RankRepository(
            transport = FakeTransport { _, _ -> throw IOException("timeout") },
            store = store,
            baseUrl = "https://focusgate.example",
        )
        val failTimeout = repoTimeout.load("tok", "dev-1", "user-1")
        assertTrue(failTimeout is RankLoadResult.Failed)
        assertEquals(640, store.read("user-1", "dev-1")?.snapshot?.seasonXp)

        val repo500 = RankRepository(
            transport = FakeTransport { _, _ -> RankHttpResponse(503, """{"error":{"code":"rank_read_failed"}}""") },
            store = store,
            baseUrl = "https://focusgate.example",
        )
        val fail500 = repo500.load("tok", "dev-1", "user-1")
        assertTrue(fail500 is RankLoadResult.Failed)
        assertEquals(0, store.writeCount)
    }

    @Test
    fun `summary state shows offline cache as stale and transitions cleanly on refresh`() = runBlocking {
        val now = 1_700_001_000_000L
        val oldTime = now - RankFreshness.MAX_SNAPSHOT_AGE_MS - 60_000L
        assertTrue(RankFreshness.isStale(oldTime, now))
        assertFalse(RankFreshness.isStale(now - 1_000L, now))

        val cachedSnapshot = RankSnapshotParser.parse(validPayload(seasonXp = 500, lifetimeXp = 900))
        val store = MemoryStore(StoredRankSnapshot(cachedSnapshot, oldTime))
        var returnServerError = false
        val repo = RankRepository(
            transport = FakeTransport { _, _ ->
                if (returnServerError) {
                    RankHttpResponse(503, """{"error":"down"}""")
                } else {
                    RankHttpResponse(200, validPayload(seasonXp = 640, lifetimeXp = 1200))
                }
            },
            store = store,
            baseUrl = "https://focusgate.example",
            nowMs = { System.currentTimeMillis() },
        )

        val state = RankSummaryState(
            repository = repo,
            accessTokenProvider = { "tok" },
            deviceIdProvider = { "dev-1" },
            userIdProvider = { "user-1" },
        )

        state.primeFromCache()
        assertEquals(500, state.snapshot?.seasonXp)
        assertTrue(state.stale)

        state.refresh()
        assertEquals(640, state.snapshot?.seasonXp)
        assertFalse(state.stale)
        assertNull(state.error)
        assertEquals(1, state.refreshCount)

        returnServerError = true
        state.refresh()
        assertEquals(640, state.snapshot?.seasonXp)
        assertTrue(state.stale)
        assertNotNull(state.error)
        assertEquals(2, state.refreshCount)

        val revokedStore = MemoryStore(StoredRankSnapshot(cachedSnapshot, oldTime), "user-1", "dev-revoked")
        val revokedRepo = RankRepository(
            transport = FakeTransport { _, _ -> RankHttpResponse(403, """{"error":"revoked"}""") },
            store = revokedStore,
            baseUrl = "https://focusgate.example",
        )
        val revokedState = RankSummaryState(
            repository = revokedRepo,
            accessTokenProvider = { "tok" },
            deviceIdProvider = { "dev-revoked" },
            userIdProvider = { "user-1" },
        )
        revokedState.primeFromCache()
        assertNotNull(revokedState.snapshot)
        revokedState.refresh()
        assertNull(revokedState.snapshot)
        assertFalse(revokedState.stale)
        assertNotNull(revokedState.error)
        assertNull(revokedStore.read("user-1", "dev-revoked"))
    }

    @Test
    fun `unverified session never exposes cache even when accessToken is present`() = runBlocking {
        val backing = InMemoryKeyValueBacking()
        val cache = RankSnapshotCache(backing)
        val snap = RankSnapshotParser.parse(validPayload(seasonXp = 700, lifetimeXp = 1200))
        cache.write("user-1", "dev-1", snap, validPayload(seasonXp = 700, lifetimeXp = 1200), 1_700_000_000_000L)

        val repo = RankRepository(
            transport = FakeTransport { _, _ -> throw IOException("offline") },
            store = cache,
            baseUrl = "https://focusgate.example",
        )
        val state = RankSummaryState(
            repository = repo,
            accessTokenProvider = { "stale-token" },
            deviceIdProvider = { "dev-1" },
            userIdProvider = { "user-1" },
            sessionVerifiedProvider = { false },
        )

        state.primeFromCache()
        assertNull(state.snapshot)

        state.refresh()
        assertNull(state.snapshot)
        assertFalse(state.stale)
    }

    @Test
    fun `401 clears UI immediately and refreshes once when same userId is verified`() = runBlocking {
        val backing = InMemoryKeyValueBacking()
        val cache = RankSnapshotCache(backing)
        var verified = true
        val repo = RankRepository(
            transport = FakeTransport { _, headers ->
                if (headers["Authorization"] == "Bearer expired") {
                    RankHttpResponse(401, """{"error":"expired"}""")
                } else {
                    RankHttpResponse(200, validPayload(seasonXp = 820, lifetimeXp = 1500))
                }
            },
            store = cache,
            baseUrl = "https://focusgate.example",
            nowMs = { 1_700_000_500_000L },
            sessionRefresher = { RankRefreshedSession(accessToken = "fresh-tok", userId = "user-1") },
            onSessionInvalidated = { verified = false },
            onSessionVerified = { verified = true },
        )

        val state = RankSummaryState(
            repository = repo,
            accessTokenProvider = { "expired" },
            deviceIdProvider = { "dev-1" },
            userIdProvider = { "user-1" },
            sessionVerifiedProvider = { verified },
        )
        state.refresh()
        assertEquals(820, state.snapshot?.seasonXp)
        assertTrue(verified)
        assertEquals(820, cache.read("user-1", "dev-1")?.snapshot?.seasonXp)

        // Mismatched userId during refresh must abort and never show cache
        val mismatchRepo = RankRepository(
            transport = FakeTransport { _, _ -> RankHttpResponse(401, """{"error":"expired"}""") },
            store = cache,
            baseUrl = "https://focusgate.example",
            sessionRefresher = { RankRefreshedSession(accessToken = "other-tok", userId = "user-2") },
            onSessionInvalidated = { verified = false },
        )
        val mismatchState = RankSummaryState(
            repository = mismatchRepo,
            accessTokenProvider = { "expired" },
            deviceIdProvider = { "dev-1" },
            userIdProvider = { "user-1" },
            sessionVerifiedProvider = { verified },
        )
        mismatchState.refresh()
        assertNull(mismatchState.snapshot)
        assertFalse(verified)
        assertEquals(com.focusgate.app.ui.rank.RankStatusKind.UNAUTHORIZED, mismatchState.statusKind)
    }

    @Test
    fun `403 revoked deletes cache for that userId and deviceId so restart never restores it`() = runBlocking {
        val backing = InMemoryKeyValueBacking()
        val cache = RankSnapshotCache(backing)
        val snap = RankSnapshotParser.parse(validPayload(seasonXp = 910, lifetimeXp = 1600))
        cache.write("user-1", "dev-revoked", snap, validPayload(seasonXp = 910, lifetimeXp = 1600), 1_700_000_000_000L)

        var verified = true
        val repo = RankRepository(
            transport = FakeTransport { _, _ -> RankHttpResponse(403, """{"error":"device_revoked"}""") },
            store = cache,
            baseUrl = "https://focusgate.example",
            onSessionInvalidated = { verified = false },
        )

        val state = RankSummaryState(
            repository = repo,
            accessTokenProvider = { "tok" },
            deviceIdProvider = { "dev-revoked" },
            userIdProvider = { "user-1" },
            sessionVerifiedProvider = { verified },
        )
        state.refresh()
        assertNull(state.snapshot)
        assertFalse(verified)
        assertEquals(com.focusgate.app.ui.rank.RankStatusKind.REVOKED, state.statusKind)
        assertNull(cache.read("user-1", "dev-revoked"))

        // Simulated restart offline -> revoked snapshot never returns
        val offlineRepo = RankRepository(
            transport = FakeTransport { _, _ -> throw IOException("offline") },
            store = cache,
            baseUrl = "https://focusgate.example",
        )
        val restartedState = RankSummaryState(
            repository = offlineRepo,
            accessTokenProvider = { "tok" },
            deviceIdProvider = { "dev-revoked" },
            userIdProvider = { "user-1" },
            sessionVerifiedProvider = { verified },
        )
        restartedState.primeFromCache()
        restartedState.refresh()
        assertNull(restartedState.snapshot)
    }

    @Test
    fun `RankSnapshotCache isolates by userId and deviceId and clears legacy or conditional entries safely`() {
        val backing = InMemoryKeyValueBacking()
        val cache = RankSnapshotCache(backing)
        val snapA = RankSnapshotParser.parse(validPayload(seasonXp = 640, lifetimeXp = 1200))
        val snapB = RankSnapshotParser.parse(validPayload(seasonXp = 150, lifetimeXp = 300))

        // Legacy un-enveloped cache without userId/deviceId is discarded
        backing.putLegacyUnenveloped(validPayload(seasonXp = 640, lifetimeXp = 1200), 1_700_000_000_000L)
        assertNull(cache.read("user-A", "dev-A1"))

        // Account A cache cannot be read by Account B or another device
        cache.write("user-A", "dev-A1", snapA, validPayload(seasonXp = 640, lifetimeXp = 1200), 1_700_000_000_000L)
        assertEquals(640, cache.read("user-A", "dev-A1")?.snapshot?.seasonXp)
        assertNull(cache.read("user-B", "dev-A1"))
        assertNull(cache.read("user-A", "dev-A2"))
        assertNull(cache.read(null, "dev-A1"))

        // Account B signs in and caches; conditional clear for old (user-A, dev-A1) must NOT wipe user-B
        cache.write("user-B", "dev-B1", snapB, validPayload(seasonXp = 150, lifetimeXp = 300), 1_700_000_100_000L)
        assertFalse(cache.clearIfMatches("user-A", "dev-A1"))
        assertEquals(150, cache.read("user-B", "dev-B1")?.snapshot?.seasonXp)
        assertTrue(cache.clearIfMatches("user-B", "dev-B1"))
        assertNull(cache.read("user-B", "dev-B1"))
    }

    @Test
    fun `clear discards in-flight slow refresh result after sign-out`() = runBlocking {
        val backing = InMemoryKeyValueBacking()
        val cache = RankSnapshotCache(backing)
        val started = CountDownLatch(1)
        val release = CountDownLatch(1)

        val repo = RankRepository(
            transport = FakeTransport { _, _ ->
                started.countDown()
                release.await(2, TimeUnit.SECONDS)
                RankHttpResponse(200, validPayload(seasonXp = 640, lifetimeXp = 1200))
            },
            store = cache,
            baseUrl = "https://focusgate.example",
        )
        val state = RankSummaryState(
            repository = repo,
            accessTokenProvider = { "tok" },
            deviceIdProvider = { "dev-1" },
            userIdProvider = { "user-1" },
        )

        val job = thread {
            runBlocking { state.refresh() }
        }
        assertTrue(started.await(2, TimeUnit.SECONDS))
        state.clear()
        release.countDown()
        job.join(2_000)

        assertNull(state.snapshot)
        assertEquals(com.focusgate.app.ui.rank.RankStatusKind.NONE, state.statusKind)
    }

    @Test
    fun `strict ISO-8601 timestamp validation rejects date-only, missing timezone, nonexistent dates, and empty`() {
        assertTrue(RankSnapshotParser.isValidIsoTimestamp("2026-12-05T08:00:00.000Z"))
        assertTrue(RankSnapshotParser.isValidIsoTimestamp("2026-12-05T15:00:00+07:00"))
        assertTrue(RankSnapshotParser.isValidIsoTimestamp("2026-12-05T14:32:38.917+00:00"))
        assertTrue(RankSnapshotParser.isValidIsoTimestamp("2024-02-29T08:00:00Z"))

        assertFalse(RankSnapshotParser.isValidIsoTimestamp("2026-12-05"))
        assertFalse(RankSnapshotParser.isValidIsoTimestamp("2026-12-05T08:00:00"))
        assertFalse(RankSnapshotParser.isValidIsoTimestamp("2026-02-30T08:00:00Z"))
        assertFalse(RankSnapshotParser.isValidIsoTimestamp("2026-02-29T08:00:00Z"))
        assertFalse(RankSnapshotParser.isValidIsoTimestamp("not-a-timestamp"))
        assertFalse(RankSnapshotParser.isValidIsoTimestamp(""))
        assertFalse(RankSnapshotParser.isValidIsoTimestamp("2026-12-05T08:00:00+20:00"))
    }

    @Test
    fun `shared fixtures match TypeScript and Windows contract validation`() {
        var dir: File? = File(".").canonicalFile
        var fixtureFile: File? = null
        while (dir != null) {
            val candidate = File(dir, "packages/shared-contracts/fixtures/rank-client-fixtures.json")
            if (candidate.exists()) {
                fixtureFile = candidate
                break
            }
            dir = dir.parentFile
        }
        assertNotNull("Could not locate shared rank-client-fixtures.json", fixtureFile)

        val root = RemotePolicySync.parseJsonObject(fixtureFile!!.readText())
        @Suppress("UNCHECKED_CAST")
        val fixtures = root["fixtures"] as List<Map<String, Any?>>
        assertTrue(fixtures.size >= 30)

        for (entry in fixtures) {
            val name = entry["name"] as String
            val expectedValid = entry["valid"] as Boolean
            val payloadJson = encodeJson(entry["payload"])
            var actualValid = true
            try {
                RankSnapshotParser.parse(payloadJson)
            } catch (_: RankContractException) {
                actualValid = false
            }
            assertEquals("Fixture '$name' validation mismatch", expectedValid, actualValid)
        }
    }

    private fun encodeJson(value: Any?): String = when (value) {
        null -> "null"
        is Boolean, is Number -> value.toString()
        is String -> buildString {
            append('"')
            for (ch in value) {
                when (ch) {
                    '"' -> append("\\\"")
                    '\\' -> append("\\\\")
                    '\n' -> append("\\n")
                    '\r' -> append("\\r")
                    '\t' -> append("\\t")
                    else -> append(ch)
                }
            }
            append('"')
        }
        is Map<*, *> -> value.entries.joinToString(",", "{", "}") { (k, v) ->
            "${encodeJson(k.toString())}:${encodeJson(v)}"
        }
        is List<*> -> value.joinToString(",", "[", "]") { encodeJson(it) }
        else -> encodeJson(value.toString())
    }
}
