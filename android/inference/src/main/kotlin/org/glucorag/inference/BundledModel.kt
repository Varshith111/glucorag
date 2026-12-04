package org.glucorag.inference

import android.content.Context
import java.security.MessageDigest

/** One native session per process, shared by personal and isolated remote cycles. */
object BundledModel {
    data class Loaded(val engine: ForecastEngine, val identity: String)
    @Volatile private var loaded: Loaded? = null

    fun get(context: Context): Loaded = loaded ?: synchronized(this) {
        loaded ?: run {
            val assets = context.applicationContext.assets
            val metadata = assets.open("model/meta.json").use { it.readBytes() }
            val bytes = assets.open("model/model.onnx").use { it.readBytes() }
            val meta = DeviceMeta.parse(metadata.decodeToString())
            val digest = MessageDigest.getInstance("SHA-256").apply { update(metadata); update(bytes) }
            val identity = digest.digest().joinToString("") { "%02x".format(it) }
            Loaded(ForecastEngine(meta, OnnxModel(bytes, meta)), identity)
        }.also { loaded = it }
    }
}
