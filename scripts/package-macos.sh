#!/bin/bash
# Local ad-hoc build. Use a fresh directory to keep existing apps untouched.
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-".nsh/InkBoat-$(date +%Y%m%d-%H%M%S)"}
mkdir -p "$(dirname "$out")"
mkdir "$out"
nsh package --target macos --out "$out"
app="$out/砚舟 InkBoat.app"
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$(node --input-type=module -e 'import {bundledVersion} from "./src/core/release.ts";console.log(bundledVersion)')" || { echo "应用版本与更新面板不一致"; exit 1; }
icon="$app/Contents/Resources/AppIcon.icns"
setdir="$out/AppIcon.iconset"
iconutil -c iconset "$icon" -o "$setdir"
# NSH generates all sizes from inkboat-mark. Use the optical variant at 16pt.
for size in 16 32; do
  suffix=""
  if [[ $size == 32 ]]; then suffix="@2x"; fi
  sips -s format png -z "$size" "$size" assets/brand/inkboat-mark-small.svg \
    --out "$setdir/icon_16x16${suffix}.png" >/dev/null
done
iconutil -c icns "$setdir" -o "$icon"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
printf '%s\n' "$app"
