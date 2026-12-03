package org.glucorag.inference

import org.glucorag.shared.*
import java.time.ZoneId

fun AlertMemories.toWire() = ComputeMemory(hypo.active, hypo.lastRaised, hyper.active, hyper.lastRaised)
fun ComputeMemory.toMemories() = AlertMemories(AlertMemory(hypoActive, hypoRaised), AlertMemory(hyperActive, hyperRaised))
fun LocalAlert.toWire() = ComputeAlert(type, severity, at, couldReachMgdl, t0)
fun ComputeAlert.toLocal() = LocalAlert(type, severity, at, mgdl, t0)

/** An isolated calculation: no personal database, upload queue, or notification side effects. */
fun remoteCycle(request: ComputeRequest, engine: ForecastEngine, identity: String, nowMs: Long): ComputeReply {
    fun reply(error: String) = ComputeReply(session = request.session, generation = request.generation,
        revision = request.revision, requestId = request.requestId, model = identity, error = error)
    if (request.model != identity) return reply("Model mismatch; update both apps")
    val result = Forecaster(engine, ZoneId.of(request.zone)).cycle(request.readings, request.readings.firstOrNull()?.t,
        request.readings.lastOrNull(), request.profile, request.unit, request.memory.toMemories(), nowMs)
    if (result.snapshot.forecast == null) return reply("Phone could not produce a forecast")
    return ComputeReply(session = request.session, generation = request.generation, revision = request.revision,
        requestId = request.requestId, model = identity, snapshot = result.snapshot.copy(simulated = true, compute = "Phone"),
        memory = result.memory.toWire(), alerts = result.alerts.map { it.toWire() })
}
