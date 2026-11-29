package org.glucorag.wear.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json

private val Context.watchRuntimeDataStore by preferencesDataStore(name = "watch-runtime")

/** One record atomically persists source, generation, history, result and alert memory. */
class WatchRuntimeStore(context: Context) {
    private val store = context.applicationContext.watchRuntimeDataStore
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    val flow = store.data.map { prefs -> prefs[KEY]?.let { json.decodeFromString(WatchRuntime.serializer(), it) } ?: WatchRuntime() }
        .distinctUntilChanged()
    suspend fun current(): WatchRuntime = flow.first()
    internal suspend fun save(state: WatchRuntime) {
        store.edit { it[KEY] = json.encodeToString(WatchRuntime.serializer(), state) }
    }
    private companion object { val KEY = stringPreferencesKey("runtime") }
}
