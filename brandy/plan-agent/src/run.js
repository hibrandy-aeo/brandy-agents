// Starts the program of a plan as it is, with a home of its own, and passes messages both ways.
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import readline from 'node:readline';
import { placesFrom } from '../../claude-agent/src/chats.js';
import { Gauge } from '../../claude-agent/src/gauge.js';
import { homeOf, savedPlan, shareSkills } from './place.js';
import { Plan } from './plan.js';
import { VENDORS } from './vendors.js';

/** The engine's own keys are no business of the commands that an agent runs, and a key of the user would be charged instead of the plan. */
const PRIVATE = /^(GOOSE_|BRANDY_TOOLS_|BRANDY_\w*KEY$|(XAI|GEMINI|GOOGLE|GOOGLE_GENAI)_API_KEY$)/;

/** `program` is how to start this very program, for the check before each tool call. */
export async function runPlan(kind, configDir, program) {
  const [shared, services] = placesFrom(process.env);
  const vendor = VENDORS[kind];
  const saved = savedPlan(configDir, kind);
  const home = homeOf(configDir, kind);
  shareSkills(configDir, vendor.skills(home));
  vendor.prepare(home, { program, userHome: homedir() });

  const write = (stream) => (message) => stream.write(`${JSON.stringify(message)}\n`);
  let gauge;
  const engine = write(process.stdout);
  const plan = new Plan(kind, configDir, { shared, services }, {
    out: (message) => gauge.read(message) || engine(message),
    on: (message) => write(child.stdin)(message),
    signInBy: saved.signInBy,
  });
  gauge = new Gauge(configDir, plan.job);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !PRIVATE.test(name)));
  const child = spawn(saved.file, vendor.args(home, plan), {
    env: { ...env, ...vendor.env(home), ...saved.env, BRANDY_CONFIG_DIR: configDir, BRANDY_PLAN_DIR: plan.dir },
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const leave = (code = 0) => {
    child.kill();
    plan.close();
    process.exit(code);
  };
  child.on('error', (error) => {
    console.error(error);
    leave(1);
  });
  child.on('exit', () => leave());
  child.stdin.on('error', () => {});
  const listen = (input, take) =>
    readline.createInterface({ input }).on('line', async (line) => {
      try {
        await take(JSON.parse(line));
      } catch (error) {
        console.error(error);
      }
    });
  listen(child.stdout, (message) => plan.fromProgram(message));
  listen(process.stdin, (message) => plan.fromEngine(message)).on('close', () => leave());
  process.on('SIGTERM', () => leave());
  process.on('SIGINT', () => leave());
}
