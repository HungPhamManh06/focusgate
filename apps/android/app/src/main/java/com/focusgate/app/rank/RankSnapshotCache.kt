package com.focusgate.app.rank

import android.content.Context

interface RankKeyValueBacking {
    fun getString(key: String): String?
    fun getLong(key: String): Long
    fun getInt(key: String): Int
    fun putSnapshot(
        userId: String,
        deviceId: String,
        contractVersion: Int,
        rawJson: String,
        fetchedAtMs: Long,
    )
    fun clear()
}

private class SharedPrefsRankKeyValueBacking(context: Context) : RankKeyValueBacking {
    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun getString(key: String): String? = prefs.getString(key, null)

    override fun getLong(key: String): Long = prefs.getLong(key, 0L)

    override fun getInt(key: String): Int = prefs.getInt(key, 0)

    override fun putSnapshot(
        userId: String,
        deviceId: String,
        contractVersion: Int,
        rawJson: String,
        fetchedAtMs: Long,
    ) {
        prefs.edit()
            .putString(KEY_USER_ID, userId)
            .putString(KEY_DEVICE_ID, deviceId)
            .putInt(KEY_CONTRACT_VERSION, contractVersion)
            .putString(KEY_SNAPSHOT_JSON, rawJson)
            .putLong(KEY_FETCHED_AT_MS, fetchedAtMs)
            .apply()
    }

    override fun clear() {
        prefs.edit()
            .remove(KEY_USER_ID)
            .remove(KEY_DEVICE_ID)
            .remove(KEY_CONTRACT_VERSION)
            .remove(KEY_SNAPSHOT_JSON)
            .remove(KEY_FETCHED_AT_MS)
            .apply()
    }

    companion object {
        const val PREFS_NAME = "focusgate_rank"
        const val KEY_USER_ID = "rank_snapshot_user_id"
        const val KEY_DEVICE_ID = "rank_snapshot_device_id"
        const val KEY_CONTRACT_VERSION = "rank_snapshot_contract_version"
        const val KEY_SNAPSHOT_JSON = "rank_snapshot_json"
        const val KEY_FETCHED_AT_MS = "rank_snapshot_fetched_at"
    }
}

/**
 * Last-valid Rank snapshot store scoped strictly to `(userId, deviceId)` (Phase 8/9).
 *
 * Only a payload that already passed [RankSnapshotParser] is written here,
 * alongside `userId`, `deviceId`, `contractVersion`, and `fetchedAtMs`. Missing
 * identity, account/device mismatch, legacy un-enveloped entries, or corrupt
 * payloads return `null` so cached Rank data never leaks across accounts or devices.
 */
class RankSnapshotCache(
    private val backing: RankKeyValueBacking,
) : RankSnapshotStore {

    constructor(context: Context) : this(SharedPrefsRankKeyValueBacking(context))

    @Synchronized
    override fun read(expectedUserId: String?, expectedDeviceId: String?): StoredRankSnapshot? {
        if (expectedUserId.isNullOrBlank() || expectedDeviceId.isNullOrBlank()) {
            return null
        }

        val storedUserId = backing.getString(KEY_USER_ID)
        val storedDeviceId = backing.getString(KEY_DEVICE_ID)
        val storedVersion = backing.getInt(KEY_CONTRACT_VERSION)
        val raw = backing.getString(KEY_SNAPSHOT_JSON)
        val fetchedAt = backing.getLong(KEY_FETCHED_AT_MS)

        if (storedUserId.isNullOrBlank() ||
            storedDeviceId.isNullOrBlank() ||
            raw.isNullOrBlank() ||
            fetchedAt <= 0L
        ) {
            if (!raw.isNullOrBlank() || fetchedAt > 0L) {
                // Discard legacy un-enveloped or incomplete cache entries.
                backing.clear()
            }
            return null
        }

        if (storedVersion != RankSnapshotParser.CONTRACT_VERSION) {
            backing.clear()
            return null
        }

        if (storedUserId != expectedUserId || storedDeviceId != expectedDeviceId) {
            return null
        }

        val snapshot = try {
            RankSnapshotParser.parse(raw)
        } catch (_: RankContractException) {
            backing.clear()
            return null
        }
        return StoredRankSnapshot(snapshot, fetchedAt)
    }

    @Synchronized
    override fun write(
        userId: String,
        deviceId: String,
        snapshot: RankSnapshot,
        rawJson: String,
        fetchedAtMs: Long,
    ) {
        require(userId.isNotBlank()) { "Authenticated userId is required to cache Rank." }
        require(deviceId.isNotBlank()) { "DeviceId is required to cache Rank." }
        RankSnapshotParser.parse(rawJson)
        backing.putSnapshot(
            userId = userId,
            deviceId = deviceId,
            contractVersion = snapshot.contractVersion,
            rawJson = rawJson,
            fetchedAtMs = fetchedAtMs,
        )
    }

    @Synchronized
    override fun clearIfMatches(expectedUserId: String?, expectedDeviceId: String?): Boolean {
        if (expectedUserId.isNullOrBlank() || expectedDeviceId.isNullOrBlank()) {
            return false
        }
        val storedUserId = backing.getString(KEY_USER_ID)
        val storedDeviceId = backing.getString(KEY_DEVICE_ID)
        if (storedUserId == expectedUserId && storedDeviceId == expectedDeviceId) {
            backing.clear()
            return true
        }
        return false
    }

    @Synchronized
    fun clear() {
        backing.clear()
    }

    companion object {
        const val KEY_USER_ID = SharedPrefsRankKeyValueBacking.KEY_USER_ID
        const val KEY_DEVICE_ID = SharedPrefsRankKeyValueBacking.KEY_DEVICE_ID
        const val KEY_CONTRACT_VERSION = SharedPrefsRankKeyValueBacking.KEY_CONTRACT_VERSION
        const val KEY_SNAPSHOT_JSON = SharedPrefsRankKeyValueBacking.KEY_SNAPSHOT_JSON
        const val KEY_FETCHED_AT_MS = SharedPrefsRankKeyValueBacking.KEY_FETCHED_AT_MS
    }
}
