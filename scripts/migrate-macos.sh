#!/bin/bash
# Run before replacing InkBoat.app. Only copy a closed library to a fresh location.
set -euo pipefail
old="${1:-/Applications/InkBoat.app}"
plist="$old/Contents/Info.plist"
test "$(plutil -extract CFBundleExecutable raw "$plist")" = InkBoat
previous=$(plutil -extract CFBundleIdentifier raw "$plist")
[[ "$previous" =~ ^local\.[a-zA-Z0-9-]+\.nsh$ ]] || exit 1
current=$(plutil -extract id raw "$(dirname "$0")/../nsh.json")
[[ "$current" = local.inkboat.nsh ]] || exit 1
if [[ "$previous" = "$current" ]]; then exit 0; fi
check_closed() {
  if pgrep -x InkBoat >/dev/null; then
    echo '请先退出砚舟' >&2
    exit 1
  elif [[ $? -ne 1 ]]; then
    echo '无法核对应用进程，已停止迁移。' >&2
    exit 1
  fi
}
check_closed
support="$HOME/Library/Application Support"
source="$support/$previous"
dest="$support/$current"
if [[ ! -d "$source" ]]; then echo '没有可迁移的旧书库'; exit 0; fi
if [[ -L "$source" || -e "$dest" || -L "$dest" ]]; then
  echo '旧目录为链接或新目录已存在，已停止迁移。' >&2
  exit 1
fi
if [[ -n "$(find "$source" -type l -print -quit)" ]]; then
  echo '旧书库含符号链接，请先检查目录。' >&2
  exit 1
fi
umask 077
stage=$(mktemp -d "$support/.inkboat-migration.XXXXXX")
ditto "$source" "$stage/library"
diff -qr "$source" "$stage/library" >/dev/null
check_closed
mv -n "$stage/library" "$dest"
rmdir "$stage"
echo "已核对书库副本，原目录保留。"
