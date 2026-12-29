// Stands between the agents' engine and the Claude Code on this computer. It starts the
// program that the user installed and signed in to, as it is, and never sees the sign-in.
import { readFileSync } from 'node:fs';
import { ndJsonStream } from '@agentclientprotocol/sdk/experimental/v2';
import { acpProtocolRouter } from '../node_modules/@agentclientprotocol/claude-agent-acp/dist/serve.js';
import { applyManagedPolicyEnv } from '../node_modules/@agentclientprotocol/claude-agent-acp/dist/managed-policy.js';
import { nodeToWebReadable, nodeToWebWritable } from '../node_modules/@agentclientprotocol/claude-agent-acp/dist/utils.js';
import { placesFrom } from './chats.js';
import { Gauge } from './gauge.js';
import { Sessions } from './session.js';
import { ToolCalls } from './tool-calls.js';

/** The engine's own keys are no business of the commands that Claude runs. */
const PRIVATE = /^(GOOSE_|BRANDY_TOOLS_|BRANDY_\w*KEY$)/;

const logger = { log: () => {}, error: (...args) => console.error(...args) };

export async function runClaude(configDir) {
  const places = placesFrom(process.env);
  for (const name of Object.keys(process.env)) if (PRIVATE.test(name)) delete process.env[name];
  process.env.CLAUDE_CODE_EXECUTABLE ||= readFileSync(process.env.BRANDY_CLAUDE_FILE, 'utf8').trim();
  await applyManagedPolicyEnv();
  // Only messages for the engine may go to stdout.
  console.log = console.info = console.warn = console.debug = console.error;
  process.on('unhandledRejection', (reason) => console.error(reason));

  const sessions = new Sessions(configDir, ...places);
  let agent;
  const wire = ndJsonStream(nodeToWebWritable(process.stdout), nodeToWebReadable(process.stdin));
  const calls = new ToolCalls();
  const gauge = new Gauge(configDir, sessions.job);
  const outgoing = new TransformStream({
    transform: (message, out) => {
      if (!gauge.read(message)) calls.pass(sessions.trust.offer(message)).forEach((passed) => out.enqueue(passed));
    },
  });
  outgoing.readable.pipeTo(wire.writable).catch((error) => console.error(error));
  const { closed } = acpProtocolRouter(logger, (created) => (agent = created), 'v1').connect({
    writable: outgoing.writable,
    readable: wire.readable.pipeThrough(
      new TransformStream({ transform: (message, out) => out.enqueue(sessions.prepare(sessions.trust.hear(message))) })
    ),
  });
  const leave = async () => {
    await agent?.dispose().catch((error) => console.error(error));
    sessions.close();
    process.exit(0);
  };
  closed.then(leave, leave);
  process.on('SIGTERM', leave);
  process.on('SIGINT', leave);
  process.stdin.resume();
}
