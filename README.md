# Glowmix

A Milkdrop-style music visualizer (Butterchurn + its preset packs, MIT) for Ari and friends.

- **Web:** https://app.arizerner.com/glowmix/ (Vercel project `glowmix`, https://glowmix.vercel.app). Listens to a shared tab
  (Spotify's web player) or system audio where Chrome allows it (Windows, ChromeOS), or the microphone.
- **Android:** `com.arizerner.glowmix`, the same page in a WebView, fed the phone's mixed output through
  `android.media.audiofx.Visualizer` (session 0, needs RECORD_AUDIO). Spotify included, and Bluetooth output too: the mix is
  read before it goes to the device. Song titles come from MediaSessionManager (optional notification access).
  Ari gets it from the Keel app store; friends get `glowmix.apk` from the web page (shown on Android browsers).

## Build and publish
Push to main: GitHub runs the page tests (`tests/web_test.py`, headless Chromium, browser mode and a stubbed Android bridge),
builds the APK, and runs `ci/e2e.sh` on an emulator (draws, hears a test tone played as music, Back, reopen, rotation).
`./publish.sh` (default: latest green run) signs with `/root/.config/glowmix-android` (never print), publishes to the Keel app
store (`app-download`) and deploys that commit's `web/` plus the signed APK to Vercel. Signing key: same forever.

## Failure and recovery
- **What can stop it:** Vercel (static files only, tiny traffic: well inside the free tier); download.arizerner.com for Ari's
  updates (the box). The app itself runs entirely offline from bundled files.
- **Second copy:** the code is in `Ari-Zerner/glowmix-android`; the signed APKs in `/root/.cache/glowmix-android/` and the store.
  User data is only favourites/settings in the browser's or app's local storage (nothing server-side to lose).
- **Noticing:** `publish.log` has one line per publish; the app logs a heartbeat (frames, input level) to logcat.
- **While broken:** the page shows a plain message if WebGL 2 is missing; with no audio it keeps animating and says
  "No sound yet".
- **Restore:** rerun `./publish.sh RUN_ID` for any green run; Vercel can also roll back to a previous deployment.

## Look names (`tools/looks/`)
Every preset has a plain name for what you see and tags for what in the music moves it (`web/looks.json`, built by
`node tools/looks/build.js`). `analyze.js` follows bass/mid/treble through each preset's equations to the motion they
drive (zoom, spin, shapes, colour…) into `reacts.json`; `render.py` (+ `sheets.py`) renders two thumbnails per preset
offline with synthetic music into contact sheets, from which the names in `names.tsv` were given by eye. A preset
missing from `names.tsv` falls back to its original title. New presets: render, name with `add.py`, rebuild.
