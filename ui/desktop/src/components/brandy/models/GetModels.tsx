import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  getRepoFiles,
  searchHfModels,
  type HfModelInfo,
  type HfModelVariant,
} from '../../../acp/local-inference';
import type { Computer, ModelStorage } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { modelName } from '../modelNames';
import { refreshModelStorage } from '../modelStorage';
import { madeBy, ToolLogo } from '../ToolLogo';
import { Btn, gb, Icon, Problem } from '../ui';
import { startDownload, type Download, type Wanted } from './downloads';
import { drivesOf, heldBytes, roomFor } from './place';
import { PlaceSheet } from './PlaceSheet';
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
} from './suggested';

/** Asks where to save only when there is something to decide. */
function useFetch(downloads: Download[]) {
  const [asking, setAsking] = useState<{ storage: ModelStorage; wanted: Wanted } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { currentModel } = useModelAndProvider();

  const get = async (model: Omit<Wanted, 'useWhenDone'>) => {
    setBusy(model.repo);
    setError('');
    try {
      const wanted = { ...model, useWhenDone: !currentModel };
      const storage = await refreshModelStorage();
      if (!storage) throw new Error('The drives could not be read.');
      const fits = storage.free >= roomFor(wanted.size);
      const settled = heldBytes(storage) > 0 || downloads.length > 0;
      if (fits && (settled || drivesOf(storage).length === 1)) await startDownload(wanted);
      else setAsking({ storage, wanted });
    } catch (e) {
      console.error('[Brandy] The download did not start:', e);
      setError(
        `The download did not start. Check the internet connection and try again. ${errorMessage(e)}`
      );
    } finally {
      setBusy('');
    }
  };

  const sheet = asking && <PlaceSheet {...asking} onClose={() => setAsking(null)} />;
  return { get, busy, error, sheet };
}

const openPage = (repo: string) =>
  void window.electron.openExternal(`https://huggingface.co/${repo}`);

function SuggestedRow({
  model,
  best = false,
  busy,
  onGet,
  children,
}: {
  model: Suggested;
  best?: boolean;
  /** The repository that is about to be fetched. */
  busy: string;
  onGet: (model: Suggested) => void;
  children: ReactNode;
}) {
  return (
    <li className={best ? 'b-bestmodel' : undefined}>
      <ToolLogo name={model.name} picture={madeBy(model.name)} />
      <div>
        {best && <small>Best for this computer</small>}
        <b>{model.name}</b>
        <p className="b-dim">{model.about}</p>
        <p className={best ? undefined : 'b-dim'}>
          {children} Free, {model.license}.{' '}
          <button
            type="button"
            className="b-link"
            aria-label={`Read about ${model.name}`}
            onClick={() => openPage(model.repo)}
          >
            Read about it
          </button>
        </p>
      </div>
      <Btn look={best ? 'primary' : 'plain'} disabled={!!busy} onClick={() => onGet(model)}>
        {busy === model.repo ? 'Starting…' : `Download ${gb(sizeOf(model))}`}
      </Btn>
    </li>
  );
}

/** The one we recommend, the others that run here, and those that need a stronger computer. */
function Offers({
  computer,
  isTaken,
  busy,
  onGet,
}: {
  computer: Computer;
  isTaken: (repo: string) => boolean;
  busy: string;
  onGet: (model: Suggested) => void;
}) {
  const [open, setOpen] = useState(false);
  const best = bestFor(computer);
  const offers = SUGGESTED.filter((model) => !isTaken(model.repo));
  const runs = offers.filter((model) => runsHere(model, computer));
  const tooLarge = offers.filter((model) => !runsHere(model, computer));
  const others = runs.filter((model) => model !== best);
  return (
    <>
      <ul className="b-autolist">
        {best && runs.includes(best) && (
          <SuggestedRow model={best} best busy={busy} onGet={onGet}>
            {whyBest(best, computer)}
          </SuggestedRow>
        )}
        {others.map((model) => (
          <SuggestedRow key={model.repo} model={model} busy={busy} onGet={onGet}>
            {paceWord(paceOf(model, computer))} on this computer.
          </SuggestedRow>
        ))}
        {open &&
          tooLarge.map((model) => (
            <SuggestedRow key={model.repo} model={model} busy={busy} onGet={onGet}>
              Too large for this computer. {needs(model)}
            </SuggestedRow>
          ))}
      </ul>
      {tooLarge.length > 0 && !open && (
        <button type="button" className="b-link b-showall" onClick={() => setOpen(true)}>
          Show {tooLarge.length} that {tooLarge.length === 1 ? 'needs' : 'need'} a stronger computer
        </button>
      )}
    </>
  );
}

interface Found {
  model: HfModelInfo;
  variants: (HfModelVariant & { filename: string })[];
  best: number;
}

const hasFile = (variant: HfModelVariant): variant is Found['variants'][number] =>
  variant.supported && !!variant.filename?.endsWith('.gguf');

async function find(query: string): Promise<Found[]> {
  const models = await searchHfModels(query, 12);
  const found = await Promise.all(
    models.map(async (model) => {
      const files = await getRepoFiles(model.repoId).catch(() => null);
      const variants = files?.variants.filter(hasFile) ?? [];
      const advised = files?.variants[files.recommendedIndex ?? 0];
      const best = Math.max(
        0,
        variants.findIndex((variant) => variant.downloadId === advised?.downloadId)
      );
      return { model, variants, best };
    })
  );
  return found.filter((entry) => entry.variants.length > 0);
}

function FoundRow({
  found: { model, variants, best },
  busy,
  onGet,
}: {
  found: Found;
  busy: string;
  onGet: (wanted: Omit<Wanted, 'useWhenDone'>) => void;
}) {
  const [index, setIndex] = useState(best);
  const name = modelName(model.repoId);
  const { filename, sizeBytes } = variants[index];
  return (
    <li>
      <ToolLogo name={name} picture={madeBy(name)} />
      <div>
        <b className="b-break">{name}</b>
        <p className="b-dim">
          By {model.author}, {model.downloads.toLocaleString()} downloads
        </p>
      </div>
      <select
        className="b-input b-short"
        aria-label={`Version of ${name}`}
        value={index}
        onChange={(event) => setIndex(Number(event.target.value))}
      >
        {variants.map((option, place) => (
          <option key={option.downloadId} value={place}>
            {gb(option.sizeBytes)}, {option.label}
            {place === best ? ' (advised)' : ''}
          </option>
        ))}
      </select>
      <Btn
        disabled={!!busy}
        onClick={() => onGet({ name, size: sizeBytes, repo: model.repoId, file: filename })}
      >
        {busy === model.repoId ? 'Starting…' : 'Download'}
      </Btn>
    </li>
  );
}

/** The models we suggest for this computer, and a search over everything on Hugging Face. */
export function GetModels({
  computer,
  have,
  downloads,
}: {
  computer: Computer;
  /** Repositories of the models that are here already. */
  have: string[];
  downloads: Download[];
}) {
  const { get, busy, error, sheet } = useFetch(downloads);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef('');

  const taken = [...have, ...downloads.map((download) => download.repo)];

  useEffect(() => {
    const words = query.trim();
    latest.current = words;
    setFailed(false);
    if (words.length < 2) {
      setFound(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const wait = setTimeout(() => {
      find(words)
        .then(
          (results) => latest.current === words && setFound(results),
          () => latest.current === words && setFailed(true)
        )
        .finally(() => latest.current === words && setSearching(false));
    }, 400);
    return () => clearTimeout(wait);
  }, [query]);

  return (
    <>
      {error && <Problem>{error}</Problem>}
      <Offers
        computer={computer}
        isTaken={(repo) => taken.includes(repo)}
        busy={busy}
        onGet={(model) =>
          void get({ name: model.name, size: sizeOf(model), repo: model.repo, file: model.file })
        }
      />
      <h2 className="b-h2 b-gap">Find another model</h2>
      <p className="b-dim b-intro">Search the free models on Hugging Face.</p>
      <label className="b-searchbox">
        <Icon name="search" />
        <input
          type="search"
          aria-label="Search Hugging Face"
          placeholder="Llama, Gemma, Mistral"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {searching && <i className="b-run-dots" role="status" aria-label="Searching" />}
      </label>
      {failed && <Problem>Hugging Face did not answer. Check the internet connection.</Problem>}
      {found?.length === 0 && !searching && (
        <p className="b-dim">Nothing there that can run on this computer. Try another name.</p>
      )}
      {!!found?.length && (
        <ul className="b-autolist">
          {found.map((entry) => (
            <FoundRow
              key={entry.model.repoId}
              found={entry}
              busy={busy}
              onGet={(wanted) => void get(wanted)}
            />
          ))}
        </ul>
      )}
      {sheet}
    </>
  );
}
