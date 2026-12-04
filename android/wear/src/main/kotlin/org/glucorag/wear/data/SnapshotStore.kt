package org.glucorag.wear.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.combine
import org.glucorag.shared.GlucoseUnit
import org.glucorag.shared.Server
import org.glucorag.shared.Snapshot
import org.glucorag.shared.SnapshotCodec

private val Context.snapshotDataStore: DataStore<Preferences> by preferencesDataStore(name = "snapshot")

/** Companion bytes are retained separately; active surfaces select the watch-owned source. */
class SnapshotStore(context: Context) {
    private val store = context.applicationContext.snapshotDataStore

    private val companionFlow: Flow<Snapshot?> = store.data
        .map { it[KEY] }
        .distinctUntilChanged()
        .map { json -> json?.let { SnapshotCodec.decode(it.encodeToByteArray()) } }

    val flow: Flow<Snapshot?> = combine(companionFlow, WatchRuntimeStore(context).flow) { companion, runtime ->
        if (runtime.source == WatchSource.COMPANION) companion else runtime.snapshot ?: Snapshot(
            SnapshotCodec.VERSION, runtime.unit, null, emptyList(), null, null,
            Server(if (runtime.running) "watch_setup" else "simulation_stopped", 0), 0, simulated = true)
    }.distinctUntilChanged()

    suspend fun latest(): Snapshot? = flow.first()

    /**
     * Decodes [bytes] and persists them only if the snapshot is newer (`written`) than the stored
     * one. Returns the saved snapshot, or null when the bytes are invalid or not newer.
     */
    suspend fun save(bytes: ByteArray): Snapshot? {
        val snapshot = SnapshotCodec.decode(bytes) ?: return null
        var saved = false
        store.edit { prefs ->
            val current = prefs[KEY]?.let { SnapshotCodec.decode(it.encodeToByteArray()) }
            if (current == null || snapshot.written > current.written) {
                prefs[KEY] = bytes.decodeToString()
                saved = true
            }
        }
        return if (saved) snapshot else null
    }

    private companion object {
        val KEY = stringPreferencesKey("snapshot_json")
    }
}
