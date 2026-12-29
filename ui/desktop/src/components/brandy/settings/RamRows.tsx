import { useCallback, useEffect, useState } from 'react';
import type { RamUse } from '../../../brandy/api';
import { freeMemory } from '../quiet';
import { Btn, gb, Toggle } from '../ui';
import { Row, Rows } from './rows';
import { useKept } from '../kept';

const LOOK_AGAIN = 10_000;
/** Programs take a moment to end after they were told to. */
const SETTLE = 2500;
/** Less than this comes and goes by itself. */
const WORTH_TELLING = 20e6;

const NAMES: [keyof RamUse, string][] = [
  ['app', 'the app'],
  ['chats', 'open chats'],
  ['claude', 'Claude'],
  ['model', 'the model on this computer'],
];

const total = (use: RamUse) => NAMES.reduce((sum, [part]) => sum + use[part], 0);

const sentence = (use: RamUse) => {
  const parts = NAMES.filter(([part]) => use[part] > 0).map(
    ([part, name]) => `${name} ${gb(use[part])}`
  );
  const text = parts.join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
};

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function RamRows() {
  const { ram } = window.electron.brandy;
  const [use, setUse] = useKept<RamUse | null>('ram', null);
  const [freed, setFreed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [saves, setSaves] = useKept<boolean | null>('ram is saved', null);

  const look = useCallback(async () => {
    const now = await ram.use();
    setUse(now);
    return now;
  }, [ram, setUse]);

  useEffect(() => {
    void ram.saves().then(setSaves);
    const lookQuietly = () => void look().catch(() => {});
    lookQuietly();
    const timer = setInterval(lookQuietly, LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [look, ram, setSaves]);

  const free = async () => {
    setBusy(true);
    try {
      const before = await look();
      await freeMemory();
      await wait(SETTLE);
      setFreed(total(before) - total(await look()));
    } finally {
      setBusy(false);
    }
  };

  const result =
    freed !== null &&
    (freed > WORTH_TELLING
      ? `${gb(freed)} is free again. Chats and models wake up by themselves when you need them.`
      : 'Everything that is not at work was closed already.');

  return (
    <Rows title="Computer memory">
      <Row
        title={use ? `In use now: ${gb(total(use))}` : 'In use now'}
        help={
          <>
            {use ? sentence(use) : 'Looking…'}
            <span role="status">{result && <> {result}</>}</span>
          </>
        }
      >
        <Btn onClick={() => void free()} disabled={busy}>
          {busy ? 'Freeing memory…' : 'Free memory now'}
        </Btn>
      </Row>
      <Row
        title="Save memory"
        help="For computers with 8 GB or less, or when you use other big programs. Quiet chats and models close sooner, and two agents work side by side instead of four. The next answer starts a little later."
      >
        <Toggle
          label="Save memory"
          on={saves ?? false}
          disabled={saves === null}
          onChange={(on) => {
            setSaves(on);
            void ram.setSaves(on);
          }}
        />
      </Row>
    </Rows>
  );
}
