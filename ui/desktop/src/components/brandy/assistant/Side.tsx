import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { cn } from '../../../utils';
import { threadPath } from '../space/chat';
import { StateMark } from '../threads/StateMark';
import type { IconName } from '../marks';
import { Btn, Confirm, Icon, IconBtn, Toggle } from '../ui';
import { changeAssistant, openPlace, useAssistant } from '../workflows/store';
import { BuddyModel } from './BuddyModel';
import { dropNote, keepNote, staysHere, tellBuddy, turnOff } from './buddy';
import { useCheckIns, type CheckIn } from './checkIns';
import { dropHandOff, sendHandOff } from './handOff';
import { closeSide, useSide } from './side';
import type { Chosen } from '../models/useChangeModel';

type Tab = 'today' | 'notes' | 'settings';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Check-ins', icon: 'bell' },
  { id: 'notes', label: 'Notes', icon: 'memory' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const failed = (error: unknown) =>
  toastError({ title: 'That did not work', msg: errorMessage(error, 'Try again.') });

function HandOffCard({ item }: { item: CheckIn }) {
  const { id, text, files } = item.handOff!;
  const [busy, setBusy] = useState(false);
  const send = () => {
    setBusy(true);
    sendHandOff(id).catch((error) => {
      failed(error);
      setBusy(false);
    });
  };
  return (
    <li className="b-pass">
      <b>{item.title}</b>
      <p className="b-pass-text">{text}</p>
      {files.map((file) => (
        <p key={file} className="b-path">
          {file}
        </p>
      ))}
      <p className="b-note">
        Buddy runs on this computer, but Brandy runs online. This text
        {files.length > 0 && ' and the files'} would go to Brandy’s model.
      </p>
      <div className="b-act">
        <Btn look="ink" disabled={busy} onClick={send}>
          Send
        </Btn>
        <Btn disabled={busy} onClick={() => void dropHandOff(id)}>
          Don’t send
        </Btn>
      </div>
    </li>
  );
}

const MARK = { need: 'waiting', ready: 'review', news: 'review' } as const;

function Row({ item }: { item: CheckIn }) {
  const navigate = useNavigate();
  const open = async () => {
    if (item.handOff) await dropHandOff(item.id);
    if (item.place) await openPlace(item.place);
    void navigate(item.thread ? threadPath(item.thread) : (item.path ?? '/'));
  };
  return (
    <li className={cn('b-thread', item.kind === 'need' && 'b-is-waiting')}>
      <button type="button" className="b-thread-b" onClick={() => void open()}>
        {item.path ? <Icon name="usage" /> : <StateMark state={MARK[item.kind]} />}
        <span className="b-thread-t">
          <span>
            <b>{item.title}</b>
          </span>
          <small>{item.line}</small>
        </span>
        <Icon name="right" className="b-s" />
      </button>
    </li>
  );
}

function Today() {
  const items = useCheckIns();
  const need = items.filter(({ kind }) => kind === 'need');
  const rest = items.filter(({ kind }) => kind !== 'need');
  if (items.length === 0) {
    return (
      <div className="b-buddy-none">
        <Icon name="check" />
        <p>
          <b>Nothing needs you.</b> When an agent waits for your OK or has something ready, it shows
          up here.
        </p>
      </div>
    );
  }
  const part = (title: string, some: CheckIn[]) =>
    some.length > 0 && (
      <section>
        <h2 className="b-day-h">{title}</h2>
        <ul>
          {some.map((item) =>
            item.handOff?.state === 'ask' ? (
              <HandOffCard key={item.id} item={item} />
            ) : (
              <Row key={item.id} item={item} />
            )
          )}
        </ul>
      </section>
    );
  return (
    <>
      {part('Needs you', need)}
      {part('Good to know', rest)}
    </>
  );
}

function Notes({ chat }: { chat: string }) {
  const { notes } = useAssistant();
  const [draft, setDraft] = useState('');
  // What the user changes by hand counts from the next message on.
  const change = (work: Promise<void>) =>
    work.then(() => (chat ? tellBuddy(chat) : undefined)).catch(failed);
  return (
    <>
      <p className="b-note">
        What Buddy learned about you. The notes stay in a file on this computer, and Buddy’s model
        reads them.
      </p>
      <form
        className="b-join"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim()) return;
          void change(keepNote(draft));
          setDraft('');
        }}
      >
        <input
          className="b-input"
          aria-label="Something Buddy should know"
          placeholder="Such as: I like short answers"
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Btn type="submit" disabled={!draft.trim()}>
          Add
        </Btn>
      </form>
      {notes.length === 0 ? (
        <p className="b-buddy-empty">No notes yet. Tell Buddy how you like things.</p>
      ) : (
        <ul className="b-buddy-notes">
          {notes.map(({ id, text }) => (
            <li key={id}>
              <span>{text}</span>
              <IconBtn
                icon="bin"
                label={`Delete: ${text}`}
                onClick={() => void change(dropNote(id))}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Settings({ chat, current }: { chat: string; current: Chosen | null }) {
  const { desktop } = useAssistant();
  const [leaving, setLeaving] = useState(false);
  const here = staysHere(current?.provider);
  return (
    <>
      <ul className="b-setrows">
        <li>
          <div>
            <b>Runs on</b>
            <p>
              {here
                ? 'What you write to Buddy stays on this computer.'
                : 'What you write to Buddy goes to this service to get an answer.'}
            </p>
          </div>
          <BuddyModel sessionId={chat || null} current={current} />
        </li>
        <li>
          <div>
            <b>Speak up on the desktop</b>
            <p>Once in the morning, and when something has waited for ten minutes.</p>
          </div>
          <Toggle
            label="Speak up on the desktop"
            on={desktop}
            onChange={(on) => void changeAssistant((all) => ({ ...all, desktop: on }))}
          />
        </li>
      </ul>
      <p className="b-note">
        Buddy can’t open the web, see your screen or approve anything for you. Check-ins use no AI.
      </p>
      <div className="b-act">
        <Btn onClick={() => setLeaving(true)}>Turn off Buddy</Btn>
      </div>
      {leaving && (
        <Confirm
          title="Turn off Buddy?"
          text="It stops answering and checking in. Its notes and your conversation stay on this computer for when you turn it on again."
          action="Turn off"
          dismiss="Keep it on"
          onConfirm={() => void turnOff()}
          onClose={() => setLeaving(false)}
        />
      )}
    </>
  );
}

/** Beside the chat: what needs the user, what Buddy knows, and how it works. */
export function Side({ chat, current }: { chat: string; current: Chosen | null }) {
  const [tab, setTab] = useState<Tab>('today');
  const peek = useSide();
  return (
    <aside className={cn('b-buddy-side', peek && 'b-peek')} aria-label="About Buddy">
      <div className="b-panel-h">
        <div className="b-panel-tabs" role="tablist">
          {TABS.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <span className="b-grow" />
        <IconBtn icon="x" label="Back to the chat" className="b-side-btn" onClick={closeSide} />
      </div>
      <div className="b-panel-b">
        {tab === 'today' && <Today />}
        {tab === 'notes' && <Notes chat={chat} />}
        {tab === 'settings' && <Settings chat={chat} current={current} />}
      </div>
    </aside>
  );
}
