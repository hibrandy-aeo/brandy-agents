// Puts the part for Claude Code into one file: bun build.js <file>
// Anthropic's SDK stays out of it. In its place comes a line that loads it from the user's data folder.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SDK = '@anthropic-ai/claude-agent-sdk';
const here = import.meta.dirname;
const [, version, integrity] = readFileSync(path.join(here, 'bun.lock'), 'utf8').match(
  /"@anthropic-ai\/claude-agent-sdk@([\d.]+)".*"(sha512-[^"]+)"/
);
const names = Object.keys(await import(import.meta.resolve(SDK, import.meta.resolve('@agentclientprotocol/claude-agent-acp'))));

const { outputs } = await Bun.build({
  entrypoints: [path.join(here, 'src/run.js')],
  target: 'bun',
  plugins: [
    {
      name: 'sdk-from-npm',
      setup(build) {
        build.onResolve({ filter: new RegExp(`^${SDK}$`) }, () => ({ path: SDK, namespace: 'from-npm' }));
        build.onLoad({ filter: /./, namespace: 'from-npm' }, () => ({
          loader: 'js',
          contents: `import { pathToFileURL } from 'node:url';
import { getSdk } from ${JSON.stringify(path.join(here, 'src/sdk.js'))};
const file = await getSdk(${JSON.stringify({ version, integrity })}, process.env.BRANDY_CONFIG_DIR);
export const { ${names.join(', ')} } = await import(pathToFileURL(file));`,
        }));
      },
    },
  ],
});
await Bun.write(process.argv[2], outputs[0]);
