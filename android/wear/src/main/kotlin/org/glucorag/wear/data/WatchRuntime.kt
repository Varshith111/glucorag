package org.glucorag.wear.data

import kotlinx.serialization.Serializable
import org.glucorag.inference.AlertMemories
import org.glucorag.shared.*
import org.glucorag.wear.source.WatchSimulation
import java.util.UUID

@Serializable enum class WatchSource { COMPANION, SIMULATION }
@Serializable enum class ComputeMode { WATCH, PHONE }

/** The complete watch-owned transaction. Companion snapshots live in a separate store. */
@Serializable
data class WatchRuntime(
    val session: String = UUID.randomUUID().toString(),
    val source: WatchSource = WatchSource.COMPANION,
    val profile: ForecastProfile? = null,
    val unit: GlucoseUnit = GlucoseUnit.MG_DL,
    val activeMode: ComputeMode = ComputeMode.WATCH,
    val desiredMode: ComputeMode = ComputeMode.WATCH,
    val generation: Long = 0,
    val revision: Long = 0,
    val running: Boolean = false,
    val simulationStart: Long = 0,
    val history: List<CgmReading> = emptyList(),
    val memory: AlertMemories = AlertMemories(),
    val snapshot: Snapshot? = null,
    val requestId: String? = null,
    val requestNode: String? = null,
    val requestedAt: Long = 0,
    val computedRevision: Long = -1,
    val message: String? = null,
) {
    fun configure(profile: ForecastProfile, unit: GlucoseUnit): WatchRuntime {
        require(profile.valid())
        if (this.profile == profile && this.unit == unit) return this
        return copy(profile = profile, unit = unit, revision = revision + 1, generation = generation + 1,
            requestId = null, requestNode = null, computedRevision = -1,
            snapshot = snapshot?.copy(unit = unit, forecast = null, risk = null))
    }

    fun startSimulation(nowMs: Long): WatchRuntime {
        if (source == WatchSource.SIMULATION && running) return this
        val start = Math.floorDiv(nowMs, WatchSimulation.STEP_MS) * WatchSimulation.STEP_MS
        return copy(source = WatchSource.SIMULATION, running = true, simulationStart = start,
            generation = generation + 1, revision = revision + 1, history = WatchSimulation.seed(start),
            requestId = null, requestNode = null, snapshot = null, memory = AlertMemories(), computedRevision = -1,
            activeMode = ComputeMode.WATCH, desiredMode = ComputeMode.WATCH, message = null)
    }

    fun stopSimulation(): WatchRuntime = if (!running) this else copy(running = false, generation = generation + 1,
        requestId = null, requestNode = null, message = "Simulation stopped", snapshot = snapshot?.copy(forecast = null, risk = null,
            server = Server("simulation_stopped", snapshot.written)))

    fun selectCompanion(): WatchRuntime = stopSimulation().copy(source = WatchSource.COMPANION,
        activeMode = ComputeMode.WATCH, desiredMode = ComputeMode.WATCH, message = null)

    fun choosePhone(): WatchRuntime = if (source != WatchSource.SIMULATION || !running || profile == null ||
        (desiredMode == ComputeMode.PHONE && (requestId != null || (activeMode == ComputeMode.PHONE && message == null)))) this else
        copy(desiredMode = ComputeMode.PHONE, generation = generation + 1, requestId = null, requestNode = null,
            message = if (activeMode == ComputeMode.WATCH) "Waiting for phone; Watch still computes" else "Waiting for phone")

    fun chooseWatch(): WatchRuntime = if (activeMode == ComputeMode.WATCH && desiredMode == ComputeMode.WATCH) this else
        copy(activeMode = ComputeMode.WATCH, desiredMode = ComputeMode.WATCH,
            generation = generation + 1, requestId = null, requestNode = null, computedRevision = -1, message = null)

    fun unavailable(reason: String): WatchRuntime = copy(requestId = null, requestNode = null,
        message = if (activeMode == ComputeMode.WATCH) "$reason; Watch still computes" else "$reason. Switch to Watch to compute locally",
        snapshot = if (activeMode == ComputeMode.PHONE) snapshot?.copy(forecast = null, risk = null,
            server = Server("phone_unavailable", snapshot.written)) else snapshot)

    fun accepts(reply: ComputeReply, node: String, model: String, nowMs: Long): Boolean {
        val result = reply.snapshot
        val latest = history.lastOrNull()
        return source == WatchSource.SIMULATION && running && profile != null && desiredMode == ComputeMode.PHONE &&
            reply.v == ComputeProtocol.VERSION && reply.session == session && reply.generation == generation &&
            reply.revision == revision && reply.requestId == requestId && node == requestNode &&
            nowMs - requestedAt in 0 until REQUEST_TIMEOUT_MS &&
            (reply.error != null || (reply.model == model && result?.simulated == true && result.unit == unit &&
                latest != null && result.now?.t == latest.t && result.forecast?.t0 == latest.t &&
                nowMs - latest.t in 0 until FRESH_MS))
    }

    fun accept(reply: ComputeReply): WatchRuntime = copy(activeMode = ComputeMode.PHONE, snapshot = reply.snapshot?.copy(compute = "Phone"),
        requestId = null, requestNode = null, computedRevision = revision, message = null)

    fun mayNotify(acknowledged: Boolean, permitted: Boolean, t0: Long, nowMs: Long): Boolean =
        acknowledged && permitted && source == WatchSource.SIMULATION && running && profile != null && nowMs - t0 in 0 until FRESH_MS

    companion object { const val REQUEST_TIMEOUT_MS = 30_000L }
}
