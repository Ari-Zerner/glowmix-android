package com.arizerner.glowmix

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.util.Log
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.sin

/** Debug only: plays a 440 Hz tone for N seconds as music, standing in for Spotify in the emulator test. */
class ToneReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        val secs = i.getIntExtra("secs", 20); val rate = 44100
        // Returns at once (holding the broadcast for the whole tone would ANR); the app is in front, so the thread lives.
        thread {
            try {
                val chunk = ShortArray(rate / 10) { (sin(2 * PI * 440 * it / rate) * 20000).toInt().toShort() }   // 0.1 s, whole cycles
                val min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
                val track = AudioTrack.Builder()
                    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(maxOf(min, chunk.size * 2)).build()
                track.play(); Log.i(OutputAudio.TAG, "tone playing")
                repeat(secs * 10) { track.write(chunk, 0, chunk.size) }
                track.stop(); track.release(); Log.i(OutputAudio.TAG, "tone done")
            } catch (e: Throwable) { Log.w(OutputAudio.TAG, "tone failed: $e") }
        }
    }
}
