package com.arizerner.glowmix

import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log

/** Follows the playing media session (Spotify or any player) and reports title/artist changes. Needs notification access. */
class Tracks(private val ctx: Context, private val onTrack: (String, String) -> Unit) {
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

    private fun report() {
        val c = watched.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: watched.firstOrNull() ?: return
        val m = c.metadata ?: return
        val title = m.getString(MediaMetadata.METADATA_KEY_TITLE) ?: return
        val artist = m.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: m.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: ""
        onTrack(title, artist)
    }
}
