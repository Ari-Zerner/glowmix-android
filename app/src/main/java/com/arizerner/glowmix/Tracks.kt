package com.arizerner.glowmix

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log

/** Follows the playing media session (Spotify or any player): reports what's playing (title, artist, art, playing or paused)
 *  as JSON and drives its play/pause/next/previous. Needs notification access. */
class Tracks(private val ctx: Context, private val onTrack: (String) -> Unit) {
    private val msm = ctx.getSystemService(MediaSessionManager::class.java)
    private val component = ComponentName(ctx, TrackListener::class.java)
    private val main = Handler(Looper.getMainLooper())
    private var watched = listOf<MediaController>()
    private var running = false

    fun hasAccess(): Boolean {
        val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: return false
        return flat.split(':').any { ComponentName.unflattenFromString(it) == component }
    }

    private val cb = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) = report()
        override fun onPlaybackStateChanged(state: PlaybackState?) = report()
    }
    private val sessionsChanged = MediaSessionManager.OnActiveSessionsChangedListener { list -> watch(list ?: emptyList()) }

    fun start() {
        if (running || !hasAccess()) return
        try {
            msm.addOnActiveSessionsChangedListener(sessionsChanged, component, main)
            watch(msm.getActiveSessions(component))
            running = true
        } catch (e: SecurityException) { Log.w(OutputAudio.TAG, "no session access: $e") }
    }

    fun stop() {
        if (!running) return
        try { msm.removeOnActiveSessionsChangedListener(sessionsChanged) } catch (_: Throwable) {}
        watched.forEach { it.unregisterCallback(cb) }; watched = emptyList(); running = false
    }

    private fun watch(list: List<MediaController>) {
        watched.forEach { it.unregisterCallback(cb) }
        watched = list; list.forEach { it.registerCallback(cb, main) }
        report()
    }

    private fun active(): MediaController? =
        watched.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: watched.firstOrNull()

    private var lastJson = ""
    private var artKey = ""
    private var artData = ""

    private fun report() {
        val c = active()
        val o = JSONObject()
        if (c != null) {
            val m = c.metadata
            o.put("title", m?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: "")
            o.put("artist", m?.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: m?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: "")
            o.put("album", m?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: "")
            o.put("playing", c.playbackState?.state == PlaybackState.STATE_PLAYING)
            o.put("app", appName(c.packageName))
            o.put("pkg", c.packageName)
            val key = c.packageName + "|" + o.optString("title") + "|" + o.optString("album")
            if (key != artKey) {
                artKey = key
                val bmp = m?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART) ?: m?.getBitmap(MediaMetadata.METADATA_KEY_ART)
                    ?: m?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
                artData = bmp?.let { encode(it) } ?: ""
            }
            o.put("art", artData)
        }
        val json = o.toString()
        if (json != lastJson) { lastJson = json; onTrack(json) }
    }

    fun current(): String = lastJson

    /** play, pause, toggle, next, prev. Returns false when nothing is playing anywhere. */
    fun control(what: String): Boolean {
        val c = active() ?: return false
        val t = c.transportControls
        when (what) {
            "play" -> t.play()
            "pause" -> t.pause()
            "toggle" -> if (c.playbackState?.state == PlaybackState.STATE_PLAYING) t.pause() else t.play()
            "next" -> t.skipToNext()
            "prev" -> t.skipToPrevious()
            else -> return false
        }
        return true
    }

    private fun appName(pkg: String): String = try {
        val pm = ctx.packageManager; pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Throwable) { pkg }

    private fun encode(b: Bitmap): String = try {
        val side = 160
        val s = Bitmap.createScaledBitmap(b, side, side * b.height / maxOf(1, b.width), true)
        val out = ByteArrayOutputStream(); s.compress(Bitmap.CompressFormat.JPEG, 80, out)
        "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    } catch (_: Throwable) { "" }
}
