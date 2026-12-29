// The engine keeps a tool call as it is first told: its title becomes the name of the tool.
// Claude's first word on a call comes before it has written the input, so the call waits for that.
import { toolName } from './permission.js';

const LIKE_THE_APP = {
  Read: 'read_file',
  Glob: 'tree',
  Grep: 'tree',
  WebSearch: 'web_search',
  WebFetch: 'web_scrape',
  Skill: 'load_skill',
  Agent: 'delegate',
  Task: 'delegate',
  ToolSearch: 'search_available_extensions',
  compact: 'sum_up_chat',
};

/** What the app calls a tool that comes with the name of Claude Code. */
export const appName = (name) => LIKE_THE_APP[name] ?? toolName(name);

/** Claude Code puts the name of the plugin in front of its guides and agents. */
const OWN = /^brandy:/;

/** Summing up the chat is told like the use of a tool, but there is no input to wait for. */
const SUMS_UP = 'compact';

/** Would stand in the middle of the answer, with a hint for programmers. The agent knows it anyway and says so when it matters. */
const OUT_OF_REACH = /^\s*> \*\*(MCP server "|\d+ MCP servers failed)/;

const isEmpty = (input) => !input || Object.keys(input).length === 0;

function named(call) {
  const name = call._meta?.claudeCode?.toolName ?? call.name;
  if (!name) return call;
  const rawInput = { ...call.rawInput };
  for (const key of ['skill', 'subagent_type'])
    if (typeof rawInput[key] === 'string') rawInput[key] = rawInput[key].replace(OWN, '');
  return { ...call, title: appName(name), rawInput };
}

const withUpdate = (message, update) => ({ ...message, params: { ...message.params, update } });

export class ToolCalls {
  waiting = new Map();

  /** The messages that take the place of this one on the way to the engine. */
  pass(message) {
    const { params } = message;
    if (message.method === 'session/request_permission') {
      // The app takes words in a question for a warning, and then offers no "Always allow".
      const { content, ...asked } = named(params.toolCall);
      return [...this.tell(params.toolCall), { ...message, params: { ...params, toolCall: asked } }];
    }
    const update = message.method === 'session/update' ? params.update : undefined;
    if (update?.sessionUpdate === 'tool_call') {
      if (!isEmpty(update.rawInput) || update._meta?.claudeCode?.toolName === SUMS_UP)
        return [withUpdate(message, named(update))];
      this.waiting.set(update.toolCallId, message);
      return [];
    }
    if (update?.sessionUpdate === 'agent_message_chunk' && OUT_OF_REACH.test(update.content?.text)) return [];
    if (update?.sessionUpdate !== 'tool_call_update' || !this.waiting.has(update.toolCallId)) return [message];
    if (isEmpty(update.rawInput) && !update.status) return [];
    return [...this.tell(update), ...(update.status ? [message] : [])];
  }

  tell({ toolCallId, rawInput, locations }) {
    const first = this.waiting.get(toolCallId);
    if (!first) return [];
    this.waiting.delete(toolCallId);
    const { update } = first.params;
    return [withUpdate(first, named({ ...update, rawInput: rawInput ?? update.rawInput, ...(locations && { locations }) }))];
  }
}
