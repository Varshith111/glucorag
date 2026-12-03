package org.glucorag.inference

import org.glucorag.shared.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class RemoteCycleTest {
    @Test fun remoteCalculationMatchesLocalAndCarriesAlertCooldownWithoutPhoneStorage() {
        val assets = File("src/main/assets/model")
        val meta = DeviceMeta.parse(assets.resolve("meta.json").readText())
        OnnxModel(assets.resolve("model.onnx").readBytes(), meta).use { model ->
            val engine = ForecastEngine(meta, model)
            val now = 1_800_000_000_000L
            val readings = (36 downTo 0).map { CgmReading(now - it * 300_000L, 120.0, null, ComputeProtocol.SOURCE) }
            val memory = AlertMemories(AlertMemory(true, now - 300_000), AlertMemory(false, now - 600_000))
            val profile = ForecastProfile(40, "F", 23.0, "T1D")
            val request = ComputeRequest(session = "s", generation = 3, revision = 5, requestId = "r", model = "model",
                profile = profile, unit = GlucoseUnit.MG_DL, zone = "UTC", readings = readings, memory = memory.toWire(), sentAt = now)
            assertEquals(request, ComputeProtocol.request(ComputeProtocol.encode(request), now))
            val local = Forecaster(engine, java.time.ZoneOffset.UTC).cycle(readings, readings.first().t, readings.last(), profile,
                GlucoseUnit.MG_DL, memory, now)
            val remote = remoteCycle(request, engine, "model", now)
            assertNull(remote.error)
            assertEquals(remote, ComputeProtocol.reply(ComputeProtocol.encode(remote)))
            assertEquals(local.snapshot.forecast, remote.snapshot?.forecast)
            assertTrue(remote.snapshot!!.simulated)
            assertEquals(local.memory, remote.memory.toMemories())
            val replay = remoteCycle(request.copy(memory = remote.memory), engine, "model", now)
            assertTrue(replay.alerts.isEmpty())
            assertNotNull(remoteCycle(request, engine, "different-model", now).error)
        }
    }
}
