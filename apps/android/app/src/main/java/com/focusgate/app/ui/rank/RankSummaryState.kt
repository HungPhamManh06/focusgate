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
import com.focusgate.app.rank.RankLoadResult
import com.focusgate.app.rank.RankRepository
import com.focusgate.app.rank.RankSnapshot
import com.focusgate.app.rank.RankSnapshotCache
import com.focusgate.app.rank.RankFreshness
import com.focusgate.app.util.AgentPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Holds the Rank card state for the home screen (Phase 8).
 *
 * Deliberately separate from the usage-monitoring service and from the policy
 * refresh loop: Rank is loaded when the card first appears, when the app returns
 * to the foreground provider (`onResumeRefresh`), on an explicit tap, and never
 * on a timer. One snapshot is kept in memory, the last valid one on disk.
 */
@Stable
class RankSummaryState(
    private val repository: RankRepository,
    private val accessTokenProvider: () -> String?,
    private val deviceIdProvider: () -> String?,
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
    var refreshCount by mutableIntStateOf(0)
        private set

    fun lastSyncLabel(): String? =
        if (fetchedAtMs > 0L) RankFreshness.lastSyncLabel(fetchedAtMs) else null

    /** Shows the cached snapshot immediately, flagged stale when it is old. */
    fun primeFromCache() {
        val cached = repository.cached() ?: return
        snapshot = cached.snapshot
        fetchedAtMs = cached.fetchedAtMs
        stale = RankFreshness.isStale(cached.fetchedAtMs)
    }

    /** Resets in-memory Rank state when signing out. */
    fun clear() {
        snapshot = null
        fetchedAtMs = 0L
        stale = false
        error = null
        loading = false
    }

    /**
     * Fetches once. Never throws: every failure becomes an `error` string while
     * the previous snapshot (if any) stays on screen as stale data.
     */
    suspend fun refresh() {
        if (loading) return
        loading = true
        try {
            val result = withContext(Dispatchers.IO) {
                repository.load(accessTokenProvider(), deviceIdProvider())
            }
            when (result) {
                is RankLoadResult.Fresh -> {
                    snapshot = result.snapshot
                    fetchedAtMs = result.fetchedAtMs
                    stale = false
                    error = null
                }

                is RankLoadResult.Unauthorized -> {
                    snapshot = null
                    fetchedAtMs = 0L
                    stale = false
                    error = result.message
                }

                is RankLoadResult.Revoked -> {
                    snapshot = null
                    fetchedAtMs = 0L
                    stale = false
                    error = result.message
                }

                is RankLoadResult.Failed -> {
                    error = result.message
                    if (snapshot != null) {
                        stale = true
                    }
                }
            }
            refreshCount += 1
        } finally {
            loading = false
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
            ),
            accessTokenProvider = { AgentPreferences.getAccessToken(appContext) },
            deviceIdProvider = { AgentPreferences.getDeviceId(appContext) },
        )
    }
}
