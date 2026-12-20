#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="${1:?需要签名版应用}"
dest="${2:-$HOME/Applications/Livsyn/灵生.app}"
id=org.livsyn.assistant
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' Info.plist)" == "$id" ]]
if [[ -e "$dest" ]]; then
    [[ -d "$dest" && ! -L "$dest" ]] || exit 1
    old=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$dest/Contents/Info.plist")
    [[ "$old" == "$id" || "$old" == org.livsyn.desktop ]] || { echo "目标不是灵生，停止安装"; exit 1; }
    if pgrep -x Livsyn >/dev/null; then echo "请先退出灵生再更新"; exit 1; fi
fi
fp=$(bash ./setup-signing.sh)
req="identifier \"$id\" and certificate leaf = H\"$fp\""
if [[ "${old:-}" == "$id" ]]; then
    codesign --verify --strict -R="$req" "$dest" || { echo "已安装版本的签名不匹配，停止更新"; exit 1; }
fi
codesign --verify --strict -R="$req" "$app"
mkdir -p "$(dirname "$dest")"
stage=$(mktemp -d "$(dirname "$dest")/.livsyn.XXXXXXXX")
trap 'if [[ ! -d "$stage/old" ]]; then rm -rf "$stage"; fi' EXIT
ditto --norsrc --noextattr "$app" "$stage/new.app"
xattr -d com.apple.FinderInfo "$stage/new.app" 2>/dev/null || true
codesign --verify --strict -R="$req" "$stage/new.app"
if [[ -d "$dest" ]]; then mv "$dest" "$stage/old"; fi
if ! mv "$stage/new.app" "$dest" || ! codesign --verify --strict -R="$req" "$dest"; then
    if [[ -d "$stage/old" && ! -e "$stage/new.app" ]]; then mv "$dest" "$stage/new.app"; fi
    if [[ -d "$stage/old" && ! -e "$dest" ]]; then mv "$stage/old" "$dest"; fi
    exit 1
fi
rm -rf "$stage/old"
echo "已安装并验证灵生 $dest"
