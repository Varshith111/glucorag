package org.glucorag.wear.forecast

import android.content.Context
import androidx.work.*
import org.glucorag.wear.data.ComputeCoordinator
import org.glucorag.wear.data.WatchRuntime
import org.glucorag.wear.data.WatchSource
import java.util.concurrent.TimeUnit

object WatchForecast {
    suspend fun run(context: Context, nowMs: Long = System.currentTimeMillis()) = ComputeCoordinator.refresh(context, nowMs)

    /** Periodic work is the durable recovery anchor; the short chain gives five-minute samples when allowed. */
    fun schedule(context: Context, state: WatchRuntime) {
        val manager = WorkManager.getInstance(context)
        if (state.source != WatchSource.SIMULATION || !state.running) {
            manager.cancelUniqueWork(PERIODIC)
            manager.cancelUniqueWork(DEADLINE)
            manager.cancelAllWorkByTag(NEXT)
            return
        }
        manager.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<WatchForecastWorker>(15, TimeUnit.MINUTES).build())
        val now = System.currentTimeMillis()
        val next = (Math.floorDiv(now, 300_000L) + 1) * 300_000L
        // A slot-keyed request cannot cancel the worker currently scheduling its successor.
        manager.enqueueUniqueWork("$NEXT-$next", ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<WatchForecastWorker>().addTag(NEXT)
                .setInitialDelay(next - now, TimeUnit.MILLISECONDS).build())
        if (state.requestId != null) {
            manager.enqueueUniqueWork(DEADLINE, ExistingWorkPolicy.REPLACE,
                OneTimeWorkRequestBuilder<WatchTimeoutWorker>()
                    .setInitialDelay((state.requestedAt + WatchRuntime.REQUEST_TIMEOUT_MS - now).coerceAtLeast(0), TimeUnit.MILLISECONDS).build())
        }
        else manager.cancelUniqueWork(DEADLINE)
    }
    private const val PERIODIC = "watch-forecast-recovery"
    private const val NEXT = "watch-forecast-next"
    private const val DEADLINE = "watch-compute-deadline"
}

class WatchForecastWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        WatchForecast.run(applicationContext)
        return Result.success()
    }
}

class WatchTimeoutWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        ComputeCoordinator.expire(applicationContext, System.currentTimeMillis())
        return Result.success()
    }
}
