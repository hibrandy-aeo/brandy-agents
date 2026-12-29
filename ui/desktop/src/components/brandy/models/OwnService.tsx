import { useEffect, useState } from 'react';
import {
  acpCreateCustomProviderFromRequest,
  acpGetCustomProvider,
  acpGetProviderDetails,
  acpUpdateCustomProviderFromRequest,
} from '../../../acp/providers';
import type { ProviderDetails, UpdateCustomProviderRequest } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Choice, Field, Problem, Toggle } from '../ui';
import { refreshServices } from './services';

type Engine = 'openai_compatible' | 'anthropic_compatible' | 'ollama_compatible';

interface Draft {
  engine: Engine;
  name: string;
  address: string;
  key: string;
  models: string;
  headers: string;
  streaming: boolean;
  toolshim: boolean;
}

const EMPTY: Draft = {
  engine: 'openai_compatible',
  name: '',
  address: '',
  key: '',
  models: '',
  headers: '',
  streaming: true,
  toolshim: false,
};

const engineOf = (name: string): Engine =>
  /anthropic/i.test(name)
    ? 'anthropic_compatible'
    : /ollama/i.test(name)
      ? 'ollama_compatible'
      : 'openai_compatible';

const isAddress = (text: string) => /^https?:\/\/[^\s/]+/i.test(text.trim());

/** A server that speaks the language of one of the large services, such as one of your own. */
export function OwnService({
  id,
  onDone,
  onBack,
}: {
  id?: string;
  onDone: (service: ProviderDetails) => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState(EMPTY);
  const [before, setBefore] = useState<UpdateCustomProviderRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));

  useEffect(() => {
    if (!id) return;
    acpGetCustomProvider(id).then(
      ({ provider }) => {
        setBefore({
          engine: provider.engine,
          display_name: provider.displayName,
          api_url: provider.apiUrl,
          api_key: '',
          models: provider.models ?? [],
          requires_auth: provider.requiresAuth,
          base_path: provider.basePath,
          catalog_provider_id: provider.catalogProviderId,
          preserves_thinking: provider.preservesThinking,
          toolshim: provider.toolshim,
        });
        setDraft({
          engine: engineOf(provider.engine),
          name: provider.displayName,
          address: provider.apiUrl,
          key: '',
          models: (provider.models ?? []).join(', '),
          headers: Object.entries(provider.headers ?? {})
            .map(([name, value]) => `${name}: ${value}`)
            .join('\n'),
          streaming: provider.supportsStreaming ?? true,
          toolshim: provider.toolshim,
        });
      },
      (e) => setError(errorMessage(e))
    );
  }, [id]);

  const models = draft.models
    .split(/[,\n]/)
    .map((model) => model.trim())
    .filter(Boolean);
  const complete = draft.name.trim() && isAddress(draft.address) && models.length > 0;

  const save = async () => {
    setBusy(true);
    setError('');
    const headers = Object.fromEntries(
      draft.headers
        .split('\n')
        .map((line) => line.split(/:(.*)/s).map((part) => part.trim()))
        .filter(([name, value]) => name && value)
    );
    const request: UpdateCustomProviderRequest = {
      ...before,
      engine: draft.engine,
      display_name: draft.name.trim(),
      api_url: draft.address.trim(),
      api_key: draft.key.trim(),
      models,
      headers,
      supports_streaming: draft.streaming,
      toolshim: draft.toolshim,
      requires_auth: !!draft.key.trim() || !!before?.requires_auth,
    };
    try {
      let name = id;
      if (name) await acpUpdateCustomProviderFromRequest(name, request);
      else name = (await acpCreateCustomProviderFromRequest(request)).provider_name;
      await refreshServices();
      onDone(await acpGetProviderDetails(name));
    } catch (e) {
      setError(errorMessage(e, 'It could not be saved.'));
      setBusy(false);
    }
  };

  return (
    <form
      className="b-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div>
        <h2 className="b-h2">{id ? draft.name || 'Your server' : 'Add your own server'}</h2>
        <p className="b-sheet-p">Any server that answers like one of these services works.</p>
      </div>
      <Choice<Engine>
        label="It answers like"
        value={draft.engine}
        onChange={(engine) => set({ engine })}
        options={[
          { value: 'openai_compatible', label: 'OpenAI' },
          { value: 'anthropic_compatible', label: 'Anthropic' },
          { value: 'ollama_compatible', label: 'Ollama' },
        ]}
      />
      <Field label="Name">
        <input
          data-first
          className="b-input"
          value={draft.name}
          placeholder="Office server"
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>
      <Field label="Address">
        <input
          className="b-input"
          value={draft.address}
          spellCheck={false}
          placeholder="https://ai.example.com/v1"
          onChange={(event) => set({ address: event.target.value })}
        />
      </Field>
      <Field label="Models" help="The exact names, with a comma between them.">
        <input
          className="b-input"
          value={draft.models}
          spellCheck={false}
          placeholder="llama-4-70b, qwen-3.5"
          onChange={(event) => set({ models: event.target.value })}
        />
      </Field>
      <Field label="Key" help="Leave it empty if the server needs none.">
        <input
          className="b-input"
          type="password"
          autoComplete="off"
          value={draft.key}
          placeholder={before?.requires_auth ? 'Saved. Paste a new one to replace it.' : ''}
          onChange={(event) => set({ key: event.target.value })}
        />
      </Field>
      <details className="b-fold">
        <summary>More settings</summary>
        <div className="b-form">
          <Field label="Extra headers" help="One per line, such as X-Team: marketing">
            <textarea
              className="b-input b-area b-code"
              rows={3}
              spellCheck={false}
              value={draft.headers}
              onChange={(event) => set({ headers: event.target.value })}
            />
          </Field>
          <div className="b-setline">
            <span>Show answers while they are written</span>
            <Toggle
              label="Show answers while they are written"
              on={draft.streaming}
              onChange={(streaming) => set({ streaming })}
            />
          </div>
          <div className="b-setline">
            <span>Help a model that can’t call tools by itself</span>
            <Toggle
              label="Help a model that can’t call tools by itself"
              on={draft.toolshim}
              onChange={(toolshim) => set({ toolshim })}
            />
          </div>
        </div>
      </details>
      {error && <Problem>{error}</Problem>}
      <div className="b-act">
        <Btn onClick={onBack}>Back</Btn>
        <span className="b-grow" />
        <Btn type="submit" look="primary" disabled={!complete || busy}>
          {busy ? 'Saving…' : 'Save'}
        </Btn>
      </div>
    </form>
  );
}
