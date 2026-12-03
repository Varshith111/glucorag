package org.glucorag.app.sync

import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import org.glucorag.inference.BundledModel
import org.glucorag.inference.remoteCycle
import org.glucorag.shared.ComputeProtocol
import org.glucorag.shared.ComputeReply

/** Watch sessions never enter Pipeline, LocalState, LocalDb, QueueDb, or AlertNotifier. */
class WatchComputeService : WearableListenerService() {
    override fun onMessageReceived(event: MessageEvent) {
        if (event.path != ComputeProtocol.REQUEST_PATH) return
        val request = ComputeProtocol.request(event.data, System.currentTimeMillis()) ?: return
        val response = try {
            val model = BundledModel.get(this)
            remoteCycle(request, model.engine, model.identity, System.currentTimeMillis())
        } catch (_: Exception) {
            ComputeReply(session = request.session, generation = request.generation, revision = request.revision,
                requestId = request.requestId, model = request.model, error = "Phone inference unavailable")
        }
        runBlocking {
            try {
                withTimeout(10_000) {
                    Wearable.getMessageClient(this@WatchComputeService)
                        .sendMessage(event.sourceNodeId, ComputeProtocol.REPLY_PATH, ComputeProtocol.encode(response)).await()
                }
            } catch (_: Exception) {
                // The watch's persisted request deadline exposes failure; never compute a personal fallback.
            }
        }
    }
}
