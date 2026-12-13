package com.arizerner.glowmix

import android.media.audiofx.Visualizer
import android.util.Base64
import android.util.Log

/**
 * The phone's mixed output (session 0) through android.media.audiofx.Visualizer: every app's sound, after mixing, so it
 * works for Spotify (which opts out of playback capture) and whether the sound goes to the speaker, headphones or
 * Bluetooth. Gives an 8-bit unsigned waveform, 128 = silence, the same format as Web Audio's getByteTimeDomainData.
 */
class OutputAudio {
    private var viz: Visualizer? = null
    private var buf = ByteArray(1024)
    @Volatile var error: String? = null; private set

    @Synchronized fun start(): Boolean {
        if (viz != null) return true
        return try {
            val v = Visualizer(0)
            v.enabled = false
            val size = Visualizer.getCaptureSizeRange()[1].coerceAtMost(1024)
            v.captureSize = size
            v.scalingMode = Visualizer.SCALING_MODE_NORMALIZED
            v.enabled = true
            buf = ByteArray(size)
            viz = v; error = null
            Log.i(TAG, "visualizer ok size=$size")
            true
        } catch (e: Throwable) {
            error = e.toString(); Log.w(TAG, "visualizer failed: $e"); false
        }
    }

    @Synchronized fun stop() {
        try { viz?.enabled = false; viz?.release() } catch (_: Throwable) {}
        viz = null
    }

    /** Peak distance from silence in the latest waveform (0-128), for the heartbeat log. */
    @Synchronized fun peak(): Int { var p = 0; for (b in buf) p = maxOf(p, kotlin.math.abs((b.toInt() and 0xff) - 128)); return p }

    /** The latest waveform as base64, or "" when there's no capture. */
    @Synchronized fun waveformB64(): String {
        val v = viz ?: return ""
        return try {
            if (v.getWaveForm(buf) != Visualizer.SUCCESS) "" else Base64.encodeToString(buf, Base64.NO_WRAP)
        } catch (e: Throwable) { "" }
    }

    companion object { const val TAG = "Glowmix" }
}
