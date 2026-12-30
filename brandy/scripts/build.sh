#!/usr/bin/env bash
# Packages the desktop app. Usage: HELPERS=<dir> build.sh linux-x64 | win32-x64 | darwin-arm64 | darwin-x64
# $HELPERS/<target>/ holds the programs that ship inside the app, see brandy/scripts/README.md.
set -euo pipefail
target=$1
root=$(cd "$(dirname "$0")/../.." && pwd)
app=$root/ui/desktop; bin=$app/src/bin; command=$app/src/command

# Programs made with another version can't read what they are sent on Windows.
bun=1.5.0
if [ "$(bun --version)" != "$bun" ] || ! grep -qaF "Bun v$bun" "${HELPERS:?}/$target"/brandy-tools*; then
  echo "brandy-tools and this script need bun $bun, see brandy/scripts/README.md" >&2
  exit 1
fi

# src/bin is packaged whole, so it must only hold files for this platform.
rm -f "$bin"/{goose,brandy-tools,cua-driver,featcode} "$bin"/llama-* "$bin"/*.exe "$bin"/*.cmd
install -m755 "${HELPERS:?}/$target"/* "$bin/"
rm -rf "$bin/claude" "$command"; mkdir "$bin/claude" "$command"
bun "$root/brandy/claude-agent/build.js" "$bin/claude/claude-agent.js"
if [ "$target" = win32-x64 ]; then
  x86_64-w64-mingw32-gcc -municode -Os -s -static -o "$bin/sh.exe" "$root/brandy/windows/sh.c"
  x86_64-w64-mingw32-gcc -municode -Os -s -static -o "$command/brandy.exe" "$root/brandy/windows/brandy.c"
  cp "$app"/src/platform/windows/bin/*.cmd "$bin/"
  cp "$root/brandy/claude-agent/bin/claude-agent-acp.cmd" "$root"/brandy/plan-agent/bin/*.cmd "$bin/claude/"
else
  install -m755 "$root/brandy/command/brandy" "$command/"
  install -m755 "$root/brandy/claude-agent/bin/claude-agent-acp" "$root"/brandy/plan-agent/bin/{pi,codex}-acp "$bin/claude/"
fi

node "$root/brandy/scripts/legal.mjs"

cd "$app"
pnpm run build-goose-acp-client >/dev/null
pnpm run i18n:compile >/dev/null
npx electron-forge package --platform "${target%-*}" --arch "${target#*-}"
if [ "$target" = win32-x64 ]; then
  # Shell scripts for the other systems.
  rm -f "$app"/out/*-win32-x64/resources/bin/{.gitkeep,jbang,node,node-launchers.test.ts,node-setup-common.sh,npx,uvx}
fi
ls "$app/out"
