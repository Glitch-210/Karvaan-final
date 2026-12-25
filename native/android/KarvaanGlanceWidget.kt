package com.karvaan.today

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.io.File
import java.io.FileOutputStream

/**
 * Helper to generate and cache static map bitmaps via MapLibre Native Android
 * `MapSnapshotter` in the main app process so Jetpack Glance widgets render an
 * offline-capable map preview without running an interactive MapView inside Glance.
 */
object KarvaanMapSnapshotStore {
    private const val SNAPSHOT_DIR = "karvaan_map_snapshots"

    fun snapshotFile(context: Context, key: String): File {
        val dir = File(context.cacheDir, SNAPSHOT_DIR).apply { mkdirs() }
        val safeName = key.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        return File(dir, "$safeName.png")
    }

    fun saveSnapshot(context: Context, key: String, bitmap: Bitmap) {
        val file = snapshotFile(context, key)
        FileOutputStream(file).use { out ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 92, out)
        }
    }

    fun loadSnapshot(context: Context, key: String): Bitmap? {
        val file = snapshotFile(context, key)
        if (!file.exists()) return null
        return BitmapFactory.decodeFile(file.absolutePath)
    }

    /**
     * In the app foreground process (with `org.maplibre.gl:android-sdk`), invoke:
     *
     * ```kotlin
     * val options = MapSnapshotter.Options(widthPx, heightPx)
     *     .withStyle(BuildConfig.MAP_STYLE_URL)
     *     .withCameraPosition(
     *         CameraPosition.Builder()
     *             .target(LatLng(stopLat, stopLng))
     *             .zoom(14.0)
     *             .build()
     *     )
     * MapSnapshotter(context, options).start({ snapshot ->
     *     saveSnapshot(context, key, snapshot.bitmap)
     *     KarvaanGlanceWidget().updateAll(context)
     * }, { /* fallback to text-only glance card */ })
     * ```
     */
}

/**
 * Jetpack Glance Home-Screen Backup Widget (Small & Medium)
 * Before trip: displays neutral countdown ("Hampi in 12 days") or plan-a-trip prompt.
 * During active trip: displays next stop, opening hours, ETA, and cached MapLibre snapshot.
 */
class KarvaanGlanceWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val prefs = context.getSharedPreferences("karvaan_widget_prefs", Context.MODE_PRIVATE)
        val isActiveTrip = prefs.getBoolean("is_active_trip", false)
        val headline = prefs.getString("headline", "Plan a trip") ?: "Plan a trip"
        val subtitle = prefs.getString("subtitle", "Pick a destination to start") ?: "Pick a destination to start"
        val badgeText = prefs.getString("badge_text", "Karvaan") ?: "Karvaan"
        val snapshotKey = prefs.getString("snapshot_key", null)
        val mapBitmap = if (isActiveTrip && snapshotKey != null) {
            KarvaanMapSnapshotStore.loadSnapshot(context, snapshotKey)
        } else {
            null
        }

        provideContent {
            KarvaanGlanceContent(
                isActiveTrip = isActiveTrip,
                headline = headline,
                subtitle = subtitle,
                badgeText = badgeText,
                mapBitmap = mapBitmap
            )
        }
    }
}

@Composable
private fun KarvaanGlanceContent(
    isActiveTrip: Boolean,
    headline: String,
    subtitle: String,
    badgeText: String,
    mapBitmap: Bitmap?
) {
    val bgColor = ColorProvider(Color(0xFFFEF8F4))
    val inkColor = ColorProvider(Color(0xFF1D1B19))
    val mutedColor = ColorProvider(Color(0xFF584236))
    val accentColor = ColorProvider(if (isActiveTrip) Color(0xFFEA580C) else Color(0xFF9C4500))

    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(bgColor)
            .padding(14.dp),
        verticalAlignment = Alignment.Vertical.Top,
        horizontalAlignment = Alignment.Horizontal.Start
    ) {
        Row(modifier = GlanceModifier.fillMaxWidth()) {
            Text(
                text = badgeText.uppercase(),
                style = TextStyle(color = accentColor, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            )
        }
        Spacer(modifier = GlanceModifier.height(8.dp))
        Text(
            text = headline,
            style = TextStyle(color = inkColor, fontSize = 16.sp, fontWeight = FontWeight.Bold),
            maxLines = 2
        )
        Spacer(modifier = GlanceModifier.height(4.dp))
        Text(
            text = subtitle,
            style = TextStyle(color = mutedColor, fontSize = 12.sp),
            maxLines = 2
        )
        if (mapBitmap != null) {
            Spacer(modifier = GlanceModifier.height(8.dp))
            Image(
                provider = ImageProvider(mapBitmap),
                contentDescription = "Next stop map preview",
                contentScale = ContentScale.Crop,
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .height(64.dp)
            )
        }
    }
}

class KarvaanGlanceWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = KarvaanGlanceWidget()
}
