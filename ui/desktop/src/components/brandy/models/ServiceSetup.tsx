import { useCallback, useEffect, useRef, useState } from 'react';
import {
  acpAuthenticateProvider,
  acpDeleteProviderConfig,
  acpEnableProvider,
  acpReadProviderConfig,
  acpSaveProviderConfig,
} from '../../../acp/providers';
import { useProviderDeviceCode } from '../../../hooks/useProviderDeviceCode';
import type { ConfigKey, ProviderDetails } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Field, Problem, Toggle } from '../ui';
import { ToolLogo, modelLogo } from '../ToolLogo';
import { CHATGPT } from './chatgpt';
import { ChatGptSetup } from './ChatGptSetup';
import { CLAUDE_CODE } from './claude';
import { PLAN_PROGRAMS } from './plans';
import { PlanSetup } from './PlanSetup';
import { ClaudeSetup } from './ClaudeSetup';
import { CLOUD } from './cloud';
import { CloudSetup } from './CloudSetup';
import {
  billLine,
  keyLabel,
  keyPage,
  mainKeys,
  otherKeys,
  refreshServices,
  serviceAbout,
  serviceName,
  tryService,
  wayOf,
  whyRefused,
} from './services';

type State = { step: 'form' } | { step: 'busy' } | { step: 'failed'; error: string };

const isSwitch = (key: ConfigKey) => key.default === 'true' || key.default === 'false';

/** Text with its web addresses as links and its commands as code. */
function Step({ text }: { text: string }) {
  return text.split(/(`[^`]+`|https:\/\/[^\s`')]+)/).map((part, index) => {
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (!part.startsWith('https://')) return part;
    return (
      <button
        key={index}
        type="button"
        className="b-link"
        onClick={() => void window.electron.openExternal(part)}
      >
        {part.replace('https://', '')}
      </button>
    );
  });
}

function KeyField({
  service,
  field,
  value,
  saved,
  first,
  onChange,
}: {
  service: ProviderDetails;
  field: ConfigKey;
  value: string;
  saved: boolean;
  first: boolean;
  onChange: (value: string) => void;
}) {
  const label = keyLabel(field, service);
  const page = field.secret && first ? keyPage(service) : null;
  if (isSwitch(field)) {
    return (
      <div className="b-setline">
        <span>{label}</span>
        <Toggle
          label={label}
          on={(value || field.default) === 'true'}
          onChange={(on) => onChange(String(on))}
        />
      </div>
    );
  }
  return (
    <Field
      label={label}
      help={
        page && (
          <>
            No key yet? Make one at <Step text={page} />
          </>
        )
      }
    >
      <input
        className="b-input"
        type={field.secret ? 'password' : 'text'}
        autoComplete="off"
        spellCheck={false}
        data-first={first || undefined}
        value={value}
        placeholder={field.secret && saved ? 'Saved. Paste a new one to replace it.' : ''}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

interface Props {
  service: ProviderDetails;
  action?: string;
  heading?: boolean;
  onDone: (service: ProviderDetails) => void;
  onBack?: () => void;
  backLabel?: string;
}

export function ServiceSetup(props: Props) {
  if (props.service.name === CHATGPT) return <ChatGptSetup {...props} />;
  if (props.service.name === CLAUDE_CODE) return <ClaudeSetup {...props} />;
  if (PLAN_PROGRAMS[props.service.name]) return <PlanSetup {...props} />;
  if (props.service.name === CLOUD) return <CloudSetup {...props} />;
  return <UsualSetup {...props} />;
}

/** Connects one service and only calls it connected after it answered. */
function UsualSetup({
  service,
  action = 'Connect',
  heading = true,
  onDone,
  onBack,
  backLabel = 'Back',
}: Props) {
  const name = serviceName(service);
  const way = wayOf(service);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string[]>([]);
  const [state, setState] = useState<State>({ step: 'form' });
  const { deviceCode, clearDeviceCode } = useProviderDeviceCode(service.name);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  useEffect(() => {
    let stale = false;
    setState({ step: 'form' });
    // The engine only knows the way through this app, so the real address comes from the app.
    Promise.all([acpReadProviderConfig(service.name), window.electron.brandy.serviceFacts()]).then(
      ([saved, facts]) => {
        if (stale) return;
        const fact = facts[service.name];
        const fields = saved.map((field) =>
          field.key === fact?.setting ? { ...field, value: fact.address } : field
        );
        const texts = fields.filter((field) => !field.isSecret && field.value);
        const defaults = service.metadata.config_keys.filter((key) => !key.secret && key.default);
        setSaved(fields.filter((field) => field.isSecret && field.isSet).map((field) => field.key));
        setValues({
          ...Object.fromEntries(defaults.map((key) => [key.name, key.default!])),
          ...Object.fromEntries(texts.map((field) => [field.key, field.value!])),
        });
      },
      () => {}
    );
    return () => {
      stale = true;
    };
  }, [service]);

  const save = useCallback(async () => {
    const fields = Object.entries(values)
      .map(([key, value]) => ({ key, value: value.trim() }))
      .filter((field) => field.value);
    if (way === 'app') await acpEnableProvider(service.name);
    else if (way === 'key' || fields.length > 0) await acpSaveProviderConfig(service.name, fields);
    if (way === 'account') await acpAuthenticateProvider(service.name);
  }, [service.name, values, way]);

  const connect = async () => {
    setState({ step: 'busy' });
    clearDeviceCode();
    try {
      await save();
      const newKey = values[service.metadata.config_keys.find((key) => key.secret)?.name ?? ''];
      const ready = await tryService(service, newKey);
      await refreshServices();
      if (!gone.current) onDone(ready);
    } catch (e) {
      if (way === 'key' && !service.is_configured) {
        await acpDeleteProviderConfig(service.name).catch(() => {});
      }
      if (!gone.current) setState({ step: 'failed', error: errorMessage(e, 'No answer.') });
    }
  };

  const main = mainKeys(service);
  const more = otherKeys(service);
  const steps = service.metadata.setup_steps ?? [];
  const complete = main.every(
    (key) => !key.required || values[key.name]?.trim() || saved.includes(key.name)
  );
  const busy = state.step === 'busy';
  const field = (key: ConfigKey) => (
    <KeyField
      key={key.name}
      service={service}
      field={key}
      first={key === main[0]}
      value={values[key.name] ?? ''}
      saved={saved.includes(key.name)}
      onChange={(value) => setValues({ ...values, [key.name]: value })}
    />
  );

  return (
    <form
      className="b-form"
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      {heading && (
        <div className="b-connect-h b-flush">
          <ToolLogo name={name} picture={modelLogo(service.name)} />
          <div>
            <h2 className="b-h2">{name}</h2>
            <p className="b-dim">{serviceAbout(service)}</p>
          </div>
        </div>
      )}
      {way === 'key' && main.map(field)}
      {way === 'account' && !busy && (
        <p>Your browser opens so you can sign in. Come back here when it says you are done.</p>
      )}
      {way === 'account' && busy && !deviceCode && (
        <p role="status">Finish the sign-in in your browser.</p>
      )}
      {way === 'account' && busy && deviceCode && (
        <div className="b-code-box" role="status">
          <p>
            Open <Step text={deviceCode.verificationUri} /> and type this code:
          </p>
          <strong>{deviceCode.userCode}</strong>
          <Btn icon="copy" onClick={() => void navigator.clipboard.writeText(deviceCode.userCode)}>
            Copy the code
          </Btn>
        </div>
      )}
      {way === 'app' && steps.length > 0 && (
        <div>
          <p>Brandy Agents talks to the app on this computer. If it isn’t there yet:</p>
          <ol className="b-howto">
            {steps.map((step) => (
              <li key={step}>
                <Step text={step} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {more.length > 0 && (
        <details className="b-fold">
          <summary>More settings</summary>
          <div className="b-form">{more.map(field)}</div>
        </details>
      )}
      {state.step === 'failed' && (
        <div role="alert">
          <Problem>
            {way === 'app'
              ? `${name} isn’t ready on this computer.`
              : whyRefused(service, state.error)}
          </Problem>
          <details className="b-fold">
            <summary>What {name} said</summary>
            <p className="b-path">{state.error}</p>
          </details>
        </div>
      )}
      <p className="b-note">
        {main.some((key) => key.secret) && 'The key stays on this computer. '}
        {way === 'app' ? 'Uses the limits of the plan you have there.' : billLine(service)}
      </p>
      <div className="b-act">
        {onBack && <Btn onClick={onBack}>{backLabel}</Btn>}
        <span className="b-grow" />
        <Btn type="submit" look="primary" disabled={busy || (way === 'key' && !complete)}>
          {busy
            ? way === 'account'
              ? 'Waiting for you to sign in…'
              : 'Checking…'
            : way === 'account'
              ? 'Sign in'
              : action}
        </Btn>
      </div>
    </form>
  );
}
