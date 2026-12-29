// Fetches the programs that ship inside the Windows app from their makers and builds brandy-tools.
// Use: node brandy/scripts/get-helpers.mjs <folder>, then HELPERS=<folder> brandy/scripts/build.sh win32-x64
// Needs bun 1.5.0, tar and unzip. It stops when a file is not exactly the one we tested.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zstdDecompressSync } from "node:zlib";

const NPM = "https://registry.npmjs.org/@aaif/goose-binary-win32-x64/-";
const PYPI = "https://files.pythonhosted.org/packages";
const LLAMA =
  "https://huggingface.co/buckets/ggml-org/install.sh/resolve/b13499/x86_64/windows";

/** For each download the programs taken from it: the name inside it, our name, SHA-256 of the program. */
const DOWNLOADS = {
  [`${NPM}/goose-binary-win32-x64-1.64.0.tgz`]: [
    [
      "package/bin/goose.exe",
      "goose.exe",
      "e5ff706b6e9f77dd392bc22dd53b9f1072ef6e93e89247b7d19a362a218ed680",
    ],
  ],
  [`${PYPI}/e5/16/bc62f930928692056ba914de714ad467ba31406892eac18c0805599f95d9/cua_driver-0.79.3-py3-none-win_amd64.whl`]:
    [
      [
        "cua_driver/bin/cua-driver.exe",
        "cua-driver.exe",
        "3fb96bbfc4ab9ab417100c45656f22a7db75c1f2f0336c3813123d01b8a25184",
      ],
      [
        "cua_driver/bin/cua-driver-uia.exe",
        "cua-driver-uia.exe",
        "42af4cc40d3c28e578fdd9ee3f015cf9dcc90d5455ca81b49749a84612dbfecf",
      ],
    ],
  [`${PYPI}/bf/58/06a44d31faa6c149eb8ff52b5f8788a1a7ab49a99600d648c49c96d0f53d/uv-0.14.0-py3-none-win_amd64.whl`]:
    [
      [
        "uv-0.14.0.data/scripts/uv.exe",
        "uv.exe",
        "6f6a56ca3972fb9cee588969bb47ae8578c8a19e484eb3cb6bea3aeaca8f4646",
      ],
      [
        "uv-0.14.0.data/scripts/uvx.exe",
        "uvx.exe",
        "29eaf30d58106ec8f5512d15dc1015d2434e4e49602ce75c33dfe68e3d3c85f1",
      ],
    ],
  [`${LLAMA}/cpu/kkkkk/llama-app.exe.zst`]: [
    [
      "",
      "llama-cpu-kkkkk.exe",
      "0b6a7a20ffba6aacce267297c579eef6b0bba1332c2223516caa45460d5ff647",
    ],
  ],
  [`${LLAMA}/cpu/ylkkk/llama-app.exe.zst`]: [
    [
      "",
      "llama-cpu-ylkkk.exe",
      "d3e88d295e7517e9377e51186ad45194fcc9877f6c72f3c8c0e9f689f68d8fd4",
    ],
  ],
  [`${LLAMA}/vulkan/klxrk/llama-app.exe.zst`]: [
    [
      "",
      "llama-vulkan-klxrk.exe",
      "bab3778b4a290508328807d74db487bcbcf84b31545221de448cfe50a1ad3c13",
    ],
  ],
  [`${LLAMA}/vulkan/ylkkk/llama-app.exe.zst`]: [
    [
      "",
      "llama-vulkan-ylkkk.exe",
      "a7b66ef6ac32d79196b765b8c4f1c356f440be6897e55d35fc1d05330e1b923d",
    ],
  ],
  [`${LLAMA}/featcode.exe`]: [
    [
      "",
      "featcode.exe",
      "41cc65d016749063dab0c6a5e669357f80f2f310f11e685b288c6d4fb7567b98",
    ],
  ],
};

if (!process.argv[2]) throw new Error("See the first lines of this file.");
const folder = path.resolve(process.argv[2], "win32-x64");
fs.mkdirSync(folder, { recursive: true });

function open(url, file, inside) {
  const options = { maxBuffer: 2 ** 30 };
  if (url.endsWith(".tgz"))
    return execFileSync("tar", ["-xzOf", file, inside], options);
  if (url.endsWith(".whl"))
    return execFileSync("unzip", ["-p", file, inside], options);
  const data = fs.readFileSync(file);
  return url.endsWith(".zst") ? zstdDecompressSync(data) : data;
}

for (const [url, programs] of Object.entries(DOWNLOADS)) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const file = path.join(folder, "download");
  fs.writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  for (const [inside, name, sha256] of programs) {
    const program = open(url, file, inside);
    const found = createHash("sha256").update(program).digest("hex");
    if (found !== sha256)
      throw new Error(`${name} from ${url} is not the file we know: ${found}`);
    fs.writeFileSync(path.join(folder, name), program, { mode: 0o755 });
    console.log(`${name}: as expected`);
  }
  fs.rmSync(file);
}

execFileSync(
  "bun",
  [
    "build",
    "--compile",
    "--target=bun-windows-x64-baseline",
    "src/main.js",
    "--outfile",
    path.join(folder, "brandy-tools.exe"),
  ],
  {
    cwd: fileURLToPath(new URL("../marketing-tools/", import.meta.url)),
    stdio: "inherit",
  },
);
