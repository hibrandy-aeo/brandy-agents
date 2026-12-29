# The desktop app

An Electron app with React. It started as the desktop app of [Goose](https://github.com/aaif-goose/goose) 1.64.0 and talks to the official Goose engine, which it starts by itself.

- `src/main.ts` starts the app, `src/renderer.tsx` starts the window.
- `src/brandy` runs outside the window: files, models, updates, sign-ins.
- `src/components/brandy` is what the user sees.

## Start it while you work on it

1. `pnpm install` in the folder above.
2. Put the programs for your system in `src/bin`, see [brandy/scripts/README.md](../../brandy/scripts/README.md). At least `goose` and `brandy-tools` are needed.
3. `pnpm run start`

To package the app, use `brandy/scripts/build.sh`.
