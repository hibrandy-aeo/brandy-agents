import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { cn } from '../../../utils';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { LOCAL_PROVIDER, modelName } from '../modelNames';
import { setAgentModel } from '../models/agentModels';
import { useComputer } from '../models/computer';
import { useLocalModels } from '../models/downloads';
import { labelOf } from '../models/labels';
import { onThisComputer, type Pick } from '../models/modelList';
import { ModelSheet } from '../models/ModelSheet';
import { bestFor, isLight } from '../models/suggested';
import type { Chosen } from '../models/useChangeModel';
import type { IconName } from '../marks';
import { Btn, Face, Icon } from '../ui';
import { useAgentModels } from '../workflows/store';
import { staysHere, turnOn } from './buddy';
import { BUDDY } from './role';

const DOES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'chat',
    title: 'Thinks along',
    text: 'Plans, quick help and decisions, in a chat of its own.',
  },
  {
    icon: 'bell',
    title: 'Checks in',
    text: 'Tells you when your agents need an OK or have something ready.',
  },
  {
    icon: 'memory',
    title: 'Learns',
    text: 'Keeps short notes on what you like. You can read and delete them.',
  },
  {
    icon: 'agents',
    title: 'Passes things on',
    text: 'Gives jobs, messages and files to Brandy for you.',
  },
];

/** While Buddy is off: what it does, and where it should run. */
export function Meet() {
  const navigate = useNavigate();
  const { currentModel, currentProvider } = useModelAndProvider();
  const computer = useComputer();
  const locals = useLocalModels();
  const own = useAgentModels()[BUDDY];
  const [picked, setPicked] = useState<'here' | 'online' | null>(null);
  const [other, setOther] = useState<Pick | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);

  const brandys: Chosen | null =
    currentModel && currentProvider ? { model: currentModel, provider: currentProvider } : null;
  const known = own ?? brandys;
  const light = locals
    ?.filter(({ size }) => !computer || isLight(size, computer))
    .sort((a, b) => b.size - a.size)[0];
  const here =
    known?.provider === LOCAL_PROVIDER
      ? known.model
      : (locals?.find(({ awake }) => awake) ?? light ?? locals?.[0])?.id;
  const size = locals?.find(({ id }) => id === here)?.size ?? 0;
  const heavy = !!computer && !isLight(size, computer);
  const online = other ?? [own, brandys].find((one) => !!one && !staysHere(one.provider)) ?? null;
  const fits = !computer || !!bestFor(computer);
  // What was chosen before wins. A light model that is already here comes next, because it is private and free.
  const atHome = fits && ((!!here && !heavy) || !brandys);
  const first = own ? (staysHere(own.provider) ? 'here' : 'online') : atHome ? 'here' : 'online';
  const way = picked ?? first;
  const ready = way === 'here' ? !!here : !!online;

  const start = async () => {
    setBusy(true);
    try {
      const chosen = way === 'here' ? onThisComputer(here!) : online!;
      const same = brandys?.provider === chosen.provider && brandys.model === chosen.model;
      // Another program on this computer, such as Ollama, is not one of our own local models.
      await setAgentModel(
        BUDDY,
        same && way === 'online'
          ? null
          : {
              label: labelOf(chosen.provider, chosen.model),
              reasoning: false,
              recommended: false,
              ...chosen,
            }
      );
      await turnOn(chosen);
    } catch (error) {
      toastError({ title: 'Buddy did not start', msg: errorMessage(error, 'Try again.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="b-page b-meet">
      <div className="b-meet-in">
        <Face agent={BUDDY} className="b-lg" />
        <h1 className="b-h1">Meet Buddy</h1>
        <p className="b-dim">
          A helping hand beside your main chat. It is off until you turn it on.
        </p>
        <ul className="b-meet-does">
          {DOES.map(({ icon, title, text }) => (
            <li key={title}>
              <Icon name={icon} />
              <div>
                <b>{title}</b>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>

        <h2 className="b-h2" id="buddy-where">
          Where should it run?
        </h2>
        <div className="b-meet-ways" role="radiogroup" aria-labelledby="buddy-where">
          <button
            type="button"
            role="radio"
            aria-checked={way === 'here'}
            className={cn(way === 'here' && 'b-on')}
            onClick={() => setPicked('here')}
          >
            <Icon name="lock" />
            <b>This computer</b>
            <span>{here ? modelName(here) : fits ? 'No model yet' : 'Slow on this computer'}</span>
            <p>
              Private and free. Nothing you write to Buddy leaves this computer.
              {heavy && ' This model takes a lot of its memory.'}
            </p>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={way === 'online'}
            className={cn(way === 'online' && 'b-on')}
            onClick={() => setPicked('online')}
          >
            <Icon name="globe" />
            <b>Online</b>
            <span>{online ? labelOf(online.provider, online.model) : 'Nothing chosen yet'}</span>
            <p>Stronger. What you write goes to that service, and uses your plan there.</p>
          </button>
        </div>

        <div className="b-act">
          {ready ? (
            <Btn look="ink" disabled={busy} onClick={() => void start()}>
              Turn on Buddy
            </Btn>
          ) : (
            <Btn
              look="ink"
              onClick={() =>
                way === 'here' ? navigate('/settings?section=local') : setChoosing(true)
              }
            >
              {way === 'here' ? 'Get a model for this computer' : 'Choose a model'}
            </Btn>
          )}
          {way === 'online' && ready && (
            <Btn onClick={() => setChoosing(true)}>Choose another model</Btn>
          )}
        </div>
        <p className="b-note">You can change this at any time. Checking in uses no AI at all.</p>
      </div>
      {choosing && (
        <ModelSheet
          agent={BUDDY}
          about="This model answers you in the chat with Buddy."
          current={online}
          onAgentPick={async (choice) => {
            if (choice && staysHere(choice.provider)) {
              await setAgentModel(BUDDY, choice);
              setPicked('here');
            } else setOther(choice);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}
