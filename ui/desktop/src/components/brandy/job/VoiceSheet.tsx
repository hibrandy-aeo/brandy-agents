import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { getDictationConfig } from '../../../acp/dictation';
import { useFeatures } from '../../../contexts/FeaturesContext';
import { toastSuccess } from '../../../toasts';
import { SpeechLanguage } from '../settings/SpeechLanguage';
import { SpeechModels } from '../settings/SpeechModels';
import { useEngineSetting } from '../settings/useSetting';
import { Rows } from '../settings/rows';
import { Btn, Sheet } from '../ui';

/** Sets up speaking in one step, right where the microphone is. */
export function VoiceSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { localInference } = useFeatures();
  const { save } = useEngineSetting<string>('voice_dictation_provider');

  const check = useCallback(async () => {
    if (!(await getDictationConfig()).local?.configured) return;
    await save('local');
    toastSuccess({ title: 'You can speak now', msg: 'Click the microphone and talk.' });
    onClose();
  }, [save, onClose]);

  return (
    <Sheet label="Speak instead of type" onClose={onClose}>
      <h2 className="b-h2">Speak instead of type</h2>
      {localInference && (
        <>
          <p className="b-sheet-p">
            A small free model on this computer writes down what you say. Your voice never leaves
            it.
          </p>
          <Rows>
            <SpeechLanguage />
            <SpeechModels onChange={() => void check()} />
          </Rows>
        </>
      )}
      <div className="b-act">
        <button
          type="button"
          className="b-link"
          onClick={() => {
            onClose();
            navigate('/settings?section=voice');
          }}
        >
          Use an online service instead
        </button>
        <span className="b-grow" />
        <Btn onClick={onClose}>Not now</Btn>
      </div>
    </Sheet>
  );
}
