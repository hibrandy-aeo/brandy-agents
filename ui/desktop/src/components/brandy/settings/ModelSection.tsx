import { useEffect, useState } from 'react';
import { acpReadThinkingEffort, acpSaveThinkingEffort } from '../../../acp/providers';
import { toastError, toastSuccess } from '../../../toasts';
import type { ProviderDetails, ThinkingEffort } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { MoreMenu } from '../menu';
import { LOCAL_PROVIDER } from '../modelNames';
import { CHATGPT, NOT_TOLD, useChatGpt } from '../models/chatgpt';
import { CLAUDE_CODE, useClaude } from '../models/claude';
import { PLAN_PROGRAMS } from '../models/plans';
import { CLOUD, CLOUD_IS_OPEN, CLOUD_NOT_TOLD, usedLine, useCloud } from '../models/cloud';
import { labelOf } from '../models/labels';
import { ModelSheet, type ModelStep } from '../models/ModelSheet';
import { disconnect, serviceAbout, serviceName, useServices } from '../models/services';
import { KEPT, levelName } from '../models/useThinkingLevel';
import { madeBy, modelLogo, ToolLogo } from '../ToolLogo';
import { Btn, Confirm, Problem } from '../ui';
import { Row, Rows } from './rows';
import { useKept } from '../kept';

function Thinking() {
  const [effort, setEffort] = useKept<ThinkingEffort | null>('thinking', null);
  useEffect(() => {
    acpReadThinkingEffort().then(
      (saved) => setEffort(saved ?? 'medium'),
      () => setEffort('medium')
    );
  }, [setEffort]);
  const save = (next: ThinkingEffort) => {
    setEffort(next);
    acpSaveThinkingEffort(next).catch((error) =>
      toastError({ title: 'That was not saved', msg: errorMessage(error) })
    );
  };
  return (
    <Rows>
      <Row
        title="Thinking"
        help="More thinking gives better answers to hard questions, but takes longer and uses more. Not every model can do it."
      >
        <select
          className="b-input b-short"
          aria-label="How long the model thinks before it answers"
          value={effort ?? 'medium'}
          disabled={!effort}
          onChange={(event) => save(event.target.value as ThinkingEffort)}
        >
          {KEPT.map((level) => (
            <option key={level} value={level}>
              {levelName({ levels: [], level })}
            </option>
          ))}
        </select>
      </Row>
    </Rows>
  );
}

const whatGoes = ({ name }: ProviderDetails) =>
  name === CHATGPT || name === CLOUD || PLAN_PROGRAMS[name]
    ? 'The sign-in is deleted from this computer.'
    : name === CLAUDE_CODE
      ? 'Claude Code itself stays signed in.'
      : 'The key is deleted from this computer.';

function afterLeaving(service: ProviderDetails, told: boolean): string {
  if (!told) return service.name === CLOUD ? CLOUD_NOT_TOLD : NOT_TOLD;
  return whatGoes(service).replace('is deleted', 'was deleted');
}

export function ModelSection() {
  const services = useServices();
  const { currentModel, currentProvider } = useModelAndProvider();
  const [sheet, setSheet] = useState<ModelStep | null>(null);
  const [leaving, setLeaving] = useState<ProviderDetails | null>(null);

  const local = currentProvider === LOCAL_PROVIDER;
  const label = currentProvider && currentModel ? labelOf(currentProvider, currentModel) : '';
  const connected = services?.filter((service) => service.is_configured) ?? [];
  const service = connected.find((one) => one.name === currentProvider);
  const chatgpt = useChatGpt();
  const claude = useClaude();
  const cloud = useCloud();
  const accountOf = ({ name }: ProviderDetails) => {
    if (name === CLOUD && cloud) {
      return `${cloud.email}, ${cloud.plan ? usedLine(cloud.plan) : 'no plan yet'}`;
    }
    const email = name === CHATGPT ? chatgpt?.email : name === CLAUDE_CODE ? claude?.email : '';
    return email ? `Signed in as ${email}` : null;
  };
  const away = services?.find((one) => one.name === currentProvider && !one.is_configured);
  const from = local
    ? 'Runs on this computer, free'
    : service
      ? `From ${serviceName(service)}`
      : away && `${serviceName(away)} is not connected. Connect it, or choose another model.`;

  const leave = async (one: ProviderDetails) => {
    setLeaving(null);
    try {
      const told = await disconnect(one);
      toastSuccess({ title: `${serviceName(one)} is disconnected`, msg: afterLeaving(one, told) });
    } catch (error) {
      toastError({
        title: `Could not disconnect ${serviceName(one)}`,
        msg: errorMessage(error),
      });
    }
  };

  return (
    <>
      <section className="b-nowmodel">
        {currentModel && (
          <ToolLogo name={label} picture={madeBy(currentModel, currentProvider ?? undefined)} />
        )}
        <div>
          <b className="b-break">{label || 'No model yet'}</b>
          <p className="b-dim">
            {currentModel ? from : 'Download a free one, or connect a plan or a key you have.'}
          </p>
        </div>
        <Btn look="primary" onClick={() => setSheet({ at: 'choose' })}>
          {currentModel ? 'Change model' : 'Choose a model'}
        </Btn>
      </section>
      <Thinking />
      <div className="b-head b-gap">
        <div>
          <h2 className="b-h2">Online services</h2>
          <p className="b-dim">
            Faster and stronger than a free model. Use a plan or key you have
            {CLOUD_IS_OPEN && ', or Brandy Cloud'}. The app itself stays free.
          </p>
        </div>
        <span className="b-grow" />
        <Btn icon="plus" onClick={() => setSheet({ at: 'services' })}>
          Connect a service
        </Btn>
      </div>
      {services && connected.length === 0 && (
        <p className="b-dim b-intro">
          Nothing connected yet. A{' '}
          {CLOUD_IS_OPEN ? 'ChatGPT, Claude or Brandy Cloud' : 'ChatGPT or Claude'} plan works here,
          and so does a key from OpenAI, Anthropic, Google and many others.
        </p>
      )}
      {connected.length > 0 && (
        <ul className="b-autolist">
          {connected.map((one) => (
            <li key={one.name}>
              <ToolLogo name={serviceName(one)} picture={modelLogo(one.name)} />
              <div>
                <b>{serviceName(one)}</b>
                <p className="b-dim">{accountOf(one) ?? serviceAbout(one)}</p>
              </div>
              {one.name === currentProvider && <span className="b-dim">In use for new chats</span>}
              <MoreMenu
                label={`More for ${serviceName(one)}`}
                items={[
                  {
                    icon: 'check',
                    label: 'Choose a model from it',
                    onSelect: () => setSheet({ at: 'choose', first: one.name }),
                  },
                  {
                    icon: 'key',
                    label: 'Change the connection',
                    onSelect: () =>
                      setSheet(
                        one.provider_type === 'Custom'
                          ? { at: 'own', id: one.name }
                          : { at: 'service', service: one }
                      ),
                  },
                  { icon: 'bin', label: 'Disconnect', onSelect: () => setLeaving(one) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {services?.length === 0 && <Problem>The list of services did not load.</Problem>}
      {sheet && (
        <ModelSheet
          start={sheet}
          current={
            currentModel && currentProvider
              ? { model: currentModel, provider: currentProvider }
              : null
          }
          onClose={() => setSheet(null)}
        />
      )}
      {leaving && (
        <Confirm
          title={`Disconnect ${serviceName(leaving)}?`}
          text={`${leaving.name === currentProvider ? 'New chats use it now, so choose another model after this.' : 'Chats that use its models stop working.'} ${whatGoes(leaving)}`}
          action="Disconnect"
          onConfirm={() => void leave(leaving)}
          onClose={() => setLeaving(null)}
        />
      )}
    </>
  );
}
