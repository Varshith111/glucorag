package org.glucorag.wear.source

import org.glucorag.shared.CgmReading
import org.glucorag.shared.ComputeProtocol
import org.glucorag.wear.data.WatchRuntime
import org.glucorag.wear.data.WatchSource
import kotlin.math.sin

/** Synthetic, deterministic five-minute samples. No sensor or personal store is consulted. */
object WatchSimulation {
    const val STEP_MS = 5 * 60_000L
    private fun reading(t: Long, origin: Long): CgmReading {
        val minutes = (t - origin) / 60_000.0
        fun glucose(m: Double) = 130.0 + 55.0 * sin(m / 55.0) + 12.0 * sin(m / 17.0)
        return CgmReading(t, glucose(minutes), (glucose(minutes) - glucose(minutes - 5)) / 5, ComputeProtocol.SOURCE)
    }
    fun seed(start: Long): List<CgmReading> = (36 downTo 0).map { reading(start - it * STEP_MS, start) }

    fun advance(state: WatchRuntime, nowMs: Long): WatchRuntime {
        if (state.source != WatchSource.SIMULATION || !state.running) return state
        val newest = state.history.lastOrNull()?.t ?: state.simulationStart
        val end = Math.floorDiv(nowMs, STEP_MS) * STEP_MS
        if (end <= newest) return state
        val begin = maxOf(newest + STEP_MS, end - (ComputeProtocol.MAX_READINGS - 1) * STEP_MS)
        val added = generateSequence(begin) { it + STEP_MS }.takeWhile { it <= end }.map { reading(it, state.simulationStart) }.toList()
        return state.copy(history = (state.history + added).takeLast(ComputeProtocol.MAX_READINGS),
            revision = state.revision + 1, requestId = null, requestNode = null)
    }
}
