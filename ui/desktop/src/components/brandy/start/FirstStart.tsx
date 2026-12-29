import { useEffect, useState, type ReactNode } from 'react';
import type { Computer, Drive, ModelStorage } from '../../../brandy/api';
import type { ProviderDetails } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { useFeatures } from '../../../contexts/FeaturesContext';
import { TitleBar } from '../../Layout/TitleBar';
import { rememberWelcome, useAccount, wasWelcomed, WELCOME } from '../account/account';
import { AccountForm } from '../account/AccountForm';
import { modelName } from '../modelNames';
import { useModelStorage } from '../modelStorage';
import { ChooseModel } from '../models/ChooseModel';
import { partsLine, useComputer } from '../models/computer';
import { DrivePicker, suggestDrive } from '../models/DrivePicker';
import {
  cancelDownload,
  startDownload,
  useDownloads,
  useLocalModels,
  type Download,
  type Wanted,
} from '../models/downloads';
import { bestPick, type Pick } from '../models/modelList';
import { OwnService } from '../models/OwnService';
import { driveLabel, fetchModelTo, roomAt, roomFor } from '../models/place';
import { percentOf, progressLine, whyStopped } from '../models/progress';
import { ServiceList } from '../models/ServiceList';
import { serviceName } from '../models/services';
import { ServiceSetup } from '../models/ServiceSetup';
import {
  bestFor,
  needs,
  paceOf,
  paceWord,
  runsHere,
  sizeOf,
  SUGGESTED,
  whyBest,
  type Suggested,
} from '../models/suggested';
import { useChangeModel } from '../models/useChangeModel';
import { usePutToWork } from '../models/usePutToWork';
import { madeBy, ToolLogo } from '../ToolLogo';
import { Btn, FieldArt, gb, Logo, Problem } from '../ui';

/** The first screens of the app: who we are on the left, one question on the right. */
export function StartFrame({ children }: { children: ReactNode }) {
  return (
    <div className="b-app">
      <TitleBar />
      <div className="b-setup">
        <aside>
          <div className="b-setup-b">
            <Logo white />
            <span>Brandy Agents</span>
          </div>
          <p className="b-say">A marketing team that lives on your computer.</p>
          <FieldArt />
        </aside>
        <main className="b-setup-m">
          <div className="b-setup-in">{children}</div>
        </main>
      </div>
    </div>
  );
}

function useFetchTo() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fetchTo = async (drive: Drive, wanted: Wanted) => {
    setBusy(true);
    setError('');
    try {
      const { restart } = await fetchModelTo(drive.dir, wanted);
      if (restart) window.electron.restartApp();
    } catch (e) {
      console.error('[Brandy] The first download did not start:', e);
      setError(
        `The download did not start. Check the internet connection and try again. ${errorMessage(e)}`
      );
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, fetchTo };
}

const fits = (storage: ModelStorage, drive: Drive, size: number) =>
  drive.free >= roomAt(storage, drive, size);

/** The best one first, then the others that run here. */
function offersFor(computer: Computer, here: { repo: string }[]): Suggested[] {
  const best = bestFor(computer);
  const runs = SUGGESTED.filter((model) => runsHere(model, computer) && model !== best);
  return [...(best ? [best] : []), ...runs].filter(
    (model) => !here.some(({ repo }) => repo === model.repo)
  );
}

function ModelRow({
  name,
  tag,
  help,
  side,
  checked,
  onPick,
}: {
  name: string;
  tag?: string;
  help: string;
  side: string;
  checked: boolean;
  onPick: () => void;
}) {
  return (
    <label className="b-pick b-choice">
      <input type="radio" className="b-radio" name="model" checked={checked} onChange={onPick} />
      <ToolLogo name={name} picture={madeBy(name)} />
      <span className="b-p-b">
        <b>{name}</b> {tag && <em className="b-besttag">{tag}</em>}
        <small>{help}</small>
      </span>
      <span className="b-p-s">{side}</span>
    </label>
  );
}

function OnThisComputer({ storage, computer }: { storage: ModelStorage; computer: Computer }) {
  const here = useLocalModels() ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<Drive | null>(null);
  const [open, setOpen] = useState(false);
  const { busy, error, fetchTo } = useFetchTo();
  const putToWork = usePutToWork();

  const best = bestFor(computer);
  const offers = offersFor(computer, here);
  const tooLarge = SUGGESTED.filter((model) => !runsHere(model, computer));
  const first =
    offers.find((one) => suggestDrive(storage, sizeOf(one))) ?? offers[0] ?? tooLarge[0];
  const id = chosen ?? here[0]?.id ?? first.repo;
  const model = SUGGESTED.find((one) => one.repo === id);
  const drive = !model
    ? null
    : picked && fits(storage, picked, sizeOf(model))
      ? picked
      : suggestDrive(storage, sizeOf(model));
  const helpOf = (one: Suggested) => {
    if (!runsHere(one, computer)) return `${one.about} Too large for this computer. ${needs(one)}`;
    if (one === best) return `${one.about} ${whyBest(one, computer)}`;
    return `${one.about} ${paceWord(paceOf(one, computer))} on this computer.`;
  };

  return (
    <>
      {storage.missing && (
        <Problem>
          Your models are in {storage.dir}, and that drive isn’t connected. Plug it in and open the
          app again, or download a model below.
        </Problem>
      )}
      <h2 className="b-h2">Pick a model</h2>
      <p className="b-dim b-intro">This computer has {partsLine(computer)}.</p>
      <div className="b-picks" role="radiogroup" aria-label="Model">
        {here.map((mine) => (
          <ModelRow
            key={mine.id}
            name={modelName(mine.id)}
            help="On this computer already."
            side={gb(mine.size)}
            checked={id === mine.id}
            onPick={() => setChosen(mine.id)}
          />
        ))}
        {[...offers, ...(open ? tooLarge : [])].map((one) => (
          <ModelRow
            key={one.repo}
            name={one.name}
            tag={one === best ? 'Best for this computer' : undefined}
            help={helpOf(one)}
            side={gb(sizeOf(one))}
            checked={id === one.repo}
            onPick={() => setChosen(one.repo)}
          />
        ))}
      </div>
      {tooLarge.length > 0 && !open && (
        <button type="button" className="b-link b-showall" onClick={() => setOpen(true)}>
          Show {tooLarge.length} that {tooLarge.length === 1 ? 'needs' : 'need'} a stronger computer
        </button>
      )}
      {model && (
        <>
          <h2 className="b-h2">Save it on</h2>
          <DrivePicker storage={storage} size={sizeOf(model)} picked={drive} onPick={setPicked} />
        </>
      )}
      {error && <Problem>{error}</Problem>}
      <div className="b-act">
        <span className="b-grow" />
        {model ? (
          <Btn
            look="primary"
            disabled={busy || !drive}
            onClick={() =>
              void fetchTo(drive!, {
                name: model.name,
                size: sizeOf(model),
                repo: model.repo,
                file: model.file,
                useWhenDone: true,
              })
            }
          >
            {busy
              ? 'Starting…'
              : drive
                ? `Download ${gb(sizeOf(model))} to ${driveLabel(drive.name)}`
                : 'Pick a drive with room'}
          </Btn>
        ) : (
          <Btn look="primary" onClick={() => void putToWork(id)}>
            Start with {modelName(id)}
          </Btn>
        )}
      </div>
    </>
  );
}

type OnlineStep =
  | { at: 'list' }
  | { at: 'service'; service: ProviderDetails }
  | { at: 'own' }
  | { at: 'model'; service: string };

function Online({ onLocal }: { onLocal: () => void }) {
  const [step, setStep] = useState<OnlineStep>({ at: 'list' });
  const change = useChangeModel(null);

  const pick = (choice: Pick, service: string) => change(choice, service, null);
  const connected = async (service: ProviderDetails) => {
    const best = await bestPick(service);
    const started = best && (await pick(best, serviceName(service)));
    if (!started) setStep({ at: 'model', service: service.name });
  };
  const back = () => setStep({ at: 'list' });

  if (step.at === 'service') {
    return (
      <ServiceSetup
        service={step.service}
        action="Check the key and start"
        onBack={back}
        onDone={(service) => void connected(service)}
      />
    );
  }
  if (step.at === 'own') {
    return <OwnService onBack={back} onDone={(service) => void connected(service)} />;
  }
  if (step.at === 'model') {
    return (
      <ChooseModel
        first={step.service}
        current={null}
        about="New threads start with this model."
        onPick={(choice, service) => void pick(choice, service)}
        onAddService={back}
        onDownload={onLocal}
      />
    );
  }
  return (
    <>
      <h2 className="b-h2">Which service?</h2>
      <ServiceList
        onPick={(service) => setStep({ at: 'service', service })}
        onOwn={() => setStep({ at: 'own' })}
      />
    </>
  );
}

function Loading({ download, onLookAround }: { download: Download; onLookAround: () => void }) {
  const storage = useModelStorage();
  const [error, setError] = useState('');
  const failed = download.state === 'failed';
  const percent = percentOf(download);
  return (
    <>
      <h1 className="b-h1">
        {failed ? `${download.name} stopped` : `Downloading ${download.name}`}
      </h1>
      <p className="b-lead">
        {failed
          ? whyStopped(download)
          : 'You can look around while it finishes. If you close the app, it goes on where it was next time.'}
      </p>
      <div className="b-load">
        <p className="b-pct">
          <b>{percent}</b>%
        </p>
        <div
          className="b-meter b-tall"
          role="progressbar"
          aria-label={download.name}
          aria-valuenow={percent}
        >
          <i className="b-go" style={{ width: `${percent}%` }} />
        </div>
        <p className="b-dim">
          {progressLine(download)}
          {storage && `. Saving to ${storage.dir}`}
        </p>
      </div>
      {error && <Problem>{error}</Problem>}
      <div className="b-act">
        <Btn onClick={() => void cancelDownload(download.id)}>Cancel</Btn>
        <span className="b-grow" />
        <Btn look={failed ? 'plain' : 'primary'} onClick={onLookAround}>
          Look around
        </Btn>
        {failed && (
          <Btn
            look="primary"
            onClick={() => void startDownload(download).catch((e) => setError(errorMessage(e)))}
          >
            Try again
          </Btn>
        )}
      </div>
    </>
  );
}

function OutOfRoom({ download, storage }: { download: Download; storage: ModelStorage }) {
  const [picked, setPicked] = useState<Drive | null>(null);
  const { busy, error, fetchTo } = useFetchTo();
  const drive = picked ?? suggestDrive(storage, download.size);
  const full = driveLabel(storage.drive);
  return (
    <>
      <h1 className="b-h1">{full === 'this computer' ? 'The drive' : full} ran out of room</h1>
      <p className="b-lead">
        {download.name} needs {gb(roomFor(download.size))} and {full} has {gb(storage.free)} left.
        Your files are fine, and the unfinished download is deleted.
      </p>
      <h2 className="b-h2">Save it somewhere else</h2>
      <DrivePicker storage={storage} size={download.size} picked={drive} onPick={setPicked} />
      {error && <Problem>{error}</Problem>}
      <div className="b-act">
        <Btn onClick={() => void cancelDownload(download.id)}>Pick a smaller model</Btn>
        <span className="b-grow" />
        <Btn
          look="primary"
          disabled={busy || !drive}
          onClick={() => void fetchTo(drive!, download)}
        >
          {drive ? `Continue on ${driveLabel(drive.name)}` : 'Pick a drive with room'}
        </Btn>
      </div>
    </>
  );
}

function Where({ onLater }: { onLater: () => void }) {
  const { localInference } = useFeatures();
  const storage = useModelStorage();
  const computer = useComputer();
  const [online, setOnline] = useState(false);
  const canRun = localInference && computer?.canRun !== false;
  const local = canRun && !online;
  return (
    <>
      <h1 className="b-h1">Where should the AI run?</h1>
      {canRun && (
        <div className="b-where" role="radiogroup" aria-label="Where the AI runs">
          <label className="b-choice">
            <input
              type="radio"
              className="b-radio"
              name="where"
              checked={local}
              onChange={() => setOnline(false)}
            />
            <span>
              <b>On this computer</b>
              <small>Free and private.</small>
            </span>
          </label>
          <label className="b-choice">
            <input
              type="radio"
              className="b-radio"
              name="where"
              checked={!local}
              onChange={() => setOnline(true)}
            />
            <span>
              <b>Online, with my plan or key</b>
              <small>Fast and strong. ChatGPT, Claude and others.</small>
            </span>
          </label>
        </div>
      )}
      {!local && <Online onLocal={() => setOnline(false)} />}
      {local && storage && computer && <OnThisComputer storage={storage} computer={computer} />}
      {local && !(storage && computer) && (
        <i className="b-run-dots" role="status" aria-label="Looking at your computer" />
      )}
      <button type="button" className="b-link b-later" onClick={onLater}>
        Set this up later and look around first
      </button>
      <p className="b-note b-later">
        No account needed and no usage tracking.{' '}
        <button
          type="button"
          className="b-link"
          onClick={() => void window.electron.brandy.openPrivacyNote()}
        >
          What leaves this computer
        </button>
      </p>
    </>
  );
}

/** Nobody waits long for our website: without a quick answer the start goes on. */
function useWelcome() {
  const account = useAccount();
  const [late, setLate] = useState(false);
  const [skipped, setSkipped] = useState(wasWelcomed);
  const answered = account !== null;
  useEffect(() => {
    if (answered) return;
    const timer = setTimeout(() => setLate(true), 1500);
    return () => clearTimeout(timer);
  }, [answered]);
  const skip = () => {
    rememberWelcome();
    setSkipped(true);
  };
  const wanted = account ? account.open && account.step !== 'in' : null;
  return { asks: skipped || late ? false : wanted, skip };
}

/** Ends by itself once a model is in place. */
export function FirstStart({ onLookAround }: { onLookAround: () => void }) {
  const storage = useModelStorage();
  const download = useDownloads()[0];
  const { asks, skip } = useWelcome();
  if (!download && asks !== false) {
    return (
      <StartFrame>
        {asks && <AccountForm {...WELCOME} onDone={skip} />}
        {!asks && <i className="b-run-dots" role="status" aria-label="Starting" />}
      </StartFrame>
    );
  }
  return (
    <StartFrame>
      {!download && <Where onLater={onLookAround} />}
      {download?.state === 'full' && storage && <OutOfRoom download={download} storage={storage} />}
      {download && download.state !== 'full' && (
        <Loading download={download} onLookAround={onLookAround} />
      )}
    </StartFrame>
  );
}
