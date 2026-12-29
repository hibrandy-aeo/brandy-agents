// Packs the finished Windows app for the Microsoft Store, which signs it.
// Use: STORE_NAME=<Package/Identity/Name> STORE_PUBLISHER=<Package/Identity/Publisher> \
//      node brandy/scripts/make-msix.mjs <packaged app folder> <new file.msix>
// Both values are in Partner Center under Product identity. makeappx and makepri come with the
// Windows SDK. MAKEAPPX and MAKEPRI say where they are when they are not on the path.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [app, out] = process.argv.slice(2).map((name) => path.resolve(name));
const {
  STORE_NAME,
  STORE_PUBLISHER,
  MAKEAPPX = "makeappx",
  MAKEPRI = "makepri",
} = process.env;
if (!out || !STORE_NAME || !STORE_PUBLISHER)
  throw new Error("See the first lines of this file.");

const store = fileURLToPath(new URL("../windows/store/", import.meta.url));
const { version } = JSON.parse(
  fs.readFileSync(
    new URL("../../ui/desktop/package.json", import.meta.url),
    "utf8",
  ),
);
// The Store wants a first number above 0 and keeps the last one for itself: 0.5.5 becomes 1.5.5.0.
const [major, minor, patch] = version.split(".").map(Number);
const values = {
  name: STORE_NAME,
  publisher: STORE_PUBLISHER.replace(/&/g, "&amp;").replace(/"/g, "&quot;"),
  version: `${major + 1}.${minor}.${patch}.0`,
};

const layout = `${out}.layout`;
const run = (program, args) =>
  execFileSync(program, args, { cwd: layout, stdio: "inherit" });
fs.rmSync(layout, { recursive: true, force: true });
fs.cpSync(path.join(store, "package"), layout, { recursive: true });
const manifest = path.join(layout, "AppxManifest.xml");
fs.writeFileSync(
  manifest,
  fs
    .readFileSync(manifest, "utf8")
    .replace(/\{(\w+)\}/g, (_, key) => values[key]),
);

// The list of pictures by size. Made before the app is there, whose files it would list too.
const config = path.relative(layout, path.join(store, "priconfig.xml"));
run(MAKEPRI, [
  "new",
  "/pr",
  ".",
  "/cf",
  config,
  "/mn",
  "AppxManifest.xml",
  "/of",
  "resources.pri",
  "/o",
]);

fs.cpSync(app, path.join(layout, "app"), { recursive: true });
fs.rmSync(out, { force: true });
run(MAKEAPPX, ["pack", "/d", ".", "/p", path.relative(layout, out), "/o"]);
fs.rmSync(layout, { recursive: true });
console.log(`${out}: ${STORE_NAME} ${values.version}`);
