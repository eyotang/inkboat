#!/bin/sh
set -eu
cd "$(dirname "$0")"
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
case "$data" in /*) ;; *) echo 'XDG_DATA_HOME must be absolute' >&2; exit 1;; esac
dir="$data/inkboat"
entry="$data/applications/local.easywriting.nsh.desktop"
icon="$data/icons/hicolor/256x256/apps/local.easywriting.nsh.png"
if [ "${1:-}" = --uninstall ]; then
  rm -f "$entry" "$icon" "$dir/inkboat"
  if [ -f "$dir/.inkboat-package" ]; then
    rm -rf "$dir/nsh" "$dir/Licenses"
    rm -f "$dir/.inkboat-package"
    rmdir "$dir" 2>/dev/null || true
  fi
  exit 0
fi
test -x inkboat && test -s nsh/bundle.nshc || exit 1
mkdir -p "$data" "$(dirname "$entry")" "$(dirname "$icon")"
if [ -e "$dir" ] && [ ! -f "$dir/.inkboat-package" ]; then
  echo "Unmanaged directory: $dir" >&2; exit 1
fi
stage=$(mktemp -d "$data/.inkboat-XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/new"
cp -R inkboat nsh Licenses "$stage/new/"
touch "$stage/new/.inkboat-package"
if [ -d "$dir" ]; then mv "$dir" "$stage/previous"; fi
if ! mv "$stage/new" "$dir"; then
  if [ -d "$stage/previous" ]; then mv "$stage/previous" "$dir"; fi
  exit 1
fi
cp local.easywriting.nsh.png "$icon"
# Desktop entries are not shell scripts. Quote the absolute executable.
path=$(printf '%s' "$dir/inkboat" | sed 's/[%]/%%/g; s/[$`"\\]/\\\\&/g')
printf '[Desktop Entry]\nType=Application\nName=砚舟\nExec="%s"\nIcon=local.easywriting.nsh\nTerminal=false\nCategories=Office;WordProcessor;\n' "$path" >"$entry"
