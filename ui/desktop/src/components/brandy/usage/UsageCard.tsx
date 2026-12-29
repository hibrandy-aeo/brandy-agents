import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import {
  getContextReport,
  type ContextCategory,
  type ContextReport,
} from '../../../acp/contextReport';
import type { ClaudeGauge, PlanLimit } from '../../../brandy/api';
import { share } from '../job/text';
import { LOCAL_PROVIDER } from '../modelNames';
import { threadPath } from '../space/chat';
import { StateMark } from '../threads/StateMark';
import { useEveryThread } from '../threads/useThreads';
import { useWork } from '../threads/useWork';
import { Icon } from '../ui';
import { resets, type PlanUse } from './limits';
import { allOf, count, sum, useUsage, useUsedChats } from './usage';
import { useKept } from '../kept';

const MOST = 6;
/** From here on a plan can run out in the middle of a job. */
export const NEARLY_USED_UP = 80;

const PARTS: { name: string; look: string; of: ContextCategory[] }[] = [
  {
    name: 'Conversation',
    look: 'b-u-talk',
    of: ['messages', 'compaction_summary', 'turn_context'],
  },
  {
    name: 'Instructions',
    look: 'b-u-how',
    of: ['system_prompt', 'additional_instructions', 'extension_instructions'],
  },
  { name: 'Tools', look: 'b-u-tools', of: ['tool_definitions'] },
];

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export function Limit({ limit: { name, used, resetsAt } }: { limit: PlanLimit }) {
  return (
    <div className="b-u-limit">
      <span>{name}</span>
      {resetsAt && <small>{capital(resets(resetsAt))}</small>}
      <b>{share(used, 100)}</b>
      <div className="b-meter" aria-hidden="true">
        <i
          className={used >= NEARLY_USED_UP ? 'b-u-full' : 'b-go'}
          style={{ width: `${Math.min(100, used)}%` }}
        />
      </div>
    </div>
  );
}

/** What fills a chat, when the app itself looks after its memory. */
function useParts(sessionId: string, measures: boolean, used: number) {
  const [report, setReport] = useKept<ContextReport | null>(`parts of ${sessionId}`, null);
  useEffect(() => {
    if (!measures) return;
    let stale = false;
    getContextReport(sessionId).then(
      (next) => !stale && setReport(next),
      (error) => console.error('This chat could not be measured:', error)
    );
    return () => {
      stale = true;
    };
  }, [sessionId, measures, used, setReport]);

  if (!report || report.providerManagesContext) return null;
  const parts = PARTS.map((part) => ({
    ...part,
    size: report.segments
      .filter((segment) => part.of.includes(segment.category))
      .reduce((all, segment) => all + segment.tokenCount, 0),
  }));
  // The engine also counts the skills of other AI tools, which never reach a model on this computer.
  if (report.model.provider === LOCAL_PROVIDER) {
    const how = parts.find(({ look }) => look === 'b-u-how')!;
    const rest = parts.reduce((all, { size }) => all + size, -how.size);
    how.size = Math.max(0, used - rest);
  }
  return parts;
}

function Name({ sessionId }: { sessionId: string }) {
  const { state } = useWork(sessionId);
  const { threads } = useEveryThread();
  return (
    <p className="b-u-name">
      {state && <StateMark state={state} />}
      <span>{threads.find(({ id }) => id === sessionId)?.title ?? 'New thread'}</span>
    </p>
  );
}

/** How full the memory of one chat is, and what happens when it is. */
function ThisChat({
  sessionId,
  main,
  room,
  measures,
  busy,
  cost,
  onSumUp,
}: {
  sessionId: string;
  main: boolean;
  room: { used: number; size: number } | null;
  measures: boolean;
  busy: boolean;
  cost?: string;
  onSumUp: () => void;
}) {
  const parts = useParts(sessionId, measures, room?.used ?? 0);
  const chat = useUsage()?.chats.find(({ id }) => id === sessionId);
  const what = main ? 'chat' : 'thread';
  return (
    <section>
      <header>
        <span>This {what}</span>
        {chat && <small>{count(allOf(chat.tokens))} tokens</small>}
      </header>
      {!main && <Name sessionId={sessionId} />}
      {room && (
        <>
          <div className="b-u-limit">
            <span>Room taken</span>
            <b>{share(room.used, room.size)}</b>
            <div className="b-meter" aria-hidden="true">
              {parts ? (
                parts.map(({ name, look, size }) => (
                  <i
                    key={name}
                    className={look}
                    style={{ width: `${(size / room.size) * 100}%` }}
                  />
                ))
              ) : (
                <i className="b-u-talk" style={{ width: `${(room.used / room.size) * 100}%` }} />
              )}
            </div>
          </div>
          {parts && (
            <ul className="b-u-key">
              {parts.map(({ name, look, size }) => (
                <li key={name}>
                  <i className={look} />
                  {name} <span>{share(size, room.size)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="b-u-note">
        The older part is summed up by itself when the {what} gets full.{' '}
        <button type="button" className="b-link" disabled={busy || !room?.used} onClick={onSumUp}>
          Sum it up now
        </button>
      </p>
      {cost && <p className="b-u-note">Cost so far: {cost}</p>}
    </section>
  );
}

function Plan({ plan: { name, limits, note, onManage } }: { plan: PlanUse }) {
  return (
    <section>
      <header>
        <span>
          {limits.length > 0 || onManage ? 'Plan usage limits · ' : 'Model on '}
          {name}
        </span>
        {onManage && (
          <button type="button" className="b-link" onClick={onManage}>
            Manage usage
            <Icon name="out" className="b-s" />
          </button>
        )}
      </header>
      {limits.map((limit) => (
        <Limit key={limit.name} limit={limit} />
      ))}
      {note && <p className="b-u-note">{note}</p>}
    </section>
  );
}

function Most({ onOpen }: { onOpen: (path: string) => void }) {
  const all = useUsage();
  const used = useUsedChats();
  if (!all || used.length === 0) return null;
  const total = allOf(sum(all.chats));
  return (
    <section>
      <header>
        <span>Threads using the most</span>
        <small>share of {count(total)} tokens</small>
      </header>
      <ul className="b-u-most">
        {used.slice(0, MOST).map(({ id, title, state, thread, used }) => (
          <li key={id}>
            <button type="button" onClick={() => onOpen(thread ? threadPath(id) : '/')}>
              {state ? <StateMark state={state} /> : <Icon name="chat" />}
              <span>{title}</span>
              <small>
                {count(used)} <i aria-hidden="true">·</i> {share(used, total)}
              </small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Usage at a glance, over the ring. The chat behind it stays in use. */
export function UsageCard({
  main,
  plan,
  gauge,
  onClose,
  ...chat
}: {
  sessionId: string;
  main: boolean;
  room: { used: number; size: number } | null;
  gauge: ClaudeGauge | null;
  plan: PlanUse | null;
  busy: boolean;
  cost?: string;
  onSumUp: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const go = (path: string) => {
    onClose();
    void navigate(path);
  };
  const here = <ThisChat {...chat} main={main} measures={!gauge} />;
  return (
    <>
      {!main && here}
      {plan && <Plan plan={plan} />}
      {main && <Most onOpen={go} />}
      {main && here}
      <button type="button" className="b-u-all" onClick={() => go('/settings?section=usage')}>
        See all usage
        <Icon name="right" />
      </button>
    </>
  );
}
