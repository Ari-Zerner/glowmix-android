# Lumisong

A music visualizer: every look is its own WebGL shader.

- **Web:** https://app.arizerner.com/lumisong/. Listens to a shared tab or system audio where the browser allows it, or the
  microphone.
- **Android:** `com.arizerner.glowmix`, the same page in a WebView, fed the phone's mixed output through
  `android.media.audiofx.Visualizer` (session 0, needs RECORD_AUDIO), so any player works, Bluetooth output included. Song
  titles come from MediaSessionManager (optional notification access).
- **Mac:** `mac/`, a small Swift wrapper around the page that hears system audio through a Core Audio process tap (macOS 14.2+).

## How it's built

- `web/sound.js`: one analysis for every look (1,024-point FFT, 64 log bands 40 Hz-16 kHz, auto gain, beats, notes, room-sound
  measures and a few minutes of history).
- `web/clear.js`: the looks, each a WebGL2 fragment shader with feedback. Grammar: colour = pitch, size = loudness,
  rings/flashes = beats. Thumbnails: `tools/clear-thumbs/thumbs.py`.
- `web/explain.js`: the "How it works" pages. `web/make-a-look.txt`: the guide for writing your own look.
- Android: `Tracks.kt` follows the media session (title, art, play/pause/next/previous); `audioRoute()` spots Bluetooth for the
  picture delay.

## Build and test

Push to main: GitHub runs the page tests (`tests/web_test.py`, headless Chromium, browser mode and a stubbed Android bridge),
builds the APK, and runs `ci/e2e.sh` on an emulator. The `mac` workflow builds the Mac app. `publish.sh` signs and releases a
green run (it needs the maintainer's signing key and deploy access).

The app runs entirely from bundled files; user data is only favourites and settings in local storage.
