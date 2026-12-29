import { useState } from 'react';
import type { UpdateState } from '../../../brandy/api';
import news from '../../../brandy/news.json';
import { errorMessage } from '../../../utils/conversionUtils';
import { dayAndTime } from '../days';
import { Btn, Field, Problem, Sheet, Toggle } from '../ui';
import { NewsList } from '../updates/NewsList';
import { stepOf, useUpdates } from '../updates/updates';
import { UpdateSheet } from '../updates/UpdateSheet';
import { Row, Rows } from './rows';

function standing({ from, looking, lookedAt, problem, next, failed }: UpdateState): string {
  if (!from) return 'There is no place to look for updates yet.';
  if (looking) return 'Looking for a newer version…';
  if (failed) return `Version ${failed} was not installed.`;
  if (next) return `Version ${next.version} is available.`;
  if (problem === 'unreachable') return 'The place with the updates can’t be reached right now.';
  if (problem) return 'There is no list of updates in that place.';
  if (!lookedAt) return 'Not looked for updates yet.';
  return `You have the newest one. Looked ${dayAndTime(new Date(lookedAt).toISOString()).replace(/^T|^Y/, (letter) => letter.toLowerCase())}.`;
}

function PlaceForUpdates({ from, onClose }: { from: string; onClose: () => void }) {
  const [value, setValue] = useState(from);
  const [error, setError] = useState('');

  const save = async () => {
    try {
      await window.electron.brandy.updates.change({ from: value.trim() });
      onClose();
      await window.electron.brandy.updates.look();
    } catch (e) {
      setError(errorMessage(e).replace(/^.*Error: /, ''));
    }
  };
  const browse = async () => {
    const folder = await window.electron.brandy.chooseFolder('Folder with the updates');
    if (folder) setValue(folder);
  };

  return (
    <Sheet label="Where updates come from" onClose={onClose}>
      <h2 className="b-h2">Where updates come from</h2>
      <p className="b-sheet-p">
        An update replaces the app, so only use a place that you trust. Leave it empty to use our
        own page.
      </p>
      <Field label="Folder or web address">
        <input
          className="b-input"
          data-first
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && void save()}
        />
      </Field>
      {error && <Problem>{error}</Problem>}
      <div className="b-act b-end">
        <Btn onClick={() => void browse()}>Choose a folder</Btn>
        <span className="b-grow" />
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn look="primary" onClick={() => void save()}>
          Save
        </Btn>
      </div>
    </Sheet>
  );
}

function FromStore({ version }: UpdateState) {
  return (
    <Rows>
      <Row
        title={`Brandy Agents ${version}`}
        help="New versions come from the Microsoft Store by themselves."
      >
        <Btn onClick={() => void window.electron.brandy.windowsPage('updates')}>Open the Store</Btn>
      </Row>
    </Rows>
  );
}

function FromUs({ state }: { state: UpdateState }) {
  const [open, setOpen] = useState<'update' | 'place' | null>(null);
  const { from, looking, automatic, version } = state;
  const close = () => setOpen(null);

  return (
    <>
      <Rows>
        <Row title={`Brandy Agents ${version}`} help={standing(state)}>
          {stepOf(state) ? (
            <Btn look="primary" onClick={() => setOpen('update')}>
              See the update
            </Btn>
          ) : (
            <Btn
              disabled={!from || looking}
              onClick={() => void window.electron.brandy.updates.look()}
            >
              Look for updates
            </Btn>
          )}
        </Row>
        <Row
          title="Look for updates by itself"
          help="When the app opens, and every few hours. Nothing about you is sent, and nothing is installed without you."
        >
          <Toggle
            label="Look for updates by itself"
            on={automatic}
            onChange={(on) => void window.electron.brandy.updates.change({ automatic: on })}
          />
        </Row>
        <Row
          title="Where updates come from"
          help={<span className="b-break">{from || 'Not set'}</span>}
        >
          <Btn onClick={() => setOpen('place')}>Change</Btn>
        </Row>
      </Rows>
      {open === 'update' && <UpdateSheet state={state} onClose={close} />}
      {open === 'place' && <PlaceForUpdates from={from} onClose={close} />}
    </>
  );
}

export function UpdatesSection() {
  const state = useUpdates();
  if (!state) return null;
  return (
    <>
      {window.electron.fromStore ? <FromStore {...state} /> : <FromUs state={state} />}
      <section className="b-setgroup">
        <h2 className="b-h2">New in version {news[0].version}</h2>
        <NewsList news={news.slice(0, 1)} />
      </section>
    </>
  );
}
