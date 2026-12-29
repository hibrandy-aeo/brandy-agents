import { useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import type { Memory, MemoryState } from '../../brandy/api';
import { toastError } from '../../toasts';
import { errorMessage } from '../../utils/conversionUtils';
import { useConfig } from '../ConfigContext';
import { live } from './live';
import { Btn, Confirm, Icon, IconBtn, Page, Toggle } from './ui';
import { useBrands } from './workflows/store';
import { timeAgo } from './workflows/text';

const MAX_TEXT = 400;
const SEARCH_FROM = 12;
const PAST_JOBS = 'chatrecall';

const store = live<MemoryState | null>(null, (set) => {
  void window.electron.brandy.memory.state().then(set);
  return window.electron.brandy.memory.onChange(set);
});

const attempt = (work: Promise<unknown>, title: string) =>
  work.catch((e) => toastError({ title, msg: errorMessage(e, 'Try again.') }));

const save = (memory: Omit<Memory, 'id'> & { id?: string }) =>
  attempt(window.electron.brandy.memory.save(memory), 'Could not save this');

function MemoryForm({
  text: before = '',
  brand: brandBefore = '',
  action,
  onSave,
  onCancel,
}: {
  text?: string;
  brand?: string;
  action: string;
  onSave: (text: string, brand?: string) => void;
  onCancel?: () => void;
}) {
  const { brands } = useBrands();
  const [text, setText] = useState(before);
  const [brand, setBrand] = useState(brandBefore);

  const submit = () => {
    if (!text.trim()) return;
    onSave(text, brand || undefined);
    if (!onCancel) setText('');
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
    if (event.key === 'Escape') onCancel?.();
  };

  return (
    <form
      className="b-remember"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        className="b-input"
        rows={2}
        aria-label="What to remember"
        placeholder="For example: We write in British English."
        value={text}
        maxLength={MAX_TEXT}
        autoFocus={!!onCancel}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div>
        {(brands.length > 0 || brand) && (
          <select
            className="b-input"
            aria-label="Where it counts"
            value={brand}
            onChange={(event) => setBrand(event.target.value)}
          >
            <option value="">For all work</option>
            {brands.map(({ id, name }) => (
              <option key={id} value={id}>
                Only for {name}
              </option>
            ))}
          </select>
        )}
        <span className="b-grow" />
        {onCancel && <Btn onClick={onCancel}>Cancel</Btn>}
        <Btn type="submit" look="primary" disabled={!text.trim()}>
          {action}
        </Btn>
      </div>
    </form>
  );
}

function MemoryRow({ memory, onForget }: { memory: Memory; onForget: () => void }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li>
        <MemoryForm
          text={memory.text}
          brand={memory.brand}
          action="Save"
          onCancel={() => setEditing(false)}
          onSave={(text, brand) => {
            setEditing(false);
            void save({ ...memory, text, brand, by: 'you', at: new Date().toISOString() });
          }}
        />
      </li>
    );
  }
  return (
    <li>
      <div>
        <p>{memory.text}</p>
        <small>
          {memory.by === 'you' ? 'Written by you' : 'Learned in a chat'}, {timeAgo(memory.at)}
          {memory.job && (
            <button
              type="button"
              className="b-link"
              onClick={() =>
                navigate(`/pair?resumeSessionId=${encodeURIComponent(memory.job ?? '')}`)
              }
            >
              Open the chat
            </button>
          )}
        </small>
      </div>
      <span className="b-row-actions">
        <IconBtn icon="edit" label={`Change: ${memory.text}`} onClick={() => setEditing(true)} />
        <IconBtn icon="bin" label={`Forget: ${memory.text}`} onClick={onForget} />
      </span>
    </li>
  );
}

export default function MemoryView() {
  const state = store.useValue();
  const { brands } = useBrands();
  const { extensionsList, setExtensionEnabled } = useConfig();
  const [query, setQuery] = useState('');
  const [forgotten, setForgotten] = useState<Memory[]>([]);
  const [asking, setAsking] = useState(false);

  const enabled = (key: string) =>
    extensionsList.some((extension) => extension.name === key && extension.enabled);
  const on = !!state?.on && enabled('memory');

  const turn = (next: boolean) =>
    attempt(
      Promise.all([
        window.electron.brandy.memory.turn(next),
        next && !enabled('memory') && setExtensionEnabled('memory', true),
      ]),
      'Could not change this'
    );
  const forget = (memories: Memory[]) => {
    setForgotten(memories);
    void attempt(
      window.electron.brandy.memory.remove(memories.map(({ id }) => id)),
      'Could not delete this'
    );
  };

  const items = state?.items ?? [];
  const words = query.trim().toLowerCase();
  const shown = items.filter((item) => item.text.toLowerCase().includes(words));
  const known = new Set(brands.map(({ id }) => id));
  const groups = [
    { title: 'For all work', items: shown.filter(({ brand }) => !brand) },
    ...brands.map(({ id, name }) => ({
      title: `Only for ${name}`,
      items: shown.filter(({ brand }) => brand === id),
    })),
    {
      title: 'For a brand you removed',
      items: shown.filter(({ brand }) => brand && !known.has(brand)),
    },
  ].filter((group) => group.items.length > 0);

  return (
    <Page
      title="Memory"
      description="What your agents know about you in every new chat. It is saved on this computer and nowhere else."
      className="b-narrow"
    >
      <ul className="b-setrows">
        <li>
          <div>
            <b>Remember things between chats</b>
            <p>Agents keep what you prefer and what they learn. Off means they start fresh.</p>
          </div>
          <Toggle label="Memory" on={on} disabled={!state} onChange={(next) => void turn(next)} />
        </li>
        <li>
          <div>
            <b>Look things up in past chats</b>
            <p>Agents can search your earlier chats when you refer to one.</p>
          </div>
          <Toggle
            label="Look things up in past chats"
            on={enabled(PAST_JOBS)}
            onChange={(next) =>
              void attempt(setExtensionEnabled(PAST_JOBS, next), 'Could not change this')
            }
          />
        </li>
      </ul>
      <div className={on || !state ? undefined : 'b-dimmed'} inert={!!state && !on}>
        <MemoryForm
          action="Remember"
          onSave={(text, brand) =>
            void save({ text, brand, by: 'you', at: new Date().toISOString() })
          }
        />

        {items.length >= SEARCH_FROM && (
          <label className="b-searchbox">
            <Icon name="search" />
            <input
              type="search"
              placeholder={`Search ${items.length} memories`}
              aria-label="Search the memories"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        {forgotten.length > 0 && (
          <p className="b-undo" role="status">
            {forgotten.length === 1 ? 'Forgotten.' : `${forgotten.length} memories are gone.`}
            <button
              type="button"
              className="b-link"
              onClick={() => {
                forgotten.forEach((memory) => void save(memory));
                setForgotten([]);
              }}
            >
              Bring {forgotten.length === 1 ? 'it' : 'them'} back
            </button>
          </p>
        )}

        {state && items.length === 0 && (
          <p className="b-note">
            Nothing yet. Tell an agent what you prefer, such as “never use emojis”, and it lands
            here by itself. Or write it above.
          </p>
        )}
        {items.length > 0 && shown.length === 0 && (
          <p className="b-note">No memory has “{query.trim()}” in it.</p>
        )}
        {groups.map((group) => (
          <section key={group.title} className="b-memory-group">
            <h2 className="b-h2">{group.title}</h2>
            <ul className="b-setrows b-memories">
              {group.items.map((memory) => (
                <MemoryRow key={memory.id} memory={memory} onForget={() => forget([memory])} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="b-memory-group">
        {items.length > 0 && (
          <ul className="b-setrows">
            <li>
              <div>
                <b>Start fresh</b>
                <p>Deletes every memory. Your chats, files and brands stay.</p>
              </div>
              <Btn onClick={() => setAsking(true)}>Forget everything</Btn>
            </li>
          </ul>
        )}
        <p className="b-hint">
          Memories are part of what the AI model reads. With a model on this computer they never
          leave it. With an online model they travel to that service together with the job.
        </p>
      </section>

      {asking && (
        <Confirm
          title="Forget everything?"
          text={`${items.length === 1 ? 'The one memory' : `All ${items.length} memories`} will be deleted. New chats start without them.`}
          action="Forget everything"
          onConfirm={() => {
            setAsking(false);
            forget(items);
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </Page>
  );
}
