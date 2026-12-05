package com.focusgate.app.ui.rank

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.focusgate.app.rank.HttpRankTransport
import com.focusgate.app.rank.RankFreshness
import com.focusgate.app.rank.RankLoadResult
import com.focusgate.app.rank.RankRepository
import com.focusgate.app.rank.RankSnapshot
import com.focusgate.app.rank.RankSnapshotCache
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

enum class RankStatusKind {
    NONE,
    FRESH,
    UNAUTHORIZED,
    REVOKED,
    FAILED,
}

/**
 * Holds the Rank card state for the home screen (Phase 8/9).
 *
 * Deliberately separate from the usage-monitoring service and from the policy
 * refresh loop: Rank is loaded when the card first appears, when the app returns
 * to the foreground (`onResumeRefresh`), on an explicit tap, and never on a timer.
 * Cached snapshots are exposed ONLY after session & identity verification.
 */
@Stable
class RankSummaryState(
    private val repository: RankRepository,
    private val accessTokenProvider: () -> String?,
    private val deviceIdProvider: () -> String?,
    private val userIdProvider: () -> String? = { null },
    private val sessionVerifiedProvider: () -> Boolean = { true },
) {
    var snapshot by mutableStateOf<RankSnapshot?>(null)
        private set
    var fetchedAtMs by mutableLongStateOf(0L)
        private set
    var loading by mutableStateOf(false)
        private set
    var stale by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var statusKind by mutableStateOf(RankStatusKind.NONE)
        private set
    var refreshCount by mutableIntStateOf(0)
        private set

    private var requestGeneration: Long = 0L

    fun lastSyncLabel(): String? =
        if (fetchedAtMs > 0L) RankFreshness.lastSyncLabel(fetchedAtMs) else null

    /**
     * Loads a cached snapshot ONLY when session & `(userId, deviceId)` identity
     * are already verified (never solely because `accessToken != null`).
     */
    fun primeFromCache() {
        val token = accessTokenProvider()
        val userId = userIdProvider()
        val deviceId = deviceIdProvider()
        if (token.isNullOrBlank() ||
            userId.isNullOrBlank() ||
            deviceId.isNullOrBlank() ||
            !sessionVerifiedProvider()
        ) {
            return
        }
        val cached = repository.cached(userId, deviceId) ?: return
        snapshot = cached.snapshot
        fetchedAtMs = cached.fetchedAtMs
        stale = RankFreshness.isStale(cached.fetchedAtMs)
    }

    /** Resets in-memory Rank state and invalidates any in-flight refresh on sign-out/switch. */
    fun clear() {
        requestGeneration += 1L
        snapshot = null
        fetchedAtMs = 0L
        stale = false
        error = null
        statusKind = RankStatusKind.NONE
        loading = false
    }

    /**
     * Fetches once with an immutable identity snapshot and generation guard.
     * Never throws: failures never emit fake zero XP.
     */
    suspend fun refresh() {
        val myGen = ++requestGeneration
        val token = accessTokenProvider()
        val userId = userIdProvider()
        val deviceId = deviceIdProvider()

        loading = true
        try {
            val result = withContext(Dispatchers.IO) {
                repository.load(token, deviceId, userId)
            }
            if (myGen != requestGeneration) {
                return
            }

            when (result) {
                is RankLoadResult.Fresh -> {
                    snapshot = result.snapshot
                    fetchedAtMs = result.fetchedAtMs
                    stale = false
                    error = null
                    statusKind = RankStatusKind.FRESH
                }

                is RankLoadResult.Unauthorized -> {
                    snapshot = null
                    fetchedAtMs = 0L
                    stale = false
                    error = result.message
                    statusKind = RankStatusKind.UNAUTHORIZED
                }

                is RankLoadResult.Revoked -> {
                    snapshot = null
                    fetchedAtMs = 0L
                    stale = false
                    error = result.message
                    statusKind = RankStatusKind.REVOKED
                }

                is RankLoadResult.Failed -> {
                    error = result.message
                    statusKind = RankStatusKind.FAILED
                    val canShowVerifiedCache =
                        sessionVerifiedProvider() &&
                            !token.isNullOrBlank() &&
                            !userId.isNullOrBlank() &&
                            !deviceId.isNullOrBlank()
                    if (canShowVerifiedCache) {
                        if (snapshot == null) {
                            val cached = withContext(Dispatchers.IO) {
                                repository.cached(userId, deviceId)
                            }
                            if (myGen != requestGeneration) return
                            if (cached != null) {
                                snapshot = cached.snapshot
                                fetchedAtMs = cached.fetchedAtMs
                                stale = true
                            }
                        } else {
                            stale = true
                        }
                    } else {
                        snapshot = null
                        fetchedAtMs = 0L
                        stale = false
                    }
                }
            }
            refreshCount += 1
        } finally {
            if (myGen == requestGeneration) {
                loading = false
            }
        }
    }
}

@Composable
fun rememberRankSummaryState(context: Context): RankSummaryState {
    val appContext = context.applicationContext
    return remember(appContext) {
        RankSummaryState(
            repository = RankRepository(
                transport = HttpRankTransport,
                store = RankSnapshotCache(appContext),
                baseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                sessionRefresher = { PlanSyncManager.refreshRankAuthSession(appContext) },
                onSessionInvalidated = {
                    AgentPreferences.setRankSessionVerified(appContext, false)
                },
                onSessionVerified = { verifiedUserId ->
                    if (!verifiedUserId.isNullOrBlank()) {
                        AgentPreferences.setUserId(appContext, verifiedUserId)
                    }
                    AgentPreferences.setRankSessionVerified(appContext, true)
                },
            ),
            accessTokenProvider = { AgentPreferences.getAccessToken(appContext) },
            deviceIdProvider = { AgentPreferences.getDeviceId(appContext) },
            userIdProvider = { AgentPreferences.getUserId(appContext) },
            sessionVerifiedProvider = {
                AgentPreferences.isRankSessionVerified(appContext) &&
                    !AgentPreferences.getUserId(appContext).isNullOrBlank()
            },
        )
    }
}
