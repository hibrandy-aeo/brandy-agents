import { useEffect, useState } from 'react';
import { defaultKeyboardShortcuts, type KeyboardShortcuts } from '../../../utils/settings';
import { MoreMenu } from '../menu';
import { Btn } from '../ui';
import { Row, Rows } from './rows';
import {
  acceleratorOf,
  SHORTCUTS,
  shortcutKeys,
  shortcutName,
  WORKS_AT_ONCE,
  type ShortcutId,
} from './shortcuts';
import { useKept } from '../kept';

const MAC = window.electron.platform === 'darwin';

function Recorder({ onKeys, onCancel }: { onKeys: (keys: string) => void; onCancel: () => void }) {
  return (
    <button
      type="button"
      autoFocus
      className="b-btn b-recorder"
      onBlur={onCancel}
      onKeyDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') return onCancel();
        const keys = acceleratorOf(event.nativeEvent);
        if (keys) onKeys(keys);
      }}
    >
      Press the new keys
    </button>
  );
}

export function KeyboardSection() {
  const [shortcuts, setShortcuts] = useKept<KeyboardShortcuts | null>('shortcuts', null);
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [note, setNote] = useState('');
  const [restart, setRestart] = useState(false);

  useEffect(() => {
    void window.electron
      .getSetting('keyboardShortcuts')
      .then((saved) => setShortcuts({ ...defaultKeyboardShortcuts, ...saved }));
  }, [setShortcuts]);
  if (!shortcuts) return null;

  const save = async (next: KeyboardShortcuts, changed: ShortcutId[]) => {
    setShortcuts(next);
    if (changed.some((id) => !WORKS_AT_ONCE.includes(id))) setRestart(true);
    await window.electron.setSetting('keyboardShortcuts', next);
  };
  const set = (id: ShortcutId, keys: string | null) => {
    setRecording(null);
    const taken = (Object.keys(shortcuts) as ShortcutId[]).find(
      (other) => keys && other !== id && shortcuts[other] === keys
    );
    setNote(taken ? `“${shortcutName(taken)}” had these keys, so it has none now.` : '');
    void save(
      { ...shortcuts, ...(taken && { [taken]: null }), [id]: keys },
      taken ? [id, taken] : [id]
    );
  };
  const reset = () => {
    setNote('');
    void save({ ...defaultKeyboardShortcuts }, Object.keys(shortcuts) as ShortcutId[]);
  };

  return (
    <>
      {(note || restart) && (
        <div className="b-restart" role="status">
          <p>
            {note} {restart && 'The new keys work after a restart.'}
          </p>
          {restart && <Btn onClick={() => window.electron.restartApp()}>Restart now</Btn>}
        </div>
      )}
      {SHORTCUTS.map((group) => (
        <Rows key={group.title} title={group.title}>
          {group.items.map(({ id, name, help }) => {
            const keys = shortcuts[id];
            return (
              <Row key={id} title={name} help={help}>
                {recording === id ? (
                  <Recorder onKeys={(next) => set(id, next)} onCancel={() => setRecording(null)} />
                ) : (
                  <button
                    type="button"
                    className="b-keys"
                    aria-label={`Change the keys for ${name}`}
                    onClick={() => setRecording(id)}
                  >
                    {keys ? (
                      shortcutKeys(keys, MAC).map((key) => <kbd key={key}>{key}</kbd>)
                    ) : (
                      <span className="b-dim">No keys</span>
                    )}
                  </button>
                )}
                <MoreMenu
                  label={`More for ${name}`}
                  items={[
                    { icon: 'edit', label: 'Change the keys', onSelect: () => setRecording(id) },
                    {
                      icon: 'back',
                      label: 'Use the usual keys',
                      onSelect: () => set(id, defaultKeyboardShortcuts[id]),
                    },
                    { icon: 'x', label: 'Use no keys', onSelect: () => set(id, null) },
                  ]}
                />
              </Row>
            );
          })}
        </Rows>
      ))}
      <Btn onClick={reset}>Use the usual keys for all</Btn>
    </>
  );
}
