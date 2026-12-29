#!/usr/bin/env bash
# Packs the Chrome extension for the Chrome Web Store. Usage: make-extension-zip.sh <file.zip>
# The store refuses "key" and gives an id of its own, see brandy/scripts/README.md.
set -euo pipefail
out=$(realpath "$1")
cp -r "$(dirname "$0")/../chrome-extension" "$(mktemp -d)/x" && cd "$_"
sed -i '/^  "key": /d' manifest.json
rm -f "$out"
zip -qr "$out" .
