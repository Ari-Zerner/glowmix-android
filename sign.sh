#!/bin/bash
# Sign a CI build (default: the latest fully green one, emulator test included) with the Glowmix key, which never
# leaves /root/.config/glowmix-android. Prints the signed APK's path. Usage: sign.sh [RUN_ID]
set -euo pipefail
REPO=Ari-Zerner/glowmix-android
R=${1:-$(gh run list -R $REPO -L 1 --status success --json databaseId -q '.[0].databaseId')}
OUT=/root/.cache/glowmix-android/$R; rm -rf "$OUT"; mkdir -p -m 700 "$OUT"
gh run download "$R" -R $REPO -n unsigned -D "$OUT/in" >/dev/null
zipalign -f -p 4 "$(ls "$OUT"/in/*.apk | head -1)" "$OUT/aligned.apk"
set -a; . /root/.config/glowmix-android/keystore.env; set +a
apksigner sign --ks /root/.config/glowmix-android/glowmix.keystore --ks-key-alias glowmix --ks-pass env:KEYSTORE_PASS --key-pass env:KEYSTORE_PASS \
  --out "$OUT/Glowmix-$R.apk" "$OUT/aligned.apk"
unset KEYSTORE_PASS
apksigner verify "$OUT/Glowmix-$R.apk"
echo "$OUT/Glowmix-$R.apk"
