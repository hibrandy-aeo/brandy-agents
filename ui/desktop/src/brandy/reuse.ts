/**
 * Lets an online service read only once at the full price what all agents have in common. Each
 * remembers how earlier requests began, but the engine marks the end of one agent's instructions
 * and keeps every chat apart, so that each new thread would pay for all of it again.
 */
type Json = Record<string, unknown>;

/** Up to here, the instructions of all agents are the same. See agentRecipe(). */
export const OWN_PART = '\n\nYou are now working as the ';

/** OpenAI lets others mark where a part ends from this one on. */
const TAKES_MARKS = /(?:^|\/)gpt-(?:5\.(?:[6-9]|\d\d)|[6-9]|\d\d)/;

function inTwo(part: Json): Json[] {
  const text = String(part.text ?? '');
  const end = text.indexOf(OWN_PART);
  if (end < 0) return [part];
  return [
    { ...part, text: text.slice(0, end) },
    { ...part, text: text.slice(end) },
  ];
}

/** Marks the end of what all agents share the way OpenAI reads it. */
export function markForOpenAi(part: Json): Json[] {
  const [shared, ...own] = inTwo(part);
  return [{ ...shared, prompt_cache_breakpoint: { mode: 'explicit' } }, ...own];
}

const withoutMark = (tool: Json): Json => {
  const { cache_control: _, function: inside, ...rest } = tool;
  return inside ? { ...rest, function: withoutMark(inside as Json) } : rest;
};

/** Claude takes four marks, and the one behind the shared part also covers the tools before it. */
function markForClaude(ask: Json, parts: Json[]): { tools: unknown; parts: Json[] } {
  const cut = parts.flatMap((part) => (part.cache_control ? inTwo(part) : [part]));
  const tools = cut.length > parts.length ? (ask.tools as Json[]).map(withoutMark) : ask.tools;
  return { tools, parts: cut };
}

const partsOf = (content: unknown): Json[] =>
  typeof content === 'string' ? [{ type: 'text', text: content }] : (content as Json[]);

const inSystem = (messages: unknown, change: (parts: Json[]) => Json[]) =>
  (messages as Json[]).map((message) =>
    message.role === 'system' ? { ...message, content: change(partsOf(message.content)) } : message
  );

/** What to send in place of this request, which asks for the same. `app` stands for all chats. */
const FOR: Record<string, (ask: Json, app: string) => Json> = {
  openai(ask, app) {
    if (!ask.prompt_cache_key) return ask;
    const marks = TAKES_MARKS.test(String(ask.model));
    const input = marks ? inSystem(ask.input, (parts) => parts.flatMap(markForOpenAi)) : ask.input;
    return { ...ask, input, prompt_cache_key: app };
  },
  xai: (ask, app) => ({ ...ask, prompt_cache_key: app }),
  anthropic(ask) {
    if (!Array.isArray(ask.system) || !ask.tools) return ask;
    const { tools, parts } = markForClaude(ask, ask.system);
    return { ...ask, tools, system: parts };
  },
  openrouter(ask, app) {
    const model = String(ask.model);
    let { tools, messages } = ask;
    if (model.startsWith('anthropic/') && tools) {
      messages = inSystem(messages, (parts) => {
        const marked = markForClaude(ask, parts);
        tools = marked.tools;
        return marked.parts;
      });
    } else if (TAKES_MARKS.test(model)) {
      messages = inSystem(messages, (parts) => parts.flatMap(markForOpenAi));
    }
    return { ...ask, tools, messages, session_id: app };
  },
};

/** Leaves everything as it is that is not a question for a model. */
export function readOnce(service: string, request: string, app: string): string {
  if (!(service in FOR)) return request;
  const ask = JSON.parse(request) as Json;
  if (!Array.isArray(ask.messages ?? ask.input)) return request;
  return JSON.stringify(FOR[service](ask, app));
}
