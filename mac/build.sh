#!/bin/bash
# Build Lumisong.app (universal, ad-hoc signed) and Lumisong-mac.zip. Runs on a Mac (CI: macos runner). Usage: build.sh VERSION
set -euo pipefail
cd "$(dirname "$0")"
V=${1:-0.1}
rm -rf build && mkdir -p build/Lumisong.app/Contents/{MacOS,Resources}
for arch in arm64 x86_64; do
  swiftc -O -target $arch-apple-macos14.2 Lumisong.swift -o build/Lumisong-$arch \
    -framework Cocoa -framework WebKit -framework CoreAudio -framework AudioToolbox
done
lipo -create build/Lumisong-arm64 build/Lumisong-x86_64 -output build/Lumisong.app/Contents/MacOS/Lumisong
sed "s/VERSION/$V/g" Info.plist > build/Lumisong.app/Contents/Info.plist
# Icon from the web app's icon.
if [ -f ../web/icon-512.png ]; then
  I=build/Lumisong.iconset; mkdir -p $I
  for s in 16 32 128 256 512; do
    sips -z $s $s ../web/icon-512.png --out $I/icon_${s}x${s}.png >/dev/null
    d=$((s*2)); [ $d -le 512 ] && sips -z $d $d ../web/icon-512.png --out $I/icon_${s}x${s}@2x.png >/dev/null
  done
  iconutil -c icns $I -o build/Lumisong.app/Contents/Resources/Lumisong.icns
fi
codesign --force --deep -s - build/Lumisong.app
codesign --verify --verbose build/Lumisong.app
(cd build && ditto -c -k --keepParent Lumisong.app Lumisong-mac.zip)
ls -la build/Lumisong-mac.zip
