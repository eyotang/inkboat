#!/bin/sh
set -eu
cd "$(dirname "$0")"
check_audio() {
  if ! command -v gst-inspect-1.0 >/dev/null 2>&1; then
    echo "找不到 gst-inspect-1.0，请检查 gstreamer、gst-plugins-base 和 gst-plugins-good。" >&2
    return 1
  fi
  if ! command -v timeout >/dev/null 2>&1; then
    echo "找不到 timeout，无法限时检查音频组件。" >&2
    return 1
  fi
  inspect_audio() {
    timeout -k 1s 2s gst-inspect-1.0 "$1" >/dev/null 2>&1 && return 0
    case $? in
      1|255) return 1 ;;
      124|137) problem="音频组件检查超时或中断，请稍后重试。" ;;
      *) problem="无法检查音频组件，请确认 gst-inspect-1.0 可用。" ;;
    esac
    return 2
  }
  missing=""
  problem=""
  for element in giostreamsrc decodebin audioconvert audioresample volume autoaudiosink wavparse mpegaudioparse mpg123audiodec; do
    inspect_audio "$element" && continue
    [ "$?" = 1 ] || break
    if [ "$element" = mpg123audiodec ]; then
      inspect_audio avdec_mp3 && continue
      [ "$?" = 1 ] || break
    fi
    missing="$missing $element"
  done
  if [ -n "$missing" ]; then
    echo "检查工具未检测到$missing，部分 WAV 或 MP3 可能无声。请补齐 gst-plugins-base 和 gst-plugins-good 后重试。" >&2
  fi
  if [ -n "$problem" ]; then
    echo "$problem" >&2
    return 1
  fi
  [ -z "$missing" ] || return 1
  echo "已检测到 WAV 和 MP3 播放组件，音频输出需另行试听。"
}
if [ "$#" = 1 ] && [ "$1" = --check-audio ]; then
  check_audio
  exit 0
fi
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
case "$data" in /*) ;; *) echo 'XDG_DATA_HOME must be absolute' >&2; exit 1;; esac
dir="$data/inkboat"
entry="$data/applications/local.inkboat.nsh.desktop"
icon="$data/icons/hicolor/256x256/apps/local.inkboat.nsh.png"
marker="$dir/.inkboat-package"
if [ -L "$dir" ] || { [ -e "$dir" ] && [ ! -f "$marker" ]; }; then
  echo "Unmanaged directory: $dir" >&2; exit 1
fi
if [ "${1:-}" = --uninstall ]; then
  [ -f "$marker" ] || exit 0
  rm -f "$entry" "$icon" "$dir/inkboat"
  rm -rf "$dir/nsh" "$dir/Licenses"
  rm -f "$marker"
  rmdir "$dir" 2>/dev/null || true
  exit 0
fi
test "$#" = 0 || exit 2
check_audio || echo "继续安装，稍后可执行 sh install.sh --check-audio 复查。" >&2
test -x inkboat && test -s nsh/bundle.nshc && test -s local.inkboat.nsh.png || exit 1
mkdir -p "$data" "$(dirname "$entry")" "$(dirname "$icon")"
stage=$(mktemp -d "$data/.inkboat-XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
cp -R inkboat nsh Licenses "$stage/"
if [ ! -d "$dir" ]; then
  mkdir "$dir"
  touch "$marker"
fi
# Only replace packaged files. Leave other files in this directory alone.
for item in nsh Licenses inkboat; do
  if [ -e "$dir/$item" ] || [ -L "$dir/$item" ]; then mv "$dir/$item" "$stage/old-$item"; fi
  mv "$stage/$item" "$dir/$item"
done
cp local.inkboat.nsh.png "$icon"
# Desktop entries are not shell scripts. Quote the absolute executable.
path=$(printf '%s' "$dir/inkboat" | sed 's/[%]/%%/g; s/[$`"\\]/\\\\&/g')
printf '[Desktop Entry]\nType=Application\nName=砚舟\nExec="%s"\nIcon=local.inkboat.nsh\nTerminal=false\nCategories=Office;WordProcessor;\n' "$path" >"$entry"
