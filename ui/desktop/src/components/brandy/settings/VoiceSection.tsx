import { useCallback, useEffect, useState } from 'react';
import { getDictationConfig, type DictationProviders } from '../../../acp/dictation';
import { useFeatures } from '../../../contexts/FeaturesContext';
import type { DictationProvider } from '../../../types/dictation';
import { useConfig } from '../../ConfigContext';
import { MicrophoneSelector } from '../../settings/dictation/MicrophoneSelector';
import { Btn, Toggle } from '../ui';
import { Row, Rows } from './rows';
import { SpeechLanguage } from './SpeechLanguage';
import { SpeechModels } from './SpeechModels';
import { useEngineSetting } from './useSetting';
import { useKept } from '../kept';

const NAMES: Record<DictationProvider, string> = {
  local: 'This computer, free',
  openai: 'OpenAI',
  groq: 'Groq',
  elevenlabs: 'ElevenLabs',
  model: 'The AI model of the chat',
};

function SpeechKey({
  keyName,
  configured,
  service,
  onChange,
}: {
  keyName: string;
  configured: boolean;
  service: string;
  onChange: () => void;
}) {
  const { upsert, remove } = useConfig();
  const [key, setKey] = useState('');
  if (configured) {
    return (
      <Row title={`${service} is connected`} help="Its key is saved on this computer.">
        <Btn onClick={() => void remove(keyName, true).then(onChange)}>Delete the key</Btn>
      </Row>
    );
  }
  return (
    <li>
      <form
        className="b-join b-grow"
        onSubmit={(event) => {
          event.preventDefault();
          void upsert(keyName, key.trim(), true).then(onChange);
        }}
      >
        <input
          className="b-input"
          type="password"
          autoComplete="off"
          aria-label={`Key from ${service}`}
          placeholder={`Paste your key from ${service}`}
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
        <Btn type="submit" look="ink" disabled={!key.trim()}>
          Save the key
        </Btn>
      </form>
    </li>
  );
}

export function VoiceSection({ onConnect }: { onConnect: () => void }) {
  const { localInference } = useFeatures();
  const provider = useEngineSetting<string>('voice_dictation_provider');
  const microphone = useEngineSetting<string>('voice_dictation_preferred_mic');
  const live = useEngineSetting<boolean>('GOOSE_LIVE_VOICE_ENABLED');
  const [providers, setProviders] = useKept<DictationProviders>('dictation', {});
  const [spelling, setSpelling] = useKept<boolean | null>('spelling', null);

  const refresh = useCallback(() => {
    void getDictationConfig().then(setProviders);
  }, [setProviders]);
  useEffect(() => {
    refresh();
    void window.electron.getSpellcheckState().then(setSpelling);
  }, [refresh, setSpelling]);

  const chosen = (provider.value || null) as DictationProvider | null;
  const status = chosen && providers[chosen];
  const offered = (Object.keys(NAMES) as DictationProvider[]).filter(
    (name) => providers[name] && (name !== 'local' || localInference)
  );

  return (
    <>
      <Rows title="Speak instead of type">
        <Row
          title="Who turns your voice into text"
          help={
            chosen === 'local'
              ? 'What you say stays on this computer.'
              : chosen
                ? `What you say is sent to ${chosen === 'model' ? 'your AI service' : NAMES[chosen]}.`
                : 'You can also set this up with the microphone in the message box.'
          }
        >
          <select
            className="b-input b-short"
            aria-label="Who turns your voice into text"
            value={chosen ?? ''}
            disabled={!provider.ready}
            onChange={(event) => void provider.save(event.target.value).then(refresh)}
          >
            <option value="">Off</option>
            {offered.map((name) => (
              <option key={name} value={name}>
                {NAMES[name]}
              </option>
            ))}
          </select>
        </Row>
        {chosen === 'local' && <SpeechLanguage />}
        {chosen === 'local' && <SpeechModels onChange={refresh} />}
        {chosen && chosen !== 'local' && status?.usesProviderConfig && !status.configured && (
          <Row
            title={`${NAMES[chosen]} isn’t connected yet`}
            help="It uses the same key as its models."
          >
            <Btn onClick={onConnect}>Connect it</Btn>
          </Row>
        )}
        {chosen && chosen !== 'local' && status?.configKey && !status.usesProviderConfig && (
          <SpeechKey
            key={chosen}
            keyName={status.configKey}
            configured={status.configured}
            service={NAMES[chosen]}
            onChange={refresh}
          />
        )}
        {chosen && (
          <MicrophoneSelector
            selectedDeviceId={microphone.value || null}
            onDeviceChange={(id) => void microphone.save(id ?? '')}
          />
        )}
      </Rows>
      <Rows title="Talk with Brandy">
        <Row
          title="Live voice"
          help="A spoken conversation. It shows up in the message box when your AI model can do it."
        >
          <Toggle
            label="Live voice"
            on={live.value ?? false}
            disabled={!live.ready}
            onChange={(on) => void live.save(on)}
          />
        </Row>
      </Rows>
      <Rows title="Writing">
        <Row title="Check spelling while you type" help="Starts after a restart.">
          <Toggle
            label="Check spelling while you type"
            on={spelling ?? true}
            disabled={spelling === null}
            onChange={(on) => {
              setSpelling(on);
              void window.electron.setSpellcheck(on);
            }}
          />
        </Row>
      </Rows>
    </>
  );
}
