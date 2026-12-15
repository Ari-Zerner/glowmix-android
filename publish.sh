#!/bin/bash
# Publish a fully green CI build: the APK to the Keel app store (download.arizerner.com; the Keel app installs and updates
# it for Ari), and the web version plus the same APK to Vercel (project glowmix, https://app.arizerner.com/glowmix/) for
# laptops and friends. Refuses a run that isn't green (page tests + emulator smoke test). Usage: publish.sh [RUN_ID]
# publish.sh --web RUN_ID: the web version only, once that run's page tests passed; the site keeps serving the
# Android app already in the Keel store (iterate on the web, catch Android up later: Ari, #visualizer 6961).
set -euo pipefail
cd "$(dirname "$0")"
REPO=Ari-Zerner/glowmix-android
WEB_ONLY=; [ "${1:-}" = --web ] && { WEB_ONLY=1; shift; }
R=${1:-$(gh run list -R $REPO -L 1 --status success --json databaseId -q '.[0].databaseId')}
if [ -n "$WEB_ONLY" ]; then
  [ "$(gh run view "$R" -R $REPO --json jobs -q '.jobs[] | select(.name=="web") | .conclusion')" = success ] || { echo "refusing: run $R's page tests aren't green" >&2; exit 1; }
else
  [ "$(gh run view "$R" -R $REPO --json conclusion -q .conclusion)" = success ] || { echo "refusing: run $R isn't green" >&2; exit 1; }
fi
SHA=$(gh run view "$R" -R $REPO --json headSha -q .headSha)
J=$(mktemp); SITE=$(mktemp -d); APKDIR=$(mktemp -d); trap 'rm -rf "$J" "$SITE" "$APKDIR"' EXIT
if [ -n "$WEB_ONLY" ]; then
  U=$(curl -fsS https://download.arizerner.com/glowmix/android/latest.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])')
  F=$APKDIR/current.apk; curl -fsS -o "$F" "$U"; N="web-$(echo "$SHA" | cut -c1-7)"
else
  APK=$(./sign.sh "$R" | tail -1); N=$(gh run view "$R" -R $REPO --json number -q .number)
  F=$(dirname "$APK")/Lumisong-0.1.$N.apk; cp "$APK" "$F"
  printf '{"versionCode": %s, "versionName": "0.1.%s", "url": "https://download.arizerner.com/glowmix/android/Lumisong-0.1.%s.apk"}\n' "$N" "$N" "$N" > "$J"
  app-download publish glowmix --apk "$F" --latest "$J" --from "${FROM:-visualizer}"
fi

# Web: exactly the page CI tested (that commit's web/), plus the signed APK under a stable name.
git archive "$SHA" web | tar -x -C "$SITE" --strip-components=1
cp "$F" "$SITE/lumisong.apk"
# The Mac app: the newest green mac build (mac/, its own workflow), plus a one-line installer that skips the download warning.
MR=$(gh run list -R $REPO -w mac -L 1 --status success --json databaseId -q '.[0].databaseId')
if [ -n "$MR" ]; then gh run download "$MR" -R $REPO -n mac -D "$APKDIR/mac" && cp "$APKDIR/mac/Lumisong-mac.zip" "$SITE/Lumisong-mac.zip"; fi
cat > "$SITE/vercel.json" <<'J'
{ "headers": [
  { "source": "/glowmix.apk", "headers": [{ "key": "Content-Type", "value": "application/vnd.android.package-archive" },
    { "key": "Content-Disposition", "value": "attachment; filename=Glowmix.apk" }, { "key": "Cache-Control", "value": "no-cache" }] },
  { "source": "/(index.html|app.js|style.css|sound.js|clear.js|explain.js|sw.js|manifest.json|make-a-look.txt)?", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
  { "source": "/Lumisong-mac.zip", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
  { "source": "/mac.sh", "headers": [{ "key": "Content-Type", "value": "text/plain; charset=utf-8" }, { "key": "Cache-Control", "value": "no-cache" }] },
  { "source": "/(.*)", "headers": [{ "key": "X-Content-Type-Options", "value": "nosniff" }, { "key": "Referrer-Policy", "value": "no-referrer" }] }
] }
J
mkdir -p "$SITE/.vercel"
if [ -f .vercel-project.json ]; then cp .vercel-project.json "$SITE/.vercel/project.json"; else (cd "$SITE" && vercel link --yes --project glowmix >/dev/null 2>&1); fi
(cd "$SITE" && vercel deploy --prod --yes 2>&1 | tail -3)
[ -f .vercel-project.json ] || cp "$SITE/.vercel/project.json" .vercel-project.json
echo "$(date -u +%FT%TZ) published run $R (${WEB_ONLY:+web only, }$N, $SHA)" >> publish.log
