// Stands between the agents' engine and the program of a plan, which speaks the same protocol. It
// tells that program what an agent of this app has to know, and tells the engine what the program
// does in the app's own words. It never sees the sign-in.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chats, serverKey } from '../../claude-agent/src/chats.js';
import { instructions } from '../../claude-agent/src/instructions.js';
import { appName } from '../../claude-agent/src/tool-calls.js';
import { isOff } from '../../marketing-tools/src/search.js';
import { settledFile, trusted, trustedFile, trustKey } from './guard.js';
import { translated, VENDORS } from './vendors.js';

const OPENS = new Set(['session/new', 'session/load', 'session/resume', 'session/fork']);
const TOOLS_WAIT_MS = 20_000;
const NOT_SIGNED_IN = -32000;
const KEPT_OPTIONS = new Set(['model', 'thought_level']);
const OPTIONS = [
  { optionId: 'once', name: 'Allow', kind: 'allow_once' },
  { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
  { optionId: 'no', name: 'Deny', kind: 'reject_once' },
];

export class Plan extends Chats {
  waiting = new Map();
  questions = new Map();
  calls = new Map();
  count = 0;
  methods = [];
  toolsReady = null;
  signedIn = false;

  /** `out` sends a message to the engine, `on` one to the program. */
  constructor(kind, configDir, { shared, services } = {}, { out, on, signInBy, waitMs = TOOLS_WAIT_MS }) {
    super(configDir, shared, services);
    Object.assign(this, { vendor: VENDORS[kind], out, on, signInBy, waitMs });
  }

  /** Asks the program something for ourselves. */
  ask(method, params) {
    const id = `brandy-${++this.count}`;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.on({ jsonrpc: '2.0', id, method, params });
    });
  }

  /** The request of the engine, sent on in our name, so that its answer can be changed on the way back. */
  async relay({ id, method, params }, change = (result) => result) {
    const { result, error } = await this.ask(method, params);
    this.out({ jsonrpc: '2.0', id, ...(error ? { error } : { result: change(result) }) });
  }

  async fromEngine(message) {
    const { id, method, params } = message;
    if (method === 'initialize')
      return this.relay(message, (result) => {
        this.methods = (result.authMethods ?? []).map((one) => one.id);
        return result;
      });
    if (OPENS.has(method)) return this.open(message);
    if (method === 'session/prompt') {
      await this.toolsReady;
      return this.on({ ...message, params: { ...params, prompt: this.asking(params) } });
    }
    // Our own check asks before each step, and the engine knows when it may answer by itself.
    if (method === 'session/set_mode') return this.out({ jsonrpc: '2.0', id, result: {} });
    if (method === 'session/set_config_option')
      return this.relay(message, (result) => ({ ...result, configOptions: kept(result.configOptions) }));
    if (!method && this.questions.has(id)) return this.answered(message);
    this.on(message);
  }

  async open({ id, method, params }) {
    const { configDir, vendor } = this;
    this.job.folder = params.cwd;
    writeFileSync(path.join(this.dir, 'folder'), params.cwd);
    const servers = (params.mcpServers ?? []).filter((server) => this.jobOf(server) !== 'search');
    const asked = {
      ...params,
      mcpServers: servers.map((server) => ({ ...this.placed(server, params.cwd), name: serverKey(server.name) })),
      _meta: { ...params._meta, ...vendor.opening(instructions(configDir, params.cwd, vendor.here)) },
    };
    const signIn = vendor.signIn(this.methods, this.signInBy);
    if (signIn && !this.signedIn) this.signedIn = !(await this.ask('authenticate', signIn)).error;
    if (vendor.ready && servers.length > 0) {
      const { promise, resolve } = Promise.withResolvers();
      this.toolsReady = promise;
      this.markReady = resolve;
      setTimeout(resolve, this.waitMs).unref();
    }
    const { result, error } = await this.ask(method, asked);
    if (error?.code === NOT_SIGNED_IN) error.message = 'Authentication required: connect this plan again under Settings, AI model.';
    if (error) return this.out({ jsonrpc: '2.0', id, error });
    const { modes, ...rest } = result ?? {};
    this.room = Math.max(0, ...(rest.models?.availableModels ?? []).map((model) => model._meta?.totalContextTokens ?? 0));
    this.out({ jsonrpc: '2.0', id, result: { ...rest, ...(rest.configOptions && { configOptions: kept(rest.configOptions) }) } });
  }

  fromProgram(message) {
    const { id, method, params } = message;
    if (!method && this.waiting.has(id)) {
      this.waiting.get(id)(message);
      return this.waiting.delete(id);
    }
    if (this.vendor.ready?.(message)) this.markReady?.();
    if (method?.startsWith('_')) return id === undefined ? undefined : this.on({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Not here' } });
    if (method === 'session/request_permission') return this.permit(message);
    if (method === 'session/update') return this.tell(message);
    this.out(message);
  }

  /** What a call does, in the names that the guardrails and the app share. */
  known(update) {
    const before = this.calls.get(update.toolCallId);
    return before ?? translated(this.vendor, this.vendor.shown(update)) ?? { name: update.title ?? 'tool', input: {} };
  }

  permit(message) {
    const { toolCall, options } = message.params;
    const pick = (kind) => options.find((option) => option.kind === kind)?.optionId;
    const reply = (kind) =>
      this.on({ jsonrpc: '2.0', id: message.id, result: { outcome: { outcome: 'selected', optionId: pick(kind) } } });
    if (existsSync(settledFile(this.dir, toolCall.toolCallId))) return reply('allow_once');
    const known = this.known(toolCall);
    this.questions.set(message.id, { reply, known });
    const { content, ...rest } = toolCall;
    this.out({
      ...message,
      params: { ...message.params, options: OPTIONS, toolCall: { ...rest, title: appName(known.name), rawInput: known.input } },
    });
  }

  answered({ id, result }) {
    const { reply, known } = this.questions.get(id);
    this.questions.delete(id);
    const said = result?.outcome;
    if (said?.outcome !== 'selected') return this.on({ jsonrpc: '2.0', id, result: { outcome: { outcome: 'cancelled' } } });
    if (said.optionId === 'always') writeFileSync(trustedFile(this.dir), JSON.stringify([...trusted(this.dir), trustKey(known)]));
    reply(said.optionId === 'no' ? 'reject_once' : 'allow_once');
  }

  tell(message) {
    const { update, _meta } = message.params;
    this.measure(message.params.sessionId, _meta?.totalTokens);
    const pass = (changed) => this.out({ ...message, params: { ...message.params, update: changed } });
    if (update.sessionUpdate === 'current_mode_update') return;
    // One of the others would switch all questions off.
    if (update.sessionUpdate === 'available_commands_update')
      return pass({ ...update, availableCommands: update.availableCommands.filter(({ name }) => name === 'compact') });
    if (update.sessionUpdate === 'config_option_update') return pass({ ...update, configOptions: kept(update.configOptions) });
    if (update.sessionUpdate === 'tool_call') {
      const known = this.known(update);
      this.calls.set(update.toolCallId, known);
      return pass({ ...update, title: appName(known.name), rawInput: known.input });
    }
    // The engine keeps the first title as the name of the tool.
    if (update.sessionUpdate === 'tool_call_update') {
      const { title, rawInput, ...rest } = update;
      return pass(rest);
    }
    pass(update);
  }

  /** Some programs tell how full a chat is only in passing. */
  measure(sessionId, used) {
    if (!used || !this.room || used === this.used) return;
    this.used = used;
    this.out({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { sessionId, update: { sessionUpdate: 'usage_update', used, size: this.room } },
    });
  }

  get search() {
    return !isOff(this.configDir);
  }
}

const kept = (options = []) => options.filter(({ category }) => KEPT_OPTIONS.has(category));
