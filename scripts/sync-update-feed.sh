#!/usr/bin/env bash
# Run with a dedicated, disposable app-update checkout. Never change other apps.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
feed=$(cd "${1:?pass an app-update checkout}" && pwd)
test "$(git -C "$feed" rev-parse --show-toplevel)" = "$feed"
test -z "$(git -C "$feed" status --porcelain)"
tmp=$(mktemp -d)
trap 'rm -f "$tmp/release.json" "$tmp/latest.json" "$tmp/latest.json.sig"; rmdir "$tmp"' EXIT
test "$(gh api repos/eyotang/inkboat --jq .visibility)" = public
cd "$feed"
for attempt in 1 2 3; do
  git fetch --depth=1 origin main
  git switch --detach FETCH_HEAD
  test ! -L inkboat && test ! -L inkboat/latest.json || exit 1
  gh api repos/eyotang/inkboat/releases/latest > "$tmp/release.json"
  tag=$(jq -er '.tag_name | select(test("^v[0-9]+[.][0-9]+[.][0-9]+$"))' "$tmp/release.json")
  gh release download "$tag" -R eyotang/inkboat -p latest.json -p latest.json.sig -D "$tmp" --clobber
  node "$root/scripts/verify-update-feed.mjs" "$tmp"
  if [[ -f inkboat/latest.json ]]; then
    node --input-type=module - "$tmp/latest.json" <<'JS'
import { readFileSync } from "node:fs";
const version = path => JSON.parse(readFileSync(path)).version.split(".").map(Number);
const current = version("inkboat/latest.json"), next = version(process.argv[2]);
for (let i = 0; i < 3; i++) {
  if (current[i] > next[i]) throw Error("Refusing to downgrade the public feed");
  if (current[i] < next[i]) break;
}
JS
  fi
  mkdir -p inkboat
  cp "$tmp/latest.json" inkboat/latest.json
  git add -- inkboat/latest.json
  if git diff --cached --quiet; then exit 0; fi
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -m "Update InkBoat to $tag" -- inkboat/latest.json
  if git push origin HEAD:refs/heads/main; then exit 0; fi
  sleep "$attempt"
done
exit 1
