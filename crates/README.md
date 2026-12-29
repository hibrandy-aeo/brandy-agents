These files are from [Goose](https://github.com/aaif-goose/goose) 1.64.0 and unchanged. The rest of the engine is not here, because the app uses its official release.

- `goose/acp-schema.json` and `acp-meta.json` describe how the app talks to the engine. `ui/goose-acp-client` makes its code from them.
- The files in `goose/src` hold instructions of the engine. A test checks that the app still finds the passages it shortens.
