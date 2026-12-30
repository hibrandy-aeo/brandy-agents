# Building Brandy Agents

`HELPERS=<dir> brandy/scripts/build.sh <target>` packages the app into `ui/desktop/out`.
Targets: `linux-x64`, `win32-x64`, `darwin-arm64`, `darwin-x64`.

`$HELPERS/<target>/` holds these programs (with `.exe` on Windows):

| Program | Where it comes from |
| --- | --- |
| `goose` | npm package `@aaif/goose-binary-<target>`, version 1.64.0, unmodified |
| `brandy-tools` | `cd brandy/marketing-tools && bun build --compile --target=bun-<os>-<arch>-baseline src/main.js --outfile brandy-tools` (no `-baseline` for `darwin-arm64`). Needs bun 1.5.0: programs made with 1.4.5 can’t read what they are sent on Windows |
| `cua-driver` | PyPI package `cua-driver`; Windows also needs `cua-driver-uia.exe`. An empty file is enough on Linux |
| `uv`, `uvx` | Windows only, from the uv release |
| `llama-<vulkan, cpu or metal>-<processor>`, `featcode` | llama.cpp b13499, the `llama-app` builds and `featcode` from the bucket `ggml-org/install.sh` on huggingface.co. `featcode` prints what the processor can do, `localPrograms.ts` picks the build. Not on `darwin-x64` |

For Windows, `node brandy/scripts/get-helpers.mjs <dir>` fetches all of them and builds `brandy-tools`. It stops when a
file is not exactly the one we tested, so a new version needs its address and its SHA-256 there too.

`bun` must be on the path. `build.sh` bundles `brandy/claude-agent` with it into one file, which `brandy-tools` only
loads for a chat with Claude Code.

Windows also needs `x86_64-w64-mingw32-gcc`, which compiles `brandy/windows/sh.c`. The engine starts
the guardrail check with `sh`, and Windows has none.

## Chrome extension

`brandy/chrome-extension` ships inside the app. When the user connects Chrome, `chromeLink.ts` copies it to
the app's data folder and registers `brandy-tools`, which Chrome starts for our extension only. Raise
`version` in its `manifest.json` with each change: browsers that are open then load the new one by themselves.

The Chrome Web Store gives its own id. To move to the store:

1. `brandy/scripts/make-extension-zip.sh <file.zip>` and upload that file as a draft.
2. Copy the public key from the Package tab of the draft into `key` in `manifest.json`, on one line. The folder and the
   store then have the same id.
3. Put that id in `EXTENSION_IDS` in `chromeLink.ts` and in `marketing-tools/src/chrome/place.js`. A test compares them.
4. Once it is published, put its address in `STORE_URL` in `chromeLink.ts`. The app then opens the store instead of
   showing the steps for loading the folder.

## A new version

1. Raise `version` in `ui/desktop/package.json` and write what is new at the top of `ui/desktop/src/brandy/news.json`.
2. Build, and put the files in one folder, named `Brandy-Agents-<version>-` and then `windows-setup.exe`,
   `windows-x64.zip`, `mac-arm64.zip`, `mac-x64.zip` or `linux-x64.zip`.
3. `node brandy/scripts/make-update.mjs <folder>` writes `updates.json` next to them.

That folder is a place for updates. Installed apps look at `PUBLIC_PLACE` in `ui/desktop/src/brandy/updates.ts`,
or at the folder or web address that is set in Settings, Updates. The files of a GitHub release work too:
`https://github.com/<owner>/<name>/releases/latest/download`.

## Microsoft Store

`make-msix.mjs` packs the finished Windows app for the Store, which signs it for free. It is the same app: started from
the Store package, `process.windowsStore` is true, and `microsoftStore.ts` leaves updates, the start with Windows and the
removal to Windows. What the package may do is in `brandy/windows/store/package/AppxManifest.xml`. On Windows, with the
Windows SDK on the path:

`STORE_NAME=<name> STORE_PUBLISHER=<publisher> node brandy/scripts/make-msix.mjs "<app folder>" <file.msix>`

Both values are in Partner Center under Product identity.

`try-windows.ps1` installs the setup or the Store package on a clean Windows, starts the app, takes a picture and removes
it again. GitHub runs it, see `.github/workflows/windows.yml` in the public code.

Needs Node 24 and pnpm 10.30.0. Sign Mac builds with `brandy/scripts/sign-mac.sh "<App.app>"`.

## Terminal and VS Code

`brandy/windows/brandy.c` (Windows) and `brandy/command/brandy` (Mac and Linux) are the command `brandy`. It stands
alone in `resources/command`, because the app puts that folder on the user's PATH. It starts `brandy-tools cli`, whose
code is in `brandy/marketing-tools/src/cli`.

`brandy/vscode-extension` ships inside the app, which packs it into a `.vsix` and hands that to VS Code. Raise `version`
in its `package.json` with each change: the app then replaces the older one at its next start.

Both reach the app through a named pipe (a socket on Mac and Linux) with a random key in `brandy/outside.json` in the
app's data folder. The app side is `ui/desktop/src/brandy/outside` and `ui/desktop/src/components/brandy/outside`.
