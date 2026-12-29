/**
 * OpenAI counts the beginning of a request in full only the first time. So the beginning stays the
 * same in every chat, with the tools that most jobs need. The others are known by name, and come in
 * right behind the place where a guide, an agent's instructions or a step first names them.
 */
import { OWN_TOOLS, RARE_TOOLS } from './ownTools';

type Json = Record<string, unknown>;

const TURN_ON = 'enable_tools';
/** The engine tells the model here which tools it can turn on. */
const NAMES = /(MCP tools available to enable: )(.*?)(\. Call enable_tools)/;
const TURNED_ON = /^\{"enabled":\[/;

const isInstructions = ({ role }: Json) => role === 'system' || role === 'developer';

function turnedOnBy({ type, output }: Json): string[] {
  if (type !== 'function_call_output' || !TURNED_ON.test(String(output))) return [];
  return (JSON.parse(String(output)) as { enabled: string[] }).enabled;
}

/** One name brings all of the browser, so the others need no room in every chat. */
const worthNaming = (tool: string) => !tool.startsWith('chrome__') || tool === 'chrome__open';

/** What the instructions of all agents say about a tool in passing doesn't count. */
const namesOneOf = (item: Json, text: string, tools: string[]) =>
  tools.some((tool) => text.includes(isInstructions(item) ? `\`${tool}\`` : tool));

/** Steps and what came of them stay together. */
const isBetweenSteps = (item: Json, next?: Json) =>
  item.type === 'function_call' || next?.type === 'function_call_output';

function withNames(item: Json, tools: string[]): Json {
  if (!isInstructions(item) || tools.length === 0) return item;
  const content = (item.content as Json[]).map((part) => ({
    ...part,
    text: String(part.text).replace(NAMES, (_all, before, known: string, after) => {
      const all = [...known.split(', ').filter(Boolean), ...tools].sort();
      return `${before}${all.join(', ')}${after}`;
    }),
  }));
  return { ...item, content };
}

export interface Placed {
  /** What is there from the start. */
  tools: Json[];
  /** The names of all others. */
  later: Set<string>;
  input: Json[];
}

export function bringLater(tools: Json[], input: Json[]): Placed {
  const byName = new Map(tools.map((tool) => [String(tool.name), tool]));
  const canAsk =
    byName.has(TURN_ON) &&
    input.some((item) => isInstructions(item) && NAMES.test(JSON.stringify(item.content)));
  if (!canAsk) return { tools, later: new Set(), input };

  const waiting = new Set(
    RARE_TOOLS.map((group) => group.filter((name) => byName.has(name))).filter(
      (group) => group.length > 0
    )
  );
  const rare = [...waiting].flat();
  const later = new Set(rare);

  const arrived: string[] = [];
  const placed = input.flatMap((item, at) => {
    const text = JSON.stringify(item);
    for (const group of waiting) {
      if (!namesOneOf(item, text, group)) continue;
      waiting.delete(group);
      arrived.push(...group);
    }
    for (const name of turnedOnBy(item)) {
      if (!byName.has(name) || later.has(name) || OWN_TOOLS.includes(name)) continue;
      later.add(name);
      arrived.push(name);
    }
    const said = withNames(item, rare.filter(worthNaming));
    if (arrived.length === 0 || isBetweenSteps(item, input[at + 1])) return [said];
    const now = arrived.splice(0).map((name) => byName.get(name)!);
    return [said, { type: 'additional_tools', role: 'developer', tools: now }];
  });
  return { tools: tools.filter(({ name }) => !later.has(String(name))), later, input: placed };
}
