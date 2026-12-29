import { useCallback, useEffect, useState } from 'react';
import {
  cancelLocalDictationModelDownload,
  deleteLocalDictationModel,
  downloadLocalDictationModel,
  getLocalDictationModelDownloadProgress,
  listLocalDictationModels,
  type LocalDictationModel,
} from '../../../acp/dictation';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, IconBtn, Problem } from '../ui';
import { Row } from './rows';
import { useEngineSetting } from './useSetting';
import { useKept } from '../kept';

const POLL_MS = 600;
const ABOUT: Record<string, string> = {
  tiny: 'The fastest. Fine for short, clear sentences.',
  base: 'Fast, with fewer mistakes.',
  small: 'Good with names and accents. A little slower.',
  medium: 'Makes the fewest mistakes. Needs a strong computer.',
};
const nameOf = (id: string) => id[0].toUpperCase() + id.slice(1).replace(/[-_.]+/g, ' ');

/** The models that turn speech into text on this computer. */
export function SpeechModels({ onChange }: { onChange: () => void }) {
  const [models, setModels] = useKept<LocalDictationModel[]>('speech models', []);
  const [all, setAll] = useState(false);
  const [coming, setComing] = useState<{ id: string; percent: number } | null>(null);
  const [error, setError] = useState('');
  const chosen = useEngineSetting<string>('LOCAL_WHISPER_MODEL');

  const load = useCallback(async () => {
    setModels(await listLocalDictationModels());
    onChange();
  }, [onChange, setModels]);
  useEffect(() => {
    load().catch((e) => setError(errorMessage(e)));
  }, [load]);

  const comingId = coming?.id;
  useEffect(() => {
    if (!comingId) return;
    const timer = setInterval(async () => {
      const progress = await getLocalDictationModelDownloadProgress(comingId).catch(() => null);
      if (progress?.status === 'downloading') {
        setComing({ id: comingId, percent: Math.floor(progress.progressPercent) });
        return;
      }
      clearInterval(timer);
      setComing(null);
      if (progress?.status === 'completed') await chosen.save(comingId);
      else setError(`The download stopped. ${progress?.error ?? ''}`);
      await load();
    }, POLL_MS);
    return () => clearInterval(timer);
    // Only a new download starts a new timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comingId]);

  const get = async (id: string) => {
    setError('');
    try {
      await downloadLocalDictationModel(id);
      setComing({ id, percent: 0 });
    } catch (e) {
      setError(`The download did not start. ${errorMessage(e)}`);
    }
  };
  const cancel = async (id: string) => {
    setComing(null);
    await cancelLocalDictationModelDownload(id).catch(() => {});
    await load();
  };
  const remove = async (id: string) => {
    await deleteLocalDictationModel(id);
    if (chosen.value === id) await chosen.save(null);
    await load();
  };

  const shown = models.filter((model) => all || model.recommended || model.downloaded);
  return (
    <>
      {error && (
        <li>
          <Problem>{error}</Problem>
        </li>
      )}
      {shown.map((model) => (
        <Row
          key={model.id}
          title={
            <>
              {nameOf(model.id)}
              {model.recommended && <i className="b-besttag">Best for this computer</i>}
            </>
          }
          help={ABOUT[model.id] ?? model.description}
        >
          {coming?.id === model.id ? (
            <>
              <span className="b-dim" role="status">
                {coming.percent}%
              </span>
              <Btn onClick={() => void cancel(model.id)}>Cancel</Btn>
            </>
          ) : model.downloaded ? (
            <>
              {chosen.value === model.id ? (
                <span className="b-dim">In use</span>
              ) : (
                <Btn onClick={() => void chosen.save(model.id).then(onChange)}>Use this one</Btn>
              )}
              <IconBtn
                icon="bin"
                label={`Delete ${nameOf(model.id)}`}
                onClick={() => void remove(model.id)}
              />
            </>
          ) : (
            <Btn
              look={model.recommended ? 'primary' : 'plain'}
              disabled={!!coming}
              onClick={() => void get(model.id)}
            >
              Download {model.sizeMb} MB
            </Btn>
          )}
        </Row>
      ))}
      {!all && shown.length < models.length && (
        <li>
          <button type="button" className="b-link" onClick={() => setAll(true)}>
            Show all {models.length}
          </button>
        </li>
      )}
    </>
  );
}
