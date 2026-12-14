package com.arizerner.glowmix

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.window.OnBackInvokedDispatcher
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

/** A full-screen WebView running the bundled Lumisong page, fed the phone's output audio and the playing song's title. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private val audio = OutputAudio()
    private lateinit var tracks: Tracks
    private val main = Handler(Looper.getMainLooper())
    private var pageReady = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        tracks = Tracks(this) { j -> js("window.glowNowPlaying && glowNowPlaying($j)") }

        val assets = WebViewAssetLoader.Builder().addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web = WebView(this)
        web.setBackgroundColor(0xFF000000.toInt())
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_NO_CACHE
            // Follow the phone's text size, but cap it: past ~115% the controls over the picture no longer fit.
            textZoom = textZoom.coerceAtMost(115)
        }
        web.addJavascriptInterface(Bridge(), "GlowAudio")
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = assets.shouldInterceptRequest(r.url)
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (r.url.host == HOST) return false
                try { startActivity(Intent(Intent.ACTION_VIEW, r.url)) } catch (_: Exception) {}
                return true
            }
            override fun onPageFinished(v: WebView, url: String) { pageReady = true; Log.i(OutputAudio.TAG, "page loaded") }
            override fun onReceivedError(v: WebView, r: WebResourceRequest, e: android.webkit.WebResourceError) {
                Log.w(OutputAudio.TAG, "load error ${r.url}: ${e.description}")
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(req: PermissionRequest) {
                main.post {
                    if (req.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) && hasMic()) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    else req.deny()
                }
            }
            override fun onConsoleMessage(m: ConsoleMessage): Boolean { Log.i(OutputAudio.TAG, "js: ${m.message()}"); return true }
        }
        setContentView(web)
        // A tall 3-button navigation bar would cover the bottom controls: keep the page above it. The thin
        // gesture handle is left over the picture.
        web.setOnApplyWindowInsetsListener { v, insets ->
            val nav = insets.getInsets(WindowInsets.Type.navigationBars())
            val tall = nav.bottom > 32 * resources.displayMetrics.density || nav.left > 0 || nav.right > 0
            if (tall) v.setPadding(nav.left, 0, nav.right, nav.bottom) else v.setPadding(0, 0, 0, 0)
            insets
        }
        web.loadUrl("https://$HOST/index.html")   // settings and favourites live in the page's localStorage

        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        }
        if (!hasMic()) askMic()
    }

    @Deprecated("pre-33 back") override fun onBackPressed() = back()

    // The page closes its own sheet/controls first; if it doesn't answer quickly (still loading, busy), Back just leaves.
    private fun back() {
        var answered = false
        val leave = Runnable { if (!answered) { answered = true; Log.i(OutputAudio.TAG, "back: no answer, leaving"); finish() } }
        main.postDelayed(leave, 400)
        web.evaluateJavascript("window.glowBack ? glowBack() : false") { used ->
            if (answered) return@evaluateJavascript
            answered = true; main.removeCallbacks(leave)
            Log.i(OutputAudio.TAG, "back: page used it=$used")
            if (used != "true") finish()
        }
    }

    override fun onResume() {
        super.onResume()
        immersive()
        web.onResume(); web.resumeTimers()
        if (hasMic()) audio.start()
        tracks.start()
        js("window.glowAccessChanged && glowAccessChanged()")
        main.postDelayed(heartbeat, 5000)
    }

    override fun onPause() {
        super.onPause()
        main.removeCallbacks(heartbeat)
        audio.stop(); tracks.stop()
        web.onPause(); web.pauseTimers()
    }

    override fun onDestroy() { web.destroy(); super.onDestroy() }

    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) immersive() }

    private fun immersive() {
        // Hide only the status bar. The navigation bar stays (see-through, over black) because that's where
        // Android shows its "rotate" button when the phone is on rotation lock; hiding it suppressed that button.
        window.isNavigationBarContrastEnforced = false
        window.insetsController?.let {
            it.hide(WindowInsets.Type.statusBars())
            it.show(WindowInsets.Type.navigationBars())
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    // A line in logcat every 5 s, for the emulator test and debugging: frames drawn and how loud the input is.
    private val heartbeat = object : Runnable {
        override fun run() {
            if (!pageReady) Log.i(OutputAudio.TAG, "heartbeat page not loaded yet")
            else web.evaluateJavascript("JSON.stringify({f: window.__glowmix && __glowmix.frames, e: window.__glowmix && __glowmix.energy})") {
                Log.i(OutputAudio.TAG, "heartbeat $it viz=${if (audio.error == null) "ok" else audio.error} peak=${audio.peak()}")
            }
            main.postDelayed(this, 5000)
        }
    }

    private fun hasMic() = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun askMic() {
        if (getPreferences(MODE_PRIVATE).getBoolean("asked", false) && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
            // Declined for good: say how to fix it instead of asking into the void.
            AlertDialog.Builder(this).setTitle("Lumisong can't hear the music")
                .setMessage("Android calls the permission Lumisong needs \"Microphone\": it's what lets an app see the sound other apps are playing. Lumisong never records or saves anything.")
                .setPositiveButton("Open settings") { _, _ -> startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) }
                .setNegativeButton("Not now", null).show()
            return
        }
        AlertDialog.Builder(this).setTitle("Let Lumisong hear the music")
            .setMessage("To react to Spotify (or anything playing), Android needs the \"Microphone\" permission. Lumisong reads the sound your phone is playing, even over Bluetooth, and never records or saves anything.")
            .setPositiveButton("Continue") { _, _ ->
                getPreferences(MODE_PRIVATE).edit().putBoolean("asked", true).apply()
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 1)
            }
            .setCancelable(false).show()
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, results: IntArray) {
        if (hasMic()) audio.start()
    }

    private fun js(code: String) = main.post { if (pageReady) web.evaluateJavascript(code, null) }
    private fun q(s: String) = JSONObject.quote(s)

    /** What the page can call, as window.GlowAudio. */
    inner class Bridge {
        @JavascriptInterface fun waveform(): String = audio.waveformB64()
        @JavascriptInterface fun hasTrackAccess(): Boolean = tracks.hasAccess()
        @JavascriptInterface fun nowPlaying(): String = tracks.current()
        @JavascriptInterface fun control(what: String): Boolean = tracks.control(what)
        /** "bluetooth" when a Bluetooth audio output is connected (media plays there, ~0.2 s behind), else "local". */
        @JavascriptInterface fun audioRoute(): String {
            val am = getSystemService(android.media.AudioManager::class.java)
            val bt = setOf(android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, 26 /* BLE_HEADSET */, 27 /* BLE_SPEAKER */, 30 /* BLE_BROADCAST */)
            return if (am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS).any { it.type in bt }) "bluetooth" else "local"
        }
        @JavascriptInterface fun requestTrackAccess() = main.post {
            val i = if (Build.VERSION.SDK_INT >= 30)
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, ComponentName(this@MainActivity, TrackListener::class.java).flattenToString())
            else Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            try { startActivity(i) } catch (_: Exception) { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        }
        /** Lumisong's App info page, where Android 13+ hides "Allow restricted settings" (⋮ menu) for sideloaded apps. */
        @JavascriptInterface fun openAppInfo() = main.post {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName")))
        }
        @JavascriptInterface fun share(url: String) = main.post {
            val text = "Lumisong, a music visualizer: $url\nAndroid app: $APK_PAGE"
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Share Lumisong"))
        }
        @JavascriptInterface fun version(): String = packageManager.getPackageInfo(packageName, 0).versionName ?: ""
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val APK_PAGE = "https://download.arizerner.com/glowmix/android/"
    }
}
