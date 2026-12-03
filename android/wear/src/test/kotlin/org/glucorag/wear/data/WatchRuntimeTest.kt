package org.glucorag.wear.data

import kotlinx.serialization.json.Json
import org.glucorag.shared.*
import org.glucorag.wear.source.WatchSimulation
import org.junit.Assert.*
import org.junit.Test

class WatchRuntimeTest {
    private val now = 1_800_000_000_000L
    private fun running() = WatchRuntime(session = "test", profile = ForecastProfile(40, "F", 23.0, "T1D"))
        .startSimulation(now)
    private fun pending(): WatchRuntime = running().choosePhone().copy(requestId = "r", requestNode = "phone", requestedAt = now)
    private fun reply(s: WatchRuntime) = ComputeReply(session = s.session, generation = s.generation, revision = s.revision,
        requestId = "r", model = "model", snapshot = Snapshot(1, s.unit, Now(now, 120.0, null, ComputeProtocol.SOURCE),
            emptyList(), Forecast(now, listOf(30, 60), listOf(120.0, 120.0), listOf(100.0, 100.0), listOf(140.0, 140.0)), null,
            Server("ok", now), now, simulated = true))

    @Test fun oldGenerationRevisionNodeAndModelCannotCommitPhone() {
        val s = pending()
        assertFalse(s.chooseWatch().accepts(reply(s), "phone", "model", now))
        assertFalse(s.copy(revision = s.revision + 1).accepts(reply(s), "phone", "model", now))
        assertFalse(s.accepts(reply(s), "other", "model", now))
        assertFalse(s.accepts(reply(s), "phone", "other-model", now))
        assertTrue(s.accepts(reply(s), "phone", "model", now))
    }

    @Test fun restartPreservesPendingAndDuplicateAcknowledgementIsIgnored() {
        val before = pending()
        val restored = Json.decodeFromString(WatchRuntime.serializer(), Json.encodeToString(WatchRuntime.serializer(), before))
        assertEquals(ComputeMode.WATCH, restored.activeMode)
        assertEquals(ComputeMode.PHONE, restored.desiredMode)
        val committed = restored.accept(reply(restored))
        assertEquals(ComputeMode.PHONE, committed.activeMode)
        assertFalse(committed.accepts(reply(restored), "phone", "model", now))
        assertEquals(ComputeMode.PHONE, committed.unavailable("Disconnected").activeMode)
    }

    @Test fun simulationIsBoundedDeterministicAndNeverUsesCompanionData() {
        val s = running()
        assertEquals(37, s.history.size)
        assertEquals(now - 3 * 60 * 60_000L, s.history.first().t)
        assertTrue(s.history.all { it.from == ComputeProtocol.SOURCE })
        val next = WatchSimulation.advance(s, now + 24 * 60 * 60_000L)
        assertTrue(next.history.size <= ComputeProtocol.MAX_READINGS)
        assertEquals(next.history, WatchSimulation.advance(s, now + 24 * 60 * 60_000L).history)
        val stopped = next.stopSimulation()
        assertEquals(stopped, WatchSimulation.advance(stopped, now + 48 * 60 * 60_000L))
        assertFalse(s.selectCompanion().accepts(reply(pending()), "phone", "model", now))
    }

    @Test fun profileAcknowledgementStopAndFreshnessGateAlerts() {
        val s = running()
        assertTrue(s.mayNotify(true, true, now, now))
        assertFalse(s.mayNotify(false, true, now, now))
        assertFalse(s.mayNotify(true, false, now, now))
        assertFalse(s.copy(profile = null).mayNotify(true, true, now, now))
        assertFalse(s.stopSimulation().mayNotify(true, true, now, now))
        assertFalse(s.mayNotify(true, true, now - FRESH_MS, now))
        assertFalse(s.mayNotify(true, true, now + 1, now))
    }

    @Test fun repeatedModeSelectionKeepsPendingRequestAndCommittedRevision() {
        val waiting = pending()
        assertEquals(waiting, waiting.choosePhone())
        val committed = waiting.accept(reply(waiting))
        assertEquals(committed, committed.choosePhone())
        val local = committed.chooseWatch().copy(computedRevision = committed.revision)
        assertEquals(local, local.chooseWatch())
    }

    @Test fun profileChangeInvalidatesResultAndPendingReplyWithoutLosingModeOrAlertMemory() {
        val pending = pending()
        val active = pending.accept(reply(pending)).copy(
            memory = org.glucorag.inference.AlertMemories(hypo = org.glucorag.inference.AlertMemory(true, now)))
        val changed = active.configure(active.profile!!.copy(age = 45), GlucoseUnit.MMOL_L)
        assertEquals(ComputeMode.PHONE, changed.activeMode)
        assertEquals(ComputeMode.PHONE, changed.desiredMode)
        assertEquals(active.memory, changed.memory)
        assertNull(changed.snapshot?.forecast)
        assertNull(changed.snapshot?.risk)
        assertEquals(GlucoseUnit.MMOL_L, changed.snapshot?.unit)
        assertEquals(-1L, changed.computedRevision)
        assertFalse(changed.accepts(reply(pending), "phone", "model", now))
        assertEquals(changed, changed.configure(changed.profile!!, changed.unit))
    }

    @Test fun freshRequestCannotReviveExpiredInput() {
        val s = pending().copy(requestedAt = now + FRESH_MS)
        assertFalse(s.accepts(reply(s), "phone", "model", now + FRESH_MS))
    }

    @Test fun deadlineAndStoppingInvalidateRepliesWithoutChangingHistory() {
        val s = pending()
        assertTrue(s.accepts(reply(s), "phone", "model", now + 29_999))
        assertFalse(s.accepts(reply(s), "phone", "model", now + 30_000))
        val stopped = s.stopSimulation()
        assertFalse(stopped.accepts(reply(s), "phone", "model", now))
        assertEquals(s.history, stopped.history)
        assertEquals(stopped, stopped.stopSimulation())
    }

    @Test fun matchingModelMismatchErrorIsVisibleWithoutCommittingPhoneMode() {
        val s = pending()
        val error = reply(s).copy(model = "different-model", snapshot = null, error = "Model mismatch; update both apps")
        assertTrue(s.accepts(error, "phone", "model", now))
        assertFalse(s.accepts(error, "other-node", "model", now))
        assertFalse(s.chooseWatch().accepts(error, "phone", "model", now))
        val failed = s.unavailable(error.error!!)
        assertEquals(ComputeMode.WATCH, failed.activeMode)
        assertNull(failed.requestId)
        assertTrue(failed.message!!.contains("Model mismatch"))
    }
}
