# Marketing tools

Free marketing checks as an MCP server. No dependencies, accounts or paid services. Pages on private and local network addresses are refused.

`read_page` also reads files: Word, Excel and PowerPoint with the code in `src/files`, PDF with PDF.js in `vendor/pdfjs` (the legacy build of pdfjs-dist, unchanged). A PDF is read by a second, short run of this program (`brandy-tools pdf <file> <characters>`), so its memory is free again afterwards.

- Test: `node --test test/*.test.js`
- Compile: `bun build src/server.js --compile --minify --target=bun-windows-x64 --outfile brandy-tools.exe` (also `bun-darwin-arm64`, `bun-darwin-x64`, `bun-linux-x64`)
