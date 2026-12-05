package com.focusgate.app.rank

import android.content.Context

/**
 * Last-valid Rank snapshot store (Phase 8).
 *
 * Only a payload that already passed [RankSnapshotParser] is written here, and
 * only the raw JSON plus its fetch timestamp — never a computed tier, XP or
 * progress value. While offline the card shows this snapshot with a stale
 * indicator and the last sync time, so stale data is never presented as live.
 *
 * Rank state is kept out of the usage queue and out of policy synchronisation:
 * this cache is read and written only by the Rank card.
 */
class RankSnapshotCache(context: Context) : RankSnapshotStore {

    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun read(): StoredRankSnapshot? {
        val raw = prefs.getString(KEY_SNAPSHOT_JSON, null) ?: return null
        val fetchedAt = prefs.getLong(KEY_FETCHED_AT_MS, 0L)
        if (fetchedAt <= 0L) return null
        val snapshot = try {
            RankSnapshotParser.parse(raw)
        } catch (error: RankContractException) {
            // A cache written by an older contract version is discarded rather
            // than rendered with missing fields.
            clear()
            return null
        }
        return StoredRankSnapshot(snapshot, fetchedAt)
    }

    override fun write(snapshot: RankSnapshot, rawJson: String, fetchedAtMs: Long) {
        prefs.edit()
            .putString(KEY_SNAPSHOT_JSON, rawJson)
            .putLong(KEY_FETCHED_AT_MS, fetchedAtMs)
            .apply()
    }

    fun clear() {
        prefs.edit().remove(KEY_SNAPSHOT_JSON).remove(KEY_FETCHED_AT_MS).apply()
    }

    private companion object {
        const val PREFS_NAME = "focusgate_rank"
        const val KEY_SNAPSHOT_JSON = "rank_snapshot_json"
        const val KEY_FETCHED_AT_MS = "rank_snapshot_fetched_at"
    }
}
