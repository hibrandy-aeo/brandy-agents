import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { LOCAL_PROVIDER } from '../modelNames';
import { CHATGPT, useChatGptUse } from '../models/chatgpt';
import { useClaudeGauge } from '../models/claude';
import { planOf } from '../models/services';
import { useAppSetting } from '../settings/useSetting';
import { usePlanUse } from '../usage/limits';
import { NEARLY_USED_UP, UsageCard } from '../usage/UsageCard';
import { costText, share } from './text';

const AROUND = 2 * Math.PI * 7;
const NEARLY_FULL = 0.8;

/** How full the model's memory of this chat is, at a glance. A click tells more, and of the plan. */
export function RoomRing({
  sessionId,
  main,
  provider,
  model,
  used,
  limit,
  cost,
  busy,
  onSumUp,
}: {
  sessionId: string;
  /** The chat that leads the work of a brand, in place of a thread. */
  main: boolean;
  provider: string | null;
  model: string | null;
  used: number;
  limit: number;
  cost?: number | null;
  busy: boolean;
  onSumUp: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pricing] = useAppSetting('showPricing');
  const now = `${busy} ${open}`;
  const gauge = useClaudeGauge(sessionId, provider, now);
  const use = useChatGptUse(sessionId, provider === CHATGPT, now);
  const plan = usePlanUse(provider, model, gauge, use);
  const nearly = plan?.limits.find(({ used }) => used >= NEARLY_USED_UP);
  const room = gauge ? gauge.room : { used, size: limit };
  const full = room ? Math.min(1, room.used / room.size) : 0;
  const label = room ? `Usage. ${share(room.used, room.size)} of the room in this chat` : 'Usage';

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {nearly && (
        <button
          type="button"
          className="b-chip b-nearly"
          aria-label={`${share(nearly.used, 100)} of ${nearly.name}`}
          title={`${share(nearly.used, 100)} of ${nearly.name}`}
          onClick={() => setOpen(true)}
        >
          {share(nearly.used, 100)}
          <span> of {nearly.name}</span>
        </button>
      )}
      <Popover.Trigger asChild>
        <button type="button" className="b-ibtn b-ring" aria-label={label} title={label}>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="7" />
            <circle
              cx="9"
              cy="9"
              r="7"
              className={full > NEARLY_FULL ? 'b-ring-on b-ring-full' : 'b-ring-on'}
              strokeDasharray={`${full * AROUND} ${AROUND}`}
            />
          </svg>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="b-pop b-usage-card"
          aria-label="Usage"
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={12}
        >
          <UsageCard
            sessionId={sessionId}
            main={main}
            plan={plan}
            gauge={gauge}
            room={room}
            busy={busy}
            cost={
              pricing && !planOf(provider) && provider !== LOCAL_PROVIDER
                ? costText(cost)
                : undefined
            }
            onSumUp={() => {
              setOpen(false);
              onSumUp();
            }}
            onClose={() => setOpen(false)}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
