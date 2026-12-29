import { useState } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { madeBy, ToolLogo } from '../ToolLogo';
import { Icon } from '../ui';
import { useAgentModels } from '../workflows/store';
import { setAgentModel } from './agentModels';
import { labelOf } from './labels';
import type { Pick } from './modelList';
import { ModelSheet } from './ModelSheet';

/** The model an agent starts with, and a click to give it another one. */
export function AgentModel({ agent }: { agent: string }) {
  const [open, setOpen] = useState(false);
  const own = useAgentModels()[agent];
  const label = own ? labelOf(own.provider, own.model) : 'Same as Brandy';

  const pick = async (choice: Pick | null) => {
    try {
      await setAgentModel(agent, choice);
    } catch (error) {
      toastError({ title: 'Could not change the model', msg: errorMessage(error, 'Try again.') });
    }
  };

  return (
    <>
      <button
        type="button"
        className="b-chip b-model b-agentmodel"
        title={`Choose the model for ${agent}`}
        aria-label={`Model of ${agent}: ${label}`}
        onClick={() => setOpen(true)}
      >
        {own && <ToolLogo name={label} picture={madeBy(own.model, own.provider)} />}
        <span>{label}</span>
        <Icon name="down" className="b-s" />
      </button>
      {open && (
        <ModelSheet
          agent={agent}
          current={own ?? null}
          onAgentPick={pick}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
