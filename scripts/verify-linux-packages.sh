#!/usr/bin/env bash
# Run on an isolated Ubuntu CI machine.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
sudo dpkg -i release-assets/*.deb
desktop-file-validate /usr/share/applications/local.easywriting.nsh.desktop
dir=$(mktemp -d)
export HOME="$dir/home" XDG_DATA_HOME="$dir/desktop data" GSK_RENDERER=cairo
mkdir -p "$HOME"
smoke() {
  ldd "$1" > "$dir/deps"
  if grep 'not found' "$dir/deps"; then exit 1; fi
  xvfb-run -a bash -eu -c '
    "$1" &
    pid=$!
    trap "kill $pid 2>/dev/null || true" EXIT
    timeout 30s xdotool search --sync --onlyvisible --pid "$pid" --name ".*"
    sleep 3
    kill -0 "$pid"
  ' verify "$1"
}
smoke /usr/bin/inkboat
tar xzf release-assets/*omarchy*.tar.gz -C "$dir"
installer=$(find "$dir" -name install.sh -type f)
sh "$installer"
desktop-file-validate "$XDG_DATA_HOME/applications/local.easywriting.nsh.desktop"
smoke "$XDG_DATA_HOME/inkboat/inkboat"
sh "$installer"
sh "$installer" --uninstall
test ! -e "$XDG_DATA_HOME/inkboat/inkboat"
