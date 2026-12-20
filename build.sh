#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
dest="${1:-$HOME/Applications/Livsyn/灵生.app}"
id=org.livsyn.assistant
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' Info.plist)" == "$id" ]]
fp=$(bash ./setup-signing.sh)
req="identifier \"$id\" and certificate leaf = H\"$fp\""
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app="$tmp/灵生.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$tmp/AppIcon.iconset"
cp Info.plist "$app/Contents/"
cp -R sim "$app/Contents/Resources/"
cp src/{workspace.py,route.py,voice.py,index.html,teaching.js,demo.js,ui.js,ui.css} "$app/Contents/Resources/"
python3 - "$app/Contents/Resources" <<'PYBUILD'
import ast,re,sys,zipfile
from pathlib import Path
root=Path(sys.argv[1])
guide=(root/'sim/sim/guide.js').read_text()
# Only export the shared action grammar. Scene descriptions stay on screen.
commands=ast.literal_eval(re.search(r'export const controls = (\[.*?\])\.join',guide,re.S)[1])
(root/'controls.txt').write_text('\n'.join(commands))
with zipfile.ZipFile(root/'sim/data/C2R-teaching.zip') as archive:
    archive.extractall(root)
(root/'C2R-teaching').rename(root/'示教素材')
(root/'sim/data/C2R-teaching.zip').unlink()
PYBUILD
swift icon.swift "$tmp/AppIcon.iconset" "$app/Contents/Resources/logo.png"
iconutil -c icns "$tmp/AppIcon.iconset" -o "$app/Contents/Resources/AppIcon.icns"
swiftc -swift-version 5 -O -target "$(uname -m)-apple-macos14.0" src/*.swift -o "$app/Contents/MacOS/Livsyn"
codesign --force --timestamp=none --sign "$fp" -r="designated => $req" "$app"
codesign --verify --strict -R="$req" "$app"
bash ./deploy.sh "$app" "$dest"
