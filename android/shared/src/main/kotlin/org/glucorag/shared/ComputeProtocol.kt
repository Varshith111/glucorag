package org.glucorag.shared

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.ZoneId

@Serializable
data class ComputeMemory(
    val hypoActive: Boolean = false, val hypoRaised: Long? = null,
    val hyperActive: Boolean = false, val hyperRaised: Long? = null,
)

@Serializable
data class ComputeAlert(val type: String, val severity: String, val at: Long, val mgdl: Double, val t0: Long)

@Serializable
data class ComputeRequest(
    val v: Int = ComputeProtocol.VERSION,
    val session: String, val generation: Long, val revision: Long, val requestId: String,
    val model: String, val profile: ForecastProfile, val unit: GlucoseUnit, val zone: String,
    val readings: List<CgmReading>, val memory: ComputeMemory, val sentAt: Long,
)

@Serializable
data class ComputeReply(
    val v: Int = ComputeProtocol.VERSION,
    val session: String, val generation: Long, val revision: Long, val requestId: String,
    val model: String, val snapshot: Snapshot? = null, val memory: ComputeMemory = ComputeMemory(),
    val alerts: List<ComputeAlert> = emptyList(), val error: String? = null,
)

/** MessageClient is directed to one connected node: queued DataItems cannot revive a stopped session. */
object ComputeProtocol {
    const val VERSION = 1
    const val REQUEST_PATH = "/glucorag/compute/v1/request"
    const val REPLY_PATH = "/glucorag/compute/v1/reply"
    const val MAX_BYTES = 64 * 1024
    const val MAX_READINGS = 49
    const val SOURCE = "watch-simulation"
    private val json = Json { ignoreUnknownKeys = false }

    fun encode(request: ComputeRequest): ByteArray = json.encodeToString(ComputeRequest.serializer(), request).encodeToByteArray()
    fun encode(reply: ComputeReply): ByteArray = json.encodeToString(ComputeReply.serializer(), reply).encodeToByteArray()

    fun request(bytes: ByteArray, nowMs: Long): ComputeRequest? = decode(bytes) {
        json.decodeFromString(ComputeRequest.serializer(), it).takeIf { r ->
            r.v == VERSION && validKey(r.session) && validKey(r.requestId) && r.generation >= 0 && r.revision >= 0 &&
                r.model.length in 1..128 && r.profile.valid() && r.sentAt in (nowMs - 120_000)..(nowMs + 120_000) &&
                r.readings.size in 1..MAX_READINGS && r.readings.zipWithNext().all { (a, b) -> a.t < b.t } &&
                r.readings.all { p -> p.t > 0 && p.t <= nowMs + 120_000 && p.mgdl.isFinite() && p.mgdl in 20.0..600.0 &&
                    (p.ratePerMin == null || p.ratePerMin.isFinite()) && p.from == SOURCE } &&
                validMemory(r.memory, r.readings.last().t) && runCatching { ZoneId.of(r.zone) }.isSuccess
        }
    }

    fun reply(bytes: ByteArray): ComputeReply? = decode(bytes) {
        json.decodeFromString(ComputeReply.serializer(), it).takeIf { r ->
            val forecast = r.snapshot?.forecast
            r.v == VERSION && validKey(r.session) && validKey(r.requestId) && r.generation >= 0 && r.revision >= 0 &&
                r.model.length in 1..128 && r.alerts.size <= 2 &&
                (if (r.error != null) r.error.isNotBlank() && r.error.length <= 256 && r.snapshot == null && r.alerts.isEmpty()
                else forecast != null && validSnapshot(r.snapshot) && validMemory(r.memory, forecast.t0) &&
                    (r.alerts.size < 2 || r.alerts[0].type != r.alerts[1].type) && r.alerts.all { a ->
                        a.t0 == forecast.t0 && validRisk(a.type, a.severity, a.at, a.mgdl, forecast)
                    })
        }
    }

    private fun validKey(value: String) = value.length in 1..80
    private fun validMemory(memory: ComputeMemory, t0: Long) =
        (memory.hypoRaised == null || memory.hypoRaised in 1..t0) &&
            (memory.hyperRaised == null || memory.hyperRaised in 1..t0)

    private fun validRisk(type: String, severity: String, at: Long, mgdl: Double?, forecast: Forecast) =
        (type == "hypo" || type == "hyper") && (severity == "low" || severity == "medium" || severity == "high") &&
            forecast.horizons.any { at == forecast.t0 + it * 60_000L } &&
            (mgdl == null || mgdl.isFinite() && mgdl in 20.0..600.0)

    private fun validSnapshot(s: Snapshot?): Boolean {
        if (s == null || s.v != SnapshotCodec.VERSION || !s.simulated || s.recent.size > MAX_READINGS) return false
        val now = s.now ?: return false
        if (now.t <= 0 || !now.mgdl.isFinite() || now.mgdl !in 20.0..600.0 || now.from != SOURCE ||
            now.rate?.isFinite() == false || s.written < now.t) return false
        if (s.recent.any { it.size != 2 || it.any { n -> !n.isFinite() } ||
                it[0] <= 0 || it[0] > now.t || it[1] !in 20.0..600.0 } ||
            (1 until s.recent.size).any { s.recent[it - 1][0] >= s.recent[it][0] }) return false
        val f = s.forecast ?: return false
        if (f.t0 != now.t || f.horizons.isEmpty() || f.horizons.size > 24 ||
            f.horizons.any { it !in 1..60 } || (1 until f.horizons.size).any { f.horizons[it - 1] >= f.horizons[it] } ||
            !validBand(f.low, f.horizons.size) || !validBand(f.median, f.horizons.size) ||
            !validBand(f.high, f.horizons.size)) return false
        if (f.horizons.indices.any { f.low[it] > f.median[it] || f.median[it] > f.high[it] }) return false
        return s.risk?.let { validRisk(it.type, it.severity, it.at, it.mgdl, f) } ?: true
    }

    private fun validBand(values: List<Double>, size: Int) =
        values.size == size && values.all { it.isFinite() && it in 20.0..600.0 }

    private fun <T> decode(bytes: ByteArray, parse: (String) -> T?): T? {
        if (bytes.size > MAX_BYTES) return null
        return try { parse(bytes.decodeToString(throwOnInvalidSequence = true)) } catch (_: IllegalArgumentException) { null }
        catch (_: java.nio.charset.CharacterCodingException) { null }
    }
}
