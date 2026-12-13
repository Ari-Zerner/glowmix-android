#!/bin/bash
# Publish a fully green CI build: the APK to the Keel app store (download.arizerner.com; the Keel app installs and updates
# it for Ari), and the web version plus the same APK to Vercel (project glowmix, https://app.arizerner.com/glowmix/) for
# laptops and friends. Refuses a run that isn't green (page tests + emulator smoke test). Usage: publish.sh [RUN_ID]
set -euo pipefail
cd "$(dirname "$0")"
REPO=Ari-Zerner/glowmix-android
R=${1:-$(gh run list -R $REPO -L 1 --status success --json databaseId -q '.[0].databaseId')}
[ "$(gh run view "$R" -R $REPO --json conclusion -q .conclusion)" = success ] || { echo "refusing: run $R isn't green" >&2; exit 1; }
SHA=$(gh run view "$R" -R $REPO --json headSha -q .headSha)
APK=$(./sign.sh "$R" | tail -1); N=$(gh run view "$R" -R $REPO --json number -q .number)
J=$(mktemp); SITE=$(mktemp -d); trap 'rm -rf "$J" "$SITE"' EXIT
F=$(dirname "$APK")/Glowmix-0.1.$N.apk; cp "$APK" "$F"
printf '{"versionCode": %s, "versionName": "0.1.%s", "url": "https://download.arizerner.com/glowmix/android/Glowmix-0.1.%s.apk"}\n' "$N" "$N" "$N" > "$J"
app-download publish glowmix --apk "$F" --latest "$J" --from "${FROM:-scratch-visualizer}"

# Web: exactly the page CI tested (that commit's web/), plus the signed APK under a stable name.
git archive "$SHA" web | tar -x -C "$SITE" --strip-components=1
cp "$F" "$SITE/glowmix.apk"
cat > "$SITE/vercel.json" <<'J'
{ "headers": [
  { "source": "/glowmix.apk", "headers": [{ "key": "Content-Type", "value": "application/vnd.android.package-archive" },
    { "key": "Content-Disposition", "value": "attachment; filename=Glowmix.apk" }, { "key": "Cache-Control", "value": "no-cache" }] },
  { "source": "/(index.html|app.js|style.css)?", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
  { "source": "/(.*)", "headers": [{ "key": "X-Content-Type-Options", "value": "nosniff" }, { "key": "Referrer-Policy", "value": "no-referrer" }] }
] }
J
mkdir -p "$SITE/.vercel"
if [ -f .vercel-project.json ]; then cp .vercel-project.json "$SITE/.vercel/project.json"; else (cd "$SITE" && vercel link --yes --project glowmix >/dev/null 2>&1); fi
(cd "$SITE" && vercel deploy --prod --yes 2>&1 | tail -3)
[ -f .vercel-project.json ] || cp "$SITE/.vercel/project.json" .vercel-project.json
echo "$(date -u +%FT%TZ) published run $R (0.1.$N, $SHA)" >> publish.log
