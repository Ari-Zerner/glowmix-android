#!/bin/bash
# Runs on GitHub's throwaway emulator only: installs the app, grants the audio permission, plays a tone through the
# media stream, and checks from the app's heartbeat log that the visualizer draws and the output-mix capture hears it.
# Usage: e2e.sh APK OUTDIR
set -uo pipefail
APK=$1; OUT=$2; mkdir -p "$OUT"; PKG=com.arizerner.glowmix; FAILED=0
case "$(adb get-serialno)" in emulator-*) ;; *) echo "not an emulator, refusing" >&2; exit 2 ;; esac
ok() { echo "ok   $1"; }; bad() { echo "FAIL $1"; FAILED=1; }
# The software-rendered emulator sometimes shows "<app> isn't responding" for System UI; it eats key presses. Tap Wait.
noanr() { local b; b=$(adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml | grep -oE 'text="Wait"[^>]*bounds="[^"]*"' | grep -oE '[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+' | tr -c '0-9\n' ' ')
    [ -n "$b" ] && { set -- $b; echo "(dismissed a not-responding dialog)"; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)); sleep 2; }; true; }
beats() { adb logcat -d -s Glowmix:I | grep heartbeat; }
num() { beats | tail -1 | grep -oE "$1"'[\\"]*:[0-9]+' | grep -oE '[0-9]+$'; }   # a field of the latest heartbeat

# The cached snapshot was saved after first-boot churn, so a short settle is enough; the load loop relaunches if needed.
sleep 10
adb install -r "$APK" >/dev/null || { echo "install failed"; exit 1; }
adb shell pm grant $PKG android.permission.RECORD_AUDIO
adb shell settings put secure immersive_mode_confirmations confirmed
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity >/dev/null
# The emulator draws WebGL in software, so give it up to 90 s to load and settle.
for ((k = 0; k < 18; k++)); do sleep 5
    adb shell pidof $PKG >/dev/null || { echo "(app was killed while loading; relaunching)"; adb shell am start -W -n $PKG/.MainActivity >/dev/null; }
    f=$(num f); [ "${f:-0}" -gt 30 ] && break; done
adb exec-out screencap -p > "$OUT/main.png"
adb logcat -d > "$OUT/logcat-start.txt"
if grep -q "visualizer ok" "$OUT/logcat-start.txt"; then ok "output-mix capture starts"; else bad "output-mix capture starts: $(grep -m1 'visualizer failed' "$OUT/logcat-start.txt")"; fi
if [ "${f:-0}" -gt 30 ]; then ok "the visualizer draws ($f frames)"; else bad "the visualizer draws: $(beats | tail -1)"; fi
CRASH="Process: $PKG|Glowmix : (js: .*(Error|Uncaught)|load error)"
if grep -qE "$CRASH" "$OUT/logcat-start.txt"; then bad "no crashes or JS errors: $(grep -m1 -E "$CRASH" "$OUT/logcat-start.txt")"; else ok "no crashes or JS errors"; fi
adb shell pidof $PKG >/dev/null && ok "still running" || bad "still running"

# A tone played as music (standing in for Spotify) must reach the visualizer through the output-mix capture.
[ "$(num e)" -lt 40 ] && ok "quiet before music plays" || bad "quiet before music plays: $(beats | tail -1)"
adb shell cmd media_session volume --stream 3 --set 10 >/dev/null 2>&1
adb shell am broadcast -n $PKG/.ToneReceiver --ei secs 60 >/dev/null
e=0; for ((k = 0; k < 10; k++)); do sleep 5; e=$(num e); [ "${e:-0}" -gt 40 ] && break; done
if [ "${e:-0}" -gt 40 ]; then ok "hears music playing (energy $e)"; else bad "hears music playing: $(beats | tail -1)"; fi
adb exec-out screencap -p > "$OUT/music.png"
adb logcat -d -s Glowmix:I | grep -E "tone|heartbeat" | tail -8

# Back with nothing open leaves the app; reopening works.
noanr
adb shell input keyevent KEYCODE_BACK
left=0; for ((k = 0; k < 20; k++)); do sleep 1; adb shell dumpsys activity activities | grep -q "topResumedActivity.*$PKG" || { left=1; break; }; done
adb exec-out screencap -p > "$OUT/after-back.png"; adb logcat -d -s Glowmix:I | grep "back:" | tail -2
[ $left = 1 ] && ok "Back leaves the app" || bad "Back leaves the app"
noanr; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 10
adb logcat -d -s Glowmix:I > "$OUT/logcat-reopen.txt"
[ "$(grep -c 'visualizer ok' "$OUT/logcat-reopen.txt")" -ge 2 ] && ok "capture restarts after reopening" || bad "capture restarts after reopening"

# Rotation keeps it running.
adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 1; sleep 4
adb exec-out screencap -p > "$OUT/landscape.png"
adb shell pidof $PKG >/dev/null && ok "survives rotation" || bad "survives rotation"
adb shell settings put system user_rotation 0
adb logcat -d > "$OUT/logcat-all.txt"
exit $FAILED
