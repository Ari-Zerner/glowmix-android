#!/bin/sh
# Installs Lumisong for Mac into /Applications and opens it:  curl -fsSL https://app.arizerner.com/lumisong/mac.sh | sh
set -e
T=$(mktemp -d)
curl -fsSL https://app.arizerner.com/lumisong/Lumisong-mac.zip -o "$T/Lumisong-mac.zip"
ditto -x -k "$T/Lumisong-mac.zip" "$T"
rm -rf /Applications/Lumisong.app
mv "$T/Lumisong.app" /Applications/
xattr -dr com.apple.quarantine /Applications/Lumisong.app 2>/dev/null || true
rm -rf "$T"
open /Applications/Lumisong.app
echo "Lumisong is in Applications. Allow it to hear your Mac's sound when asked."
