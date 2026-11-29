package org.glucorag.wear.forecast

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.glucorag.inference.LocalAlert
import org.glucorag.shared.formatGlucose
import org.glucorag.wear.R
import org.glucorag.wear.data.WatchRuntime
import org.glucorag.wear.ui.MainActivity

object WatchNotifications {
    const val CHANNEL = "watch-simulation-alerts"
    fun permitted(context: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(context).areNotificationsEnabled() &&
            context.getSystemService(NotificationManager::class.java).getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    fun deliver(context: Context, state: WatchRuntime, alerts: List<LocalAlert>, acknowledged: Boolean, nowMs: Long) {
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Simulation forecast alerts", NotificationManager.IMPORTANCE_HIGH))
        for (alert in alerts) {
            if (!state.mayNotify(acknowledged, permitted(context), alert.t0, nowMs)) continue
            val minutes = ((alert.at - nowMs + 59_999) / 60_000).coerceAtLeast(0)
            val direction = if (alert.type == "hypo") "Low" else "High"
            val notification = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_glucose)
                .setContentTitle("Simulation · $direction likely in $minutes min")
                .setContentText("Could reach ${formatGlucose(alert.couldReachMgdl, state.unit)} ${state.unit.label}. Not a sensor reading or treatment advice.")
                .setLocalOnly(true)
                .setOnlyAlertOnce(true)
                .setTimeoutAfter((alert.t0 + org.glucorag.shared.FRESH_MS - nowMs).coerceAtLeast(1))
                .setContentIntent(PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true).build()
            try {
                // Stable event identity and saved memory make replay after a handoff harmless.
                NotificationManagerCompat.from(context).notify("watch:${state.session}:${alert.type}:${alert.t0}", 1, notification)
            } catch (_: SecurityException) {
                // A revoked permission never crashes a forecast or transfers ownership to the phone.
            }
        }
    }

    fun clear(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.activeNotifications.filter { it.tag?.startsWith("watch:") == true }.forEach { manager.cancel(it.tag, it.id) }
    }
}
