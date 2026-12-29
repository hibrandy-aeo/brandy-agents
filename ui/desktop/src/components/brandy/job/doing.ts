import {
  getToolRequests,
  getToolResponses,
  type Message,
  type ToolRequestMessageContent,
} from '../../../types/message';
import { chatCards, startsTurn } from '../cards/cards';
import { capital, toolLine } from './toolLine';

const DOUBLED: Record<string, string> = {
  run: 'running',
  set: 'setting',
  get: 'getting',
  forget: 'forgetting',
  sum: 'summing',
};

/** "read example.com" becomes "Reading example.com". */
export function inProgress(ask: string): string {
  const [verb, ...rest] = ask.split(' ');
  const doing = DOUBLED[verb] ?? `${verb.replace(/([^e])e$/, '$1')}ing`;
  return [capital(doing), ...rest].join(' ');
}

const isChecklist = (request: ToolRequestMessageContent) =>
  (request.toolCall as { value?: { name?: string } }).value?.name === 'marketing__checklist';

/** What the agent does right now, by the tool that has not answered yet. */
export function doingNow(messages: Message[]): string | null {
  const answered = new Set<string>();
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    getToolResponses(message).forEach(({ id }) => answered.add(id));
    const open = getToolRequests(message).findLast(
      (request) => !answered.has(request.id) && !isChecklist(request)
    );
    if (open) {
      const { name, arguments: args } =
        (open.toolCall as { value?: { name?: string; arguments?: Record<string, unknown> } })
          .value ?? {};
      return name ? inProgress(toolLine(name, args).ask) : null;
    }
    if (startsTurn(message)) return null;
  }
  return null;
}

/** The step of its checklist that the agent is at. */
export function stepNow(messages: Message[]): string | null {
  const checklist = chatCards(messages).turns.at(-1)?.checklist;
  return checklist?.steps[checklist.done] ?? null;
}

/** "19m 1s", as short as it can be, because it changes every second. */
export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
