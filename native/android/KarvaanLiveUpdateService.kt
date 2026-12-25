package com.karvaan.today

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Android Today Companion Fallback:
 * - Android 16+ (API 36): Live Updates via Notification.ProgressStyle + Status Bar Chip
 * - Android 15 and below: Ongoing Notification with Navigate / Check in / Skip actions
 */
data class AndroidLiveTripState(
    val tripId: String,
    val destinationName: String,
    val dayNumber: Int,
    val totalDays: Int,
    val nextStopTitle: String,
    val openingHours: String,
    val etaLabel: String?,
    val completedStops: Int,
    val totalStops: Int,
    val accentColorHex: String,
    val isAlertClosed: Boolean,
    val alertMessage: String?,
    val isArrivalWithin150m: Boolean,
    val isOffline: Boolean,
    val lat: Double?,
    val lng: Double?
)

object KarvaanLiveUpdateService {
    private const val CHANNEL_ID = "karvaan_live_trip_today"
    private const val NOTIFICATION_ID = 4109

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Active Trip Companion",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Live next-stop updates during an active Karvaan trip."
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        }
    }

    fun showOrUpdate(context: Context, state: AndroidLiveTripState) {
        ensureChannel(context)
        val manager = context.getSystemService(NotificationManager::class.java)
        val accentColor = Color.parseColor(if (state.isAlertClosed) "#F59E0B" else state.accentColorHex)

        val openAppIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?.apply { putExtra("karvaan_handoff", "today_card") }
        val contentPending = PendingIntent.getActivity(
            context, 0, openAppIntent ?: Intent(),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val mapsUri = if (state.lat != null && state.lng != null) {
            Uri.parse("google.navigation:q=${state.lat},${state.lng}")
        } else {
            Uri.parse("geo:0,0?q=${Uri.encode("${state.nextStopTitle}, ${state.destinationName}")}")
        }
        val navIntent = Intent(Intent.ACTION_VIEW, mapsUri)
        val navPending = PendingIntent.getActivity(
            context, 1, navIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val checkInIntent = Intent("com.karvaan.ACTION_CHECK_IN").apply {
            setPackage(context.packageName)
            putExtra("tripId", state.tripId)
        }
        val checkInPending = PendingIntent.getBroadcast(
            context, 2, checkInIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val skipIntent = Intent("com.karvaan.ACTION_SKIP_STOP").apply {
            setPackage(context.packageName)
            putExtra("tripId", state.tripId)
        }
        val skipPending = PendingIntent.getBroadcast(
            context, 3, skipIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = when {
            state.isAlertClosed -> state.alertMessage ?: "${state.nextStopTitle} is closed"
            state.isArrivalWithin150m -> "You're here · ${state.nextStopTitle}"
            else -> state.nextStopTitle
        }

        val subtitle = buildString {
            append("Day ${state.dayNumber}/${state.totalDays} · ${state.destinationName}")
            if (state.etaLabel != null && !state.isAlertClosed) {
                append(" · ${state.etaLabel}")
            }
            if (state.isOffline) {
                append(" · Offline")
            }
        }

        // Android 16 (API 36+) Live Updates with ProgressStyle + Status Bar Chip
        if (Build.VERSION.SDK_INT >= 36) {
            val progressMax = state.totalStops.coerceAtLeast(1)
            val progressStyle = Notification.ProgressStyle()
                .setProgress(state.completedStops.coerceIn(0, progressMax))
                .setStyledByProgress(true)

            val builder = Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setColor(accentColor)
                .setContentTitle(title)
                .setContentText("$subtitle · ${state.openingHours}")
                .setContentIntent(contentPending)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShortCriticalText(state.etaLabel ?: "Day ${state.dayNumber}")
                .setStyle(progressStyle)
                .addAction(Notification.Action.Builder(null, "Navigate", navPending).build())
                .addAction(Notification.Action.Builder(null, "Check in", checkInPending).build())
                .addAction(Notification.Action.Builder(null, "Skip", skipPending).build())

            manager.notify(NOTIFICATION_ID, builder.build())
            return
        }

        // Android <= 15 Ongoing Notification Fallback
        val legacyBuilder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setColor(accentColor)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("$subtitle\n${state.openingHours}\n${state.completedStops}/${state.totalStops} stops completed")
            )
            .setProgress(state.totalStops.coerceAtLeast(1), state.completedStops, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(contentPending)
            .addAction(0, "Navigate", navPending)
            .addAction(0, "Check in", checkInPending)
            .addAction(0, "Skip", skipPending)

        manager.notify(NOTIFICATION_ID, legacyBuilder.build())
    }

    fun dismiss(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.cancel(NOTIFICATION_ID)
    }
}
