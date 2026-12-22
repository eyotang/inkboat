#!/bin/sh
set -eu
cd "$(dirname "$0")"
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
case "$data" in /*) ;; *) echo 'XDG_DATA_HOME must be absolute' >&2; exit 1;; esac
dir="$data/inkboat"
entry="$data/applications/local.easywriting.nsh.desktop"
icon="$data/icons/hicolor/256x256/apps/local.easywriting.nsh.png"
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
test -x inkboat && test -s nsh/bundle.nshc && test -s local.easywriting.nsh.png || exit 1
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
cp local.easywriting.nsh.png "$icon"
# Desktop entries are not shell scripts. Quote the absolute executable.
path=$(printf '%s' "$dir/inkboat" | sed 's/[%]/%%/g; s/[$`"\\]/\\\\&/g')
printf '[Desktop Entry]\nType=Application\nName=砚舟\nExec="%s"\nIcon=local.easywriting.nsh\nTerminal=false\nCategories=Office;WordProcessor;\n' "$path" >"$entry"
