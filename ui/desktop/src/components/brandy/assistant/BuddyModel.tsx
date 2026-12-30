import { useState } from 'react';
import { acpReadDefaults } from '../../../acp/providers';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { setAgentModel } from '../models/agentModels';
import { labelOf } from '../models/labels';
import type { Pick } from '../models/modelList';
import { ModelSheet } from '../models/ModelSheet';
import { useChangeModel, type Chosen } from '../models/useChangeModel';
import { madeBy, ToolLogo } from '../ToolLogo';
import { Confirm, Icon } from '../ui';
import { useAgentModels } from '../workflows/store';
import { staysHere } from './buddy';
import { BUDDY } from './role';

/** What Buddy starts with: its own model, or the one that Brandy has. */
export function useBuddyChoice(): Chosen | null {
  const own = useAgentModels()[BUDDY];
  const { currentModel, currentProvider } = useModelAndProvider();
  if (own) return own;
  return currentModel && currentProvider
    ? { model: currentModel, provider: currentProvider }
    : null;
}

/** The model that answers, and a click to change it, for this conversation and the next ones. */
export function BuddyModel({
  sessionId,
  current,
  busy,
}: {
  sessionId: string | null;
  current: Chosen | null;
  busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState<{ choice: Pick | null; to: Chosen } | null>(null);
  const change = useChangeModel(sessionId);
  const label = current ? labelOf(current.provider, current.model) : 'Choose a model';

  const apply = async (choice: Pick | null, to: Chosen) => {
    setOnline(null);
    try {
      const moved = { ...to, label: labelOf(to.provider, to.model), recommended: false };
      const pick = choice ?? { ...moved, reasoning: false };
      if (sessionId && !(await change(pick, '', current))) return;
      await setAgentModel(BUDDY, choice);
    } catch (error) {
      toastError({ title: 'Could not change the model', msg: errorMessage(error, 'Try again.') });
    }
  };

  const pick = async (choice: Pick | null) => {
    const { providerId, modelId } = await acpReadDefaults();
    const to = choice ?? (providerId && modelId ? { provider: providerId, model: modelId } : null);
    if (!to) return;
    // What was said on this computer goes along with the next message, so the user decides that.
    if (current && staysHere(current.provider) && !staysHere(to.provider)) {
      setOnline({ choice, to });
    } else await apply(choice, to);
  };

  return (
    <>
      <button
        type="button"
        className="b-chip b-model"
        title="Choose the model for Buddy"
        aria-label={`Model of Buddy: ${label}`}
        disabled={busy}
        onClick={() => setOpen(true)}
      >
        {current && <ToolLogo name={label} picture={madeBy(current.model, current.provider)} />}
        <span>{label}</span>
        <Icon name="down" className="b-s" />
      </button>
      {open && (
        <ModelSheet
          agent={BUDDY}
          about="Only Buddy changes. A model on this computer keeps everything here and costs nothing."
          current={current}
          onAgentPick={pick}
          onClose={() => setOpen(false)}
        />
      )}
      {online && (
        <Confirm
          title="Move Buddy online?"
          text={`This conversation, Buddy’s notes and what you write from now on go to ${labelOf(online.to.provider, online.to.model)} to get an answer.`}
          action="Move online"
          dismiss="Stay here"
          onConfirm={() => void apply(online.choice, online.to)}
          onClose={() => setOnline(null)}
        />
      )}
    </>
  );
}
