package org.glucorag.shared

import org.junit.Assert.*
import org.junit.Test

class ComputeProtocolTest {
    private val request = ComputeRequest(session = "session", generation = 2, revision = 7, requestId = "request",
        model = "model", profile = ForecastProfile(40, "F", 23.0, "T1D"), unit = GlucoseUnit.MG_DL,
        zone = "UTC", readings = listOf(CgmReading(1_000, 120.0, null, "watch-simulation")),
        memory = ComputeMemory(), sentAt = 1_000)

    @Test fun unknownVersionsAndMalformedHistoryNeverReachInference() {
        assertNotNull(ComputeProtocol.request(ComputeProtocol.encode(request), 1_000))
        assertNull(ComputeProtocol.request(ComputeProtocol.encode(request.copy(v = 99)), 1_000))
        assertNull(ComputeProtocol.request(ComputeProtocol.encode(request.copy(readings = request.readings + request.readings)), 1_000))
        assertThrows(IllegalArgumentException::class.java) {
            ComputeProtocol.encode(request.copy(readings = listOf(CgmReading(1_000, Double.NaN, null, "watch-simulation"))))
        }
    }

    @Test fun personalSourcesAndFutureInputAreRejected() {
        assertNull(ComputeProtocol.request(ComputeProtocol.encode(request.copy(readings = listOf(CgmReading(1_000, 120.0, null, "juggluco")))), 1_000))
        assertNull(ComputeProtocol.request(ComputeProtocol.encode(request.copy(readings = listOf(CgmReading(130_001, 120.0, null, "watch-simulation")))), 1_000))
        assertNull(ComputeProtocol.request(ComputeProtocol.encode(request.copy(profile = request.profile.copy(age = 0))), 1_000))
    }

    private val snapshot = Snapshot(1, GlucoseUnit.MG_DL, Now(1_000, 120.0, null, ComputeProtocol.SOURCE),
        listOf(listOf(1_000.0, 120.0)), Forecast(1_000, listOf(30, 60), listOf(120.0, 120.0),
            listOf(100.0, 100.0), listOf(140.0, 140.0)), null, Server("ok", 1_000), 1_000, simulated = true)
    private val reply = ComputeReply(session = "session", generation = 2, revision = 7, requestId = "request",
        model = "model", snapshot = snapshot)

    @Test fun replyAlertsMustBelongToTheReturnedForecast() {
        val alert = ComputeAlert("hypo", "medium", 1_801_000, 65.0, 1_000)
        assertNotNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(alerts = listOf(alert)))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(alerts = listOf(alert.copy(t0 = 2_000))))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(alerts = listOf(alert.copy(at = 999))))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(alerts = listOf(alert.copy(severity = "invalid"))))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(alerts = listOf(alert, alert)))))
    }

    @Test fun malformedForecastAndMemoryCannotCommit() {
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(snapshot = snapshot.copy(now = null)))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(snapshot = snapshot.copy(
            forecast = snapshot.forecast!!.copy(t0 = 2_000))))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(snapshot = snapshot.copy(
            forecast = snapshot.forecast!!.copy(low = listOf(150.0, 150.0)))))))
        assertNull(ComputeProtocol.reply(ComputeProtocol.encode(reply.copy(memory = ComputeMemory(hypoRaised = 2_000)))))
        assertNull(ComputeProtocol.request(ComputeProtocol.encode(request.copy(memory = ComputeMemory(hypoRaised = 2_000))), 1_000))
    }
}
