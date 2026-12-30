import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { ProviderDetails } from '../../../types/providers';
import { Btn, Sheet } from '../ui';
import { ChooseModel } from './ChooseModel';
import type { Pick } from './modelList';
import { OwnService } from './OwnService';
import { CLOUD_IS_OPEN } from './cloud';
import { ServiceList } from './ServiceList';
import { ServiceSetup } from './ServiceSetup';
import { useChangeModel, type Chosen } from './useChangeModel';

export type ModelStep =
  | { at: 'choose'; first?: string }
  | { at: 'services' }
  | { at: 'service'; service: ProviderDetails }
  | { at: 'own'; id?: string };

const LABELS: Record<ModelStep['at'], string> = {
  choose: 'Choose a model',
  services: 'Connect a service',
  service: 'Connect a service',
  own: 'Your own server',
};

/** Pick a model, and connect the service it comes from without leaving the page. */
export function ModelSheet({
  sessionId = null,
  alsoNew = false,
  agent,
  about,
  current,
  start = { at: 'choose' },
  onChanged,
  onAgentPick,
  onClose,
}: {
  sessionId?: string | null;
  /** The main chat also sets what new threads start with. */
  alsoNew?: boolean;
  /** The agent it is for. Then no chat changes, only what its next threads start with. */
  agent?: string;
  /** What the choice changes, in place of the usual line. */
  about?: string;
  current: Chosen | null;
  start?: ModelStep;
  onChanged?: (chosen: Chosen) => void;
  onAgentPick?: (pick: Pick | null) => Promise<void>;
  onClose: () => void;
}) {
  const [step, setStep] = useState(start);
  const navigate = useNavigate();
  const change = useChangeModel(sessionId, alsoNew);

  const pickForAgent = async (choice: Pick | null) => {
    await onAgentPick!(choice);
    onClose();
  };
  const pick = async (choice: Pick, service: string) => {
    if (agent) return pickForAgent(choice);
    if (await change(choice, service, current)) {
      onChanged?.({ model: choice.model, provider: choice.provider });
      onClose();
    }
  };
  const connected = (service: ProviderDetails) => setStep({ at: 'choose', first: service.name });
  const back = () => (start.at === step.at ? onClose() : setStep({ at: 'services' }));

  return (
    <Sheet label={LABELS[step.at]} className="b-modelsheet" onClose={onClose}>
      {step.at === 'choose' && (
        <ChooseModel
          key={step.first}
          first={step.first}
          current={current}
          about={
            about ??
            (agent
              ? `New threads and scheduled tasks of ${agent} start with this model.`
              : sessionId && !alsoNew
                ? 'Only this thread changes. The main chat sets the model for new threads.'
                : 'New threads start with this model. An agent can have its own, see Agents.')
          }
          onSameAsBrandy={agent ? () => void pickForAgent(null) : undefined}
          onPick={(choice, service) => void pick(choice, service)}
          onAddService={() => setStep({ at: 'services' })}
          onDownload={() => {
            onClose();
            navigate('/settings?section=local');
          }}
        />
      )}
      {step.at === 'services' && (
        <>
          <h2 className="b-h2">Connect a service</h2>
          <p className="b-sheet-p">
            Use a plan you have
            {CLOUD_IS_OPEN
              ? ', a key you make on their site, or Brandy Cloud'
              : ' or a key you make on their site'}
            . The app itself stays free.
          </p>
          <ServiceList
            onPick={(service) =>
              setStep(
                service.provider_type === 'Custom'
                  ? { at: 'own', id: service.name }
                  : { at: 'service', service }
              )
            }
            onOwn={() => setStep({ at: 'own' })}
          />
          <div className="b-act">
            <Btn onClick={() => (start.at === 'choose' ? setStep({ at: 'choose' }) : onClose())}>
              {start.at === 'choose' ? 'Back' : 'Close'}
            </Btn>
          </div>
        </>
      )}
      {step.at === 'service' && (
        <ServiceSetup
          service={step.service}
          backLabel={start.at === 'service' ? 'Close' : 'Back'}
          onBack={back}
          onDone={connected}
        />
      )}
      {step.at === 'own' && <OwnService id={step.id} onBack={back} onDone={connected} />}
    </Sheet>
  );
}
