#!/bin/bash
# Local ad-hoc build. Use a fresh directory to keep existing apps untouched.
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-".nsh/砚舟-$(date +%Y%m%d-%H%M%S)"}
mkdir -p "$(dirname "$out")"
mkdir "$out"
out=$(cd "$out" && pwd)
runtime=${INKBOAT_PI_ROOT:-"/Applications/InkBoat.app/Contents/Resources/agent-pi"}
test "$(plutil -extract piVersion raw "$runtime/runtime.json")" = "1.3.0"
test "$(plutil -extract nodeVersion raw "$runtime/runtime.json")" = "22.21.1"
test "$(plutil -extract commit raw "$runtime/runtime.json")" = "48c8f322844087ff6cd80885f093ad44557647d1"
test -f "$runtime/pi/dist/bundle/index.js"
target=$(node scripts/mac-target.mjs)
(cd "$target" && nsh package --target macos --out "$out")
app="$out/InkBoat.app"
plutil -replace NSMicrophoneUsageDescription -string '仅在你点击麦克风录音后录制本地语音，供试听并随灵感保存。' "$app/Contents/Info.plist"
plutil -extract NSMicrophoneUsageDescription raw "$app/Contents/Info.plist" >/dev/null
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$(node --input-type=module -e 'import {bundledVersion} from "./src/core/release.ts";console.log(bundledVersion)')" || { echo "应用版本与更新面板不一致"; exit 1; }
test "$(plutil -extract CFBundleName raw "$app/Contents/Info.plist")" = InkBoat
for locale in zh-Hans zh-Hant; do
  strings="$app/Contents/Resources/$locale.lproj/InfoPlist.strings"
  for key in CFBundleName CFBundleDisplayName; do
    test "$(plutil -extract "$key" raw "$strings")" = 砚舟
  done
done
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
licenses="$app/Contents/Resources/Licenses"
mkdir -p "$licenses"
cp LICENSE vendor/*-LICENSE vendor/*-OFL "$licenses/"
cp assets/typing/README.md "$licenses/typing-sources.md"
# Package the pinned Pi SDK, Node and licenses. No original user state,
# platform extension, default skills or credentials enter this bundle.
agent="$app/Contents/Resources/agent-pi"
mkdir -p "$agent/bin"
cp "$runtime/runtime.json" "$agent/"
cp -R "$runtime/pi" "$runtime/licenses" "$agent/"
if [[ $(lipo -archs "$runtime/bin/node") == arm64 ]]; then
  cp "$runtime/bin/node" "$agent/bin/"
else
  lipo -thin arm64 "$runtime/bin/node" -output "$agent/bin/node"
fi
chmod 755 "$agent/bin/node"
codesign --force --sign - --identifier local.inkboat.nsh.pi "$agent/bin/node"
codesign --verify --strict "$agent/bin/node"
INKBOAT_PI_ROOT="$agent" node --test tests/pi.spec.mjs
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
ditto -c -k --keepParent "$app" "$out/InkBoat.zip"
unzip -tq "$out/InkBoat.zip"
printf '%s\n' "$app"
