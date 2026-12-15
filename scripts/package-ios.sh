#!/bin/bash
# Package only a built device product. Signing is performed later on the user's machine.
set -euo pipefail

if [[ $# != 2 || ! -d "$1" || "$1" != *.app || "$2" != *.ipa || -d "$2" ]]; then
  echo "Usage: bash scripts/package-ios.sh path/to/App.app path/to/RashFit.ipa" >&2
  exit 2
fi

scripts="$(cd "$(dirname "$0")" && pwd)"
stage="$(mktemp -d "${TMPDIR:-/tmp}/rashfit.XXXXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/Payload"
ditto --norsrc --noextattr --noacl "$1" "$stage/Payload/RashFit.app"
(
  cd "$stage"
  # Start with an empty archive every time. Info-ZIP retains UNIX executable modes.
  /usr/bin/zip -qryX RashFit.ipa Payload
)
python3 "$scripts/validate-ipa.py" "$stage/RashFit.ipa"
mkdir -p "$(dirname "$2")"
mv "$stage/RashFit.ipa" "$2"
shasum -a 256 "$2"
