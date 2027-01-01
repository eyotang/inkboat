#!/usr/bin/env bash
# Exercise the old updater's dpkg -i path without installing on the runner.
# Neither archive may have maintainer scripts. Use only private dpkg databases.
set -euo pipefail
export LC_ALL=C
old=$1
next=$2
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
test "$(dpkg-deb -f "$old" Version)" = 1.0.17
test "$(dpkg-deb -f "$next" Pre-Depends)" = libasound2t64
for deb in "$old" "$next"; do
  test "$(dpkg-deb -f "$deb" Package)" = inkboat
  test "$(dpkg-deb --ctrl-tarfile "$deb" | tar tf - | grep -v '^\./$')" = ./control
done
dpkg-deb -x "$next" "$work/image"
readelf -d "$work/image/usr/lib/inkboat/inkboat" > "$work/dynamic"
grep -F 'Shared library: [libasound.so.2]' "$work/dynamic"
# Do not include any recommended packages in the model. The real installation
# and launch with the runner's runtime libraries is tested separately.
for case in fresh upgrade missing; do
  root=$work/$case
  db=$root/var/lib/dpkg
  mkdir -p "$db"/{updates,info,triggers}
  for dep in libgtk-4-1 libwebkitgtk-6.0-4 sqlite3 libglib2.0-0t64 libasound2t64; do
    if [[ $case == missing && $dep == libasound2t64 ]]; then continue; fi
    dpkg-query -W -f='Package: ${Package}\nStatus: ${Status}\nArchitecture: ${Architecture}\nVersion: ${Version}\nMaintainer: test <test@example.invalid>\nDescription: fixture\n\n' "$dep"
  done > "$db/status"
  install_deb() { dpkg --force-not-root --root="$root" -i "$1"; }
  version() { dpkg-query --admindir="$db" -W -f='${Version} ${Status}' inkboat; }
  if [[ $case != fresh ]]; then
    install_deb "$old"
    test "$(version)" = '1.0.17 install ok installed'
  fi
  app=$root/usr/lib/inkboat
  if [[ $case == missing ]]; then
    find "$app" -type f -exec sha256sum {} + > "$work/original"
    if install_deb "$next" > "$work/attempt" 2>&1; then exit 1; fi
    grep -F 'libasound2t64' "$work/attempt"
    test "$(version)" = '1.0.17 install ok installed'
    sha256sum --quiet -c "$work/original"
  else
    install_deb "$next"
    test "$(version)" = "$(dpkg-deb -f "$next" Version) install ok installed"
    diff -qr "$work/image/usr/lib/inkboat" "$app"
  fi
done
