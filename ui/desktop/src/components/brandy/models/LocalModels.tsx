import { useState } from 'react';
import type { LocalModel, ModelStorage } from '../../../brandy/api';
import { toastError, toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { MoreMenu } from '../menu';
import { LOCAL_PROVIDER, modelName } from '../modelNames';
import { refreshModelStorage, useModelStorage } from '../modelStorage';
import { madeBy, ToolLogo } from '../ToolLogo';
import { Btn, Confirm, gb, Icon, Problem, Spark } from '../ui';
import { partsLine, tryCard, useComputer } from './computer';
import {
  cancelDownload,
  refreshLocalModels,
  startDownload,
  useDownloads,
  useLocalModels,
  type Download,
} from './downloads';
import { SpaceMeter } from './DrivePicker';
import { GetModels } from './GetModels';
import { LocalModelSettings } from './LocalModelSettings';
import { onThisComputer } from './modelList';
import { ModelSheet, type ModelStep } from './ModelSheet';
import { driveLabel } from './place';
import { PlaceSheet } from './PlaceSheet';
import { percentOf, progressLine, whyStopped } from './progress';
import { useServices } from './services';
import { wordsOf } from './suggested';
import { useChangeModel } from './useChangeModel';

function Place({
  storage,
  downloading,
  onMove,
}: {
  storage: ModelStorage;
  downloading: boolean;
  onMove: () => void;
}) {
  const drive = driveLabel(storage.drive);
  const clear = async () => {
    await window.electron.brandy.models.clearUnfinished();
    await refreshModelStorage();
  };
  if (storage.missing) {
    return (
      <Problem onRetry={() => void refreshModelStorage()}>
        Your models are in {storage.dir}, and that drive isn’t connected. Plug it in, or download a
        model again below.
      </Problem>
    );
  }
  return (
    <section className="b-place">
      <div className="b-place-h">
        <Icon name="drive" />
        <div>
          <b>{storage.dir}</b>
          <p className="b-dim">
            {gb(storage.used)} used, {gb(storage.free)} free on {drive}
          </p>
        </div>
        <span className="b-grow" />
        <Btn disabled={downloading} onClick={onMove}>
          Move to another drive
        </Btn>
      </div>
      <SpaceMeter free={storage.free} total={storage.total} own={storage.used} />
      {downloading && <p className="b-note">You can move them when the download is done.</p>}
      {storage.unfinished > 0 && !downloading && (
        <p className="b-note">
          {gb(storage.unfinished)} of a download that stopped is still here.{' '}
          <button type="button" className="b-link" onClick={() => void clear()}>
            Delete it
          </button>
        </p>
      )}
    </section>
  );
}

/** A model that is on its way, or that got stuck. */
export function DownloadRow({
  download,
  onElsewhere,
}: {
  download: Download;
  onElsewhere: () => void;
}) {
  const { state } = download;
  if (state === 'running') {
    return (
      <li className="b-coming">
        <ToolLogo name={download.name} picture={madeBy(download.name)} />
        <div>
          <b>{download.name}</b>
          <p className="b-dim">{progressLine(download)}</p>
          <span
            className="b-meter"
            role="progressbar"
            aria-label={download.name}
            aria-valuenow={percentOf(download)}
          >
            <i className="b-go" style={{ width: `${percentOf(download)}%` }} />
          </span>
        </div>
        <Btn onClick={() => void cancelDownload(download.id)}>Cancel</Btn>
      </li>
    );
  }
  const full = state === 'full';
  return (
    <li>
      <Spark />
      <div role="alert">
        <b>{download.name}</b>
        <p>
          {full
            ? 'The drive ran out of room. The unfinished part is deleted, and your files are fine.'
            : whyStopped(download)}
        </p>
      </div>
      <Btn onClick={() => void cancelDownload(download.id)}>Forget it</Btn>
      {full ? (
        <Btn look="ink" onClick={onElsewhere}>
          Use another drive
        </Btn>
      ) : (
        <Btn
          look="ink"
          onClick={() =>
            void startDownload(download).catch((e) =>
              toastError({ title: `${download.name} did not start`, msg: errorMessage(e) })
            )
          }
        >
          Try again
        </Btn>
      )}
    </li>
  );
}

const PROGRAMS = { ollama: 'Ollama', lmstudio: 'LM Studio' };

function ConnectLink({
  name,
  onOpen,
}: {
  name: keyof typeof PROGRAMS;
  onOpen: (step: ModelStep) => void;
}) {
  const service = useServices()?.find((one) => one.name === name);
  return (
    <button
      type="button"
      className="b-link"
      onClick={() => onOpen(service ? { at: 'service', service } : { at: 'services' })}
    >
      {PROGRAMS[name]}
    </button>
  );
}

function stateLine({ size, awake, onCard = 0, offCard, speed, seesPictures }: LocalModel): string {
  const where =
    onCard > 0.99
      ? 'on the graphics card'
      : onCard > 0
        ? `${Math.round(onCard * 100)}% on the graphics card`
        : 'in memory';
  return [
    gb(size),
    ...(speed
      ? [`writes about ${Math.max(1, Math.round(wordsOf(speed.writes)))} words a second here`]
      : []),
    ...(seesPictures ? ['can look at pictures'] : []),
    ...(awake ? [`awake, ${where}`] : []),
    ...(offCard ? ['runs on the processor, which is slower'] : []),
  ].join(', ');
}

/** The home of the models that run here: where they are, what is there and what fits. */
export function LocalModels() {
  const storage = useModelStorage();
  const computer = useComputer();
  const models = useLocalModels();
  const downloads = useDownloads();
  const { currentModel, currentProvider } = useModelAndProvider();
  const change = useChangeModel(null);
  const [moving, setMoving] = useState<{ again?: Download } | null>(null);
  const [connecting, setConnecting] = useState<ModelStep | null>(null);
  const [tuning, setTuning] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<LocalModel | null>(null);

  if (!storage || !models || !computer) {
    return <i className="b-run-dots" role="status" aria-label="Looking at your computer" />;
  }

  const current =
    currentModel && currentProvider ? { model: currentModel, provider: currentProvider } : null;
  const inUse = (id: string) => currentProvider === LOCAL_PROVIDER && currentModel === id;
  const use = (id: string) => void change(onThisComputer(id), 'this computer', current);

  const remove = async (model: LocalModel) => {
    setDeleting(null);
    try {
      await window.electron.brandy.models.remove(model.id);
      toastSuccess({
        title: `${modelName(model.id)} is deleted`,
        msg: `${gb(model.size)} is free again.`,
      });
    } catch (e) {
      toastError({ title: `Could not delete ${modelName(model.id)}`, msg: errorMessage(e) });
    }
    await Promise.all([refreshLocalModels(), refreshModelStorage()]);
  };

  return (
    <>
      <Place
        storage={storage}
        downloading={downloads.some((download) => download.state === 'running')}
        onMove={() => setMoving({})}
      />
      {(models.length > 0 || downloads.length > 0) && (
        <>
          <h2 className="b-h2">Your models</h2>
          <ul className="b-autolist">
            {downloads.map((download) => (
              <DownloadRow
                key={download.id}
                download={download}
                onElsewhere={() => setMoving({ again: download })}
              />
            ))}
            {models.map((model) => (
              <li key={model.id}>
                <ToolLogo name={modelName(model.id)} picture={madeBy(model.id)} />
                <div>
                  <b>{modelName(model.id)}</b>
                  <p className="b-dim">{stateLine(model)}</p>
                </div>
                {inUse(model.id) ? (
                  <span className="b-dim">In use for new chats</span>
                ) : (
                  <Btn onClick={() => use(model.id)}>Use for new chats</Btn>
                )}
                <MoreMenu
                  label={`More for ${modelName(model.id)}`}
                  items={[
                    { icon: 'settings', label: 'Settings', onSelect: () => setTuning(model.id) },
                    ...(model.offCard
                      ? [
                          {
                            icon: 'refresh' as const,
                            label: 'Try the graphics card again',
                            onSelect: () => void tryCard(model.id).then(refreshLocalModels),
                          },
                        ]
                      : []),
                    ...(model.awake
                      ? [
                          {
                            icon: 'out' as const,
                            label: 'Take it out of memory',
                            onSelect: () =>
                              void window.electron.brandy.models
                                .sleep(model.id)
                                .then(refreshLocalModels),
                          },
                        ]
                      : []),
                    { icon: 'bin', label: 'Delete', onSelect: () => setDeleting(model) },
                  ]}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 className={`b-h2 ${models.length > 0 || downloads.length > 0 ? 'b-gap' : ''}`}>
        Get a model
      </h2>
      {computer.canRun ? (
        <>
          <p className="b-dim b-intro">This computer has {partsLine(computer)}.</p>
          <GetModels
            computer={computer}
            have={models.map((model) => model.repo)}
            downloads={downloads}
          />
        </>
      ) : (
        <p className="b-intro">
          {window.electron.platform === 'darwin'
            ? 'Models on this computer need a Mac with an Apple chip.'
            : 'Models can’t run inside the app on this computer.'}{' '}
          Connect an online service instead, or use a program that you have.
        </p>
      )}
      <p className="b-dim b-gap">
        Do you have <ConnectLink name="ollama" onOpen={setConnecting} /> or{' '}
        <ConnectLink name="lmstudio" onOpen={setConnecting} />? Your models there work here too.
      </p>
      {moving && (
        <PlaceSheet
          storage={storage}
          wanted={moving.again}
          onStarted={() => moving.again && refreshLocalModels()}
          onClose={() => setMoving(null)}
        />
      )}
      {connecting && (
        <ModelSheet current={current} start={connecting} onClose={() => setConnecting(null)} />
      )}
      {tuning && <LocalModelSettings id={tuning} onClose={() => setTuning(null)} />}
      {deleting && (
        <Confirm
          title={`Delete ${modelName(deleting.id)}?`}
          text={
            inUse(deleting.id)
              ? 'New chats use this model now. After this you choose another one. You can download it again at any time.'
              : `This frees ${gb(deleting.size)}. You can download it again at any time.`
          }
          action="Delete the model"
          onConfirm={() => void remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
