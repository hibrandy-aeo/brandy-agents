import { useNavigate } from 'react-router';
import { labelOf } from '../models/labels';
import { Btn, Face } from '../ui';
import { useAssistant } from '../workflows/store';
import { useBuddyChoice } from './BuddyModel';
import { BUDDY_PATH, staysHere } from './buddy';
import { useAssistantBadge } from './checkIns';
import { BUDDY } from './role';

/** Buddy in the list of apps and extensions. */
export function AssistantCard({ onOpen }: { onOpen?: () => void }) {
  const navigate = useNavigate();
  const { on } = useAssistant();
  const need = useAssistantBadge();
  const choice = useBuddyChoice();
  const where =
    choice && staysHere(choice.provider)
      ? 'on this computer'
      : choice && `with ${labelOf(choice.provider, choice.model)}`;
  const state =
    need > 0 ? `${need} ${need === 1 ? 'thing needs' : 'things need'} you` : `On, ${where}`;
  return (
    <section className="b-buddy-card">
      <div>
        <h3>
          {on ? BUDDY : `Meet ${BUDDY}`}
          {on && <small className={need > 0 ? 'b-needs' : undefined}>{state}</small>}
        </h3>
        <p>
          A helping hand beside your main chat. {BUDDY} plans with you, helps you decide, learns how
          you like to work and tells you when something needs your OK. It passes jobs and files on
          to Brandy. Run it on this computer and what you write stays here.
        </p>
        <Btn
          look="ink"
          onClick={() => {
            onOpen?.();
            navigate(BUDDY_PATH);
          }}
        >
          {on ? `Open ${BUDDY}` : `Meet ${BUDDY}`}
        </Btn>
      </div>
      <div className="b-buddy-pic" aria-hidden="true">
        <svg viewBox="0 0 420 260" fill="none">
          <path
            d="M-10 214C70 250 96 128 170 150s-8 112 74 78 26-150 116-142 60 44 92 20"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
        <p className="b-said">What needs me today?</p>
        <p>
          <Face agent={BUDDY} />
          <span>
            Two things. The launch posts wait for your OK, and the spring plan is ready to read.
          </span>
        </p>
        <p className="b-said">Send the plan to Brandy for the ads</p>
      </div>
    </section>
  );
}
