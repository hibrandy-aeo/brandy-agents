import { useEffect, useState } from 'react';
import type { DataKind, KeptData } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { LocalMessageStorage } from '../../../utils/localMessageStorage';
import { forgetDownloads } from '../models/downloads';
import { forgetRestingTools } from '../models/fitToComputer';
import { Btn, gb, Problem, Sheet } from '../ui';

const BIN = { win32: 'Recycle Bin', darwin: 'Trash' }[window.electron.platform] ?? 'trash';

const count = (number: number, one: string, many: string) =>
  `${number} ${number === 1 ? one : many}`;
const list = (names: string[]) => new Intl.ListFormat('en').format([...new Set(names)]);

interface Part {
  kind: DataKind;
  title: string;
  about: string;
  /** Not there on this computer, so there is nothing to pick. */
  none?: boolean;
}

export const TITLES: Record<DataKind, string> = {
  memory: 'Memory',
  brands: 'Brands, instructions and guardrails',
  jobs: 'Chats and schedules',
  made: 'Agents, skills, workflows and plugins',
  keys: 'Keys, sign-ins and connected tools',
  settings: 'App settings',
  models: 'Downloaded models',
  files: 'Files that agents saved',
};

function partsOf(data: KeptData): Part[] {
  const { memories, brands, models, places } = data;
  const parts: Omit<Part, 'title'>[] = [
    {
      kind: 'memory',
      about: memories
        ? `${count(memories, 'thing', 'things')} the agents remember about you and your work.`
        : 'Nothing is remembered yet.',
      none: memories === 0,
    },
    {
      kind: 'brands',
      about: `${brands.length ? `${list(brands)}. Also your` : 'Your'} instructions, guardrails and what you told about yourself.`,
    },
    { kind: 'jobs', about: 'Every chat with its results, your schedules and the logs.' },
    { kind: 'made', about: 'Yours go. The ones that come with the app are put back as new.' },
    { kind: 'keys', about: 'You connect your AI service and your tools again.' },
    { kind: 'settings', about: 'The look, the shortcuts and what you picked in Settings.' },
    {
      kind: 'models',
      about: data.modelsAway
        ? `The drive with ${places.models} is not connected, so they stay.`
        : models.length
          ? `${list(models)}. In ${places.models}.${data.modelsShared ? ' Other AI programs on this computer use this folder too.' : ''}`
          : data.sizes.models
            ? 'The one that writes down what you say.'
            : 'None on this computer.',
      none: data.modelsAway || data.sizes.models === 0,
    },
    {
      kind: 'files',
      about: data.files
        ? `${count(data.files, 'file', 'files')} in ${places.files}. They go to the ${BIN}, so you can get them back.`
        : 'None yet.',
      none: data.files === 0,
    },
  ];
  return parts.map((part) => ({ ...part, title: TITLES[part.kind] }));
}

/** What was there on the first day goes too. Models take hours to download, and files are the user's own. */
const usual = (data: KeptData, uninstall: boolean): DataKind[] =>
  partsOf(data)
    .filter(({ kind, none }) => !none && kind !== 'files')
    .filter(({ kind }) => kind !== 'models' || (uninstall && !data.modelsShared))
    .map(({ kind }) => kind);

function Picks({
  data,
  picked,
  onPick,
}: {
  data: KeptData;
  picked: DataKind[];
  onPick: (kinds: DataKind[]) => void;
}) {
  return (
    <ul className="b-checks b-sheet-scroll b-erase">
      {partsOf(data).map(({ kind, title, about, none }) => (
        <li key={kind}>
          <label className={none ? 'b-off' : undefined}>
            <input
              type="checkbox"
              checked={picked.includes(kind)}
              disabled={none}
              onChange={(event) =>
                onPick(
                  event.target.checked ? [...picked, kind] : picked.filter((one) => one !== kind)
                )
              }
            />
            <span>
              <b>{title}</b>
              <small className="b-whole">{about}</small>
            </span>
            {data.sizes[kind] >= 1e6 && <i>{gb(data.sizes[kind])}</i>}
          </label>
        </li>
      ))}
    </ul>
  );
}

const LEAVING: Record<KeptData['uninstall'], string> = {
  installer: 'The app closes and the Windows uninstaller opens. It asks you once more.',
  store: 'The app closes and its page in the Windows settings opens. Choose Uninstall there.',
  bin: `The app closes and moves to the ${BIN}.`,
  hand: 'The app closes and the folder it is in opens, so you can delete it there.',
};

function Sure({
  data,
  picked,
  uninstall,
}: {
  data: KeptData;
  picked: DataKind[];
  uninstall: boolean;
}) {
  const parts = partsOf(data);
  const goes = parts.filter(({ kind }) => picked.includes(kind));
  const stays = parts.filter(({ kind, none }) => !none && !picked.includes(kind));
  return (
    <div className="b-sheet-scroll b-goes">
      {goes.length > 0 && (
        <>
          <h3>This goes</h3>
          <ul>
            {goes.map(({ kind, title }) => (
              <li key={kind}>
                {title}
                {kind === 'models' && ` (${gb(data.sizes.models)})`}
                {kind === 'files' && `, to the ${BIN}`}
              </li>
            ))}
          </ul>
        </>
      )}
      {(stays.length > 0 || data.ownFolders.length > 0) && (
        <>
          <h3>This stays on your computer</h3>
          <ul>
            {stays.map(({ kind, title }) => (
              <li key={kind}>
                {title}
                {kind === 'models' && ` (${gb(data.sizes.models)} in ${data.places.models})`}
                {kind === 'files' && ` (${data.places.files})`}
              </li>
            ))}
            {data.ownFolders.map((folder) => (
              <li key={folder}>Your own folder {folder}</li>
            ))}
          </ul>
        </>
      )}
      <p>
        {uninstall ? LEAVING[data.uninstall] : 'The app closes and opens again.'} Jobs that are
        running stop.
        {picked.some((kind) => kind !== 'files') && ' What is deleted can’t come back.'}
      </p>
    </div>
  );
}

/** "Delete my data" and "Uninstall": first what goes, then once more in full before it happens. */
export function EraseSheet({ uninstall, onClose }: { uninstall: boolean; onClose: () => void }) {
  const [data, setData] = useState<KeptData | null>(null);
  const [picked, setPicked] = useState<DataKind[]>([]);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    window.electron.brandy.data.state().then(
      (state) => {
        setData(state);
        if (!uninstall) setPicked(usual(state, false));
      },
      (error) => setProblem(errorMessage(error))
    );
  }, [uninstall]);

  const go = async () => {
    setBusy(true);
    setProblem('');
    try {
      if (picked.includes('jobs')) LocalMessageStorage.clearHistory();
      if (picked.includes('models')) forgetDownloads();
      if (picked.includes('keys')) forgetRestingTools();
      await window.electron.brandy.data.remove(picked, uninstall);
    } catch (error) {
      setBusy(false);
      setProblem(
        `Nothing was deleted. Close the files that are open from ${data?.places.files} and try again. ${errorMessage(error)}`
      );
    }
  };

  const title = uninstall ? 'Uninstall Brandy Agents' : 'Delete my data';
  const verb = uninstall ? (picked.length ? 'Delete and uninstall' : 'Uninstall') : 'Delete';
  return (
    <Sheet label={title} onClose={busy ? () => {} : onClose} size="wide">
      <h2 className="b-h2">{sure && !uninstall ? 'Delete this?' : title}</h2>
      {!sure && !uninstall && <p className="b-sheet-p">Pick what goes. The rest stays as it is.</p>}
      {!data && !problem && <p className="b-sheet-p">Looking at what is here…</p>}
      {data && !sure && uninstall && (
        <div className="b-where b-leave" role="radiogroup" aria-label="What happens to my data">
          <label className="b-choice">
            <input
              type="radio"
              className="b-radio"
              name="keep"
              data-first
              checked={picked.length === 0}
              onChange={() => setPicked([])}
            />
            <span>
              <b>Keep my data</b>
              <small>All of it is back when you install the app again.</small>
            </span>
          </label>
          <label className="b-choice">
            <input
              type="radio"
              className="b-radio"
              name="keep"
              checked={picked.length > 0}
              onChange={() => setPicked(usual(data, true))}
            />
            <span>
              <b>Delete my data too</b>
              <small>You pick what goes.</small>
            </span>
          </label>
        </div>
      )}
      {data && !sure && (!uninstall || picked.length > 0) && (
        <Picks data={data} picked={picked} onPick={setPicked} />
      )}
      {data && sure && <Sure data={data} picked={picked} uninstall={uninstall} />}
      {problem && <Problem>{problem}</Problem>}
      <div className="b-act b-end">
        {sure ? (
          <>
            <Btn onClick={() => setSure(false)} disabled={busy}>
              Back
            </Btn>
            <Btn look="ink" onClick={() => void go()} disabled={busy}>
              {busy ? 'Closing the app…' : verb}
            </Btn>
          </>
        ) : (
          <>
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn
              look="primary"
              onClick={() => setSure(true)}
              disabled={!data || (!uninstall && picked.length === 0)}
            >
              Next
            </Btn>
          </>
        )}
      </div>
    </Sheet>
  );
}
