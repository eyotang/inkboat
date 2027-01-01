#!/usr/bin/env bash
# Cargo RUSTC_WRAPPER for Linux packaging. Only a successful code generation
# counts. --check-cfg declarations and dependency metadata are not evidence.
set -euo pipefail
if [[ ${CARGO_PKG_NAME:-} != inkboat-voice ]]; then exec "$@"; fi

previous=
voice=no
link=no
pw=no
strict=no
for arg in "$@"; do
  case "$previous:$arg" in
    --crate-name:inkboat_voice|*:--crate-name=inkboat_voice) voice=yes ;;
    --cfg:inkboat_pw|*:--cfg=inkboat_pw) pw=yes ;;
    --cfg:inkboat_require_pw|*:--cfg=inkboat_require_pw) strict=yes ;;
    --emit:*link*|*:--emit=*link*) link=yes ;;
  esac
  previous=$arg
done
if [[ $voice != yes || $link != yes ]]; then exec "$@"; fi
"$@"
echo "inkboat-voice: inkboat_pw=$pw inkboat_require_pw=$strict"
if [[ $pw != yes || $strict != "${INKBOAT_EXPECT_STRICT:?}" ]]; then
  echo "Unexpected PipeWire flags on inkboat-voice" >&2
  exit 1
fi
touch "${INKBOAT_VOICE_PROOF:?}"
