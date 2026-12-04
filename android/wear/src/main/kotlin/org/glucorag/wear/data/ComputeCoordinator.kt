package org.glucorag.wear.data

import android.content.Context
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import org.glucorag.inference.*
import org.glucorag.shared.*
import org.glucorag.wear.forecast.WatchForecast
import org.glucorag.wear.forecast.WatchNotifications
import org.glucorag.wear.source.WatchSimulation
import java.time.ZoneId
import java.util.UUID

/** All watch mutations, including acknowledgement commits, share this serialization boundary. */
object ComputeCoordinator {
    private val mutex = Mutex()

    suspend fun configure(context: Context, profile: ForecastProfile, unit: GlucoseUnit) = mutate(context) { s ->
        s.configure(profile, unit)
    }
    suspend fun start(context: Context) = mutate(context) { it.startSimulation(System.currentTimeMillis()) }
    suspend fun stop(context: Context) = mutate(context) { it.stopSimulation() }
    suspend fun companion(context: Context) = mutate(context) { it.selectCompanion() }
    suspend fun watch(context: Context) = mutate(context) { it.chooseWatch() }
    suspend fun phone(context: Context) = mutate(context) { it.choosePhone() }

    private suspend fun mutate(context: Context, change: (WatchRuntime) -> WatchRuntime) {
        mutex.withLock {
            val store = WatchRuntimeStore(context)
            val state = change(store.current())
            store.save(state)
            if (!state.running || state.source != WatchSource.SIMULATION) WatchNotifications.clear(context)
        }
        refresh(context)
    }

    suspend fun refresh(context: Context, nowMs: Long = System.currentTimeMillis()) = withContext(Dispatchers.Default) {
        mutex.withLock {
        val app = context.applicationContext
        val store = WatchRuntimeStore(app)
        var state = WatchSimulation.advance(store.current(), nowMs)
        val acknowledged = AcknowledgementStore(app).acknowledged.first()
        if (state.source != WatchSource.SIMULATION) {
            store.save(state)
            WatchForecast.schedule(app, state)
            SnapshotSync.refresh(app)
            return@withLock
        }
        if (!state.running || state.profile == null || !acknowledged) {
            val reason = if (!state.running) "simulation_stopped" else "watch_setup"
            state = state.copy(snapshot = emptySnapshot(state, reason, nowMs), requestId = null, requestNode = null)
            store.save(state)
            WatchNotifications.clear(app)
            WatchForecast.schedule(app, state)
            SnapshotSync.refresh(app)
            return@withLock
        }
        try {
            val model = BundledModel.get(app)
            if (state.activeMode == ComputeMode.WATCH && state.computedRevision != state.revision) {
                val result = Forecaster(model.engine, ZoneId.systemDefault()).cycle(state.history, state.history.firstOrNull()?.t,
                    state.history.lastOrNull(), state.profile, state.unit, state.memory, nowMs)
                state = state.copy(snapshot = result.snapshot.copy(simulated = true, compute = "Watch"),
                    memory = result.memory, computedRevision = state.revision)
                // Persist before delivery: never re-alert the same event after restart or handoff.
                store.save(state)
                WatchNotifications.deliver(app, state, result.alerts, acknowledged, nowMs)
            }
            if (state.requestId != null && nowMs - state.requestedAt >= WatchRuntime.REQUEST_TIMEOUT_MS) {
                state = state.unavailable("Phone unavailable")
            }
            if (state.desiredMode == ComputeMode.PHONE && state.requestId == null &&
                (state.activeMode != ComputeMode.PHONE || state.computedRevision != state.revision || state.message != null)) {
                val node = withTimeout(5_000) { Wearable.getNodeClient(app).connectedNodes.await() }.firstOrNull()
                if (node == null) {
                    state = state.unavailable("Phone not connected")
                } else {
                    state = state.copy(requestId = UUID.randomUUID().toString(), requestNode = node.id, requestedAt = nowMs,
                        message = if (state.activeMode == ComputeMode.WATCH) "Waiting for phone; Watch still computes" else "Waiting for phone")
                    val request = ComputeRequest(session = state.session, generation = state.generation, revision = state.revision,
                        requestId = state.requestId!!, model = model.identity, profile = state.profile!!, unit = state.unit,
                        zone = ZoneId.systemDefault().id, readings = state.history, memory = state.memory.toWire(), sentAt = nowMs)
                    store.save(state)
                    WatchForecast.schedule(app, state)
                    withTimeout(5_000) { Wearable.getMessageClient(app).sendMessage(node.id, ComputeProtocol.REQUEST_PATH, ComputeProtocol.encode(request)).await() }
                }
            }
        } catch (_: TimeoutCancellationException) {
            state = state.unavailable("Phone timed out")
        } catch (e: CancellationException) {
            // Cancellation from WorkManager must not be swallowed; persisted request is recovered next wake.
            throw e
        } catch (_: Exception) {
            state = if (state.desiredMode == ComputeMode.PHONE) state.unavailable("Phone compute unavailable") else
                state.copy(message = "Watch inference unavailable", snapshot = emptySnapshot(state, "watch_error", nowMs))
        }
        store.save(state)
        WatchForecast.schedule(app, state)
        SnapshotSync.refresh(app)
    }
    }

    suspend fun receive(context: Context, bytes: ByteArray, node: String, nowMs: Long = System.currentTimeMillis()) = mutex.withLock {
        val reply = ComputeProtocol.reply(bytes) ?: return@withLock
        val store = WatchRuntimeStore(context)
        val state = store.current()
        val model = try { BundledModel.get(context).identity } catch (_: Exception) { return@withLock }
        if (!state.accepts(reply, node, model, nowMs)) return@withLock
        val acknowledged = AcknowledgementStore(context).acknowledged.first()
        if (!acknowledged) return@withLock
        val error = reply.error
        val next = if (error != null) state.unavailable(error) else state.accept(reply).copy(memory = reply.memory.toMemories())
        store.save(next)
        if (error == null) WatchNotifications.deliver(context, next, reply.alerts.map { it.toLocal() }, acknowledged, nowMs)
        WatchForecast.schedule(context, next)
        SnapshotSync.refresh(context)
    }

    suspend fun expire(context: Context, nowMs: Long) = mutex.withLock {
        val store = WatchRuntimeStore(context)
        val state = store.current()
        if (state.requestId != null && nowMs - state.requestedAt >= WatchRuntime.REQUEST_TIMEOUT_MS) {
            store.save(state.unavailable("Phone unavailable"))
            SnapshotSync.refresh(context)
        }
    }

    private fun emptySnapshot(state: WatchRuntime, reason: String, nowMs: Long) = Snapshot(
        SnapshotCodec.VERSION, state.unit, state.history.lastOrNull()?.let { Now(it.t, it.mgdl, it.ratePerMin, it.from) },
        state.history.takeLast(37).map { listOf(it.t.toDouble(), it.mgdl) }, null, null, Server(reason, nowMs), nowMs,
        simulated = true, compute = state.activeMode.name.lowercase().replaceFirstChar { it.uppercase() })
}
