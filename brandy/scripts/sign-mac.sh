#!/usr/bin/env bash
# Ad-hoc signs a packaged Mac app from any system, so Apple Silicon will run it.
# This is not a Developer ID signature: macOS still warns on first open. Usage: sign-mac.sh <App.app>
set -euo pipefail
app=$1; here=$(cd "$(dirname "$0")/../.." && pwd)
# cua-driver keeps the Developer ID signature of its makers, which its screen permissions need.
for f in goose brandy-tools llama-metal-m1; do
  program="$app/Contents/Resources/bin/$f"
  [ ! -f "$program" ] || rcodesign sign "$program"
done
rcodesign sign --exclude 'Contents/Resources/bin/cua-driver' --entitlements-xml-path "$here/ui/desktop/entitlements.plist" "$app"
