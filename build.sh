#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
dest="${1:-$HOME/Applications/LivsynMulti/灵生多模型.app}"
id=org.livsyn.multimodel
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' Info.plist)" == "$id" ]]
fp=$(bash ./setup-signing.sh)
req="identifier \"$id\" and certificate leaf = H\"$fp\""
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app="$tmp/灵生多模型.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$tmp/AppIcon.iconset"
cp Info.plist "$app/Contents/"
cp src/{route.py,voice.py,index.html,ui.js,ui.css} "$app/Contents/Resources/"
swift icon.swift "$tmp/AppIcon.iconset" "$app/Contents/Resources/logo.png"
iconutil -c icns "$tmp/AppIcon.iconset" -o "$app/Contents/Resources/AppIcon.icns"
swiftc -swift-version 5 -O -target "$(uname -m)-apple-macos14.0" src/*.swift -o "$app/Contents/MacOS/LivsynMulti"
codesign --force --timestamp=none --sign "$fp" -r="designated => $req" "$app"
codesign --verify --strict -R="$req" "$app"
bash ./deploy.sh "$app" "$dest"
