import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { MarketingAgent } from './agents';
import { Face, Icon, Sheet } from './ui';

/** Who gets the job. Nobody picked means Brandy hands it to the right agent. */
export function AgentChip({
  agents,
  selected,
  onSelect,
}: {
  agents: MarketingAgent[];
  selected: MarketingAgent | null;
  onSelect: (agent: MarketingAgent | null) => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const pick = (agent: MarketingAgent | null) => {
    onSelect(agent);
    setOpen(false);
  };

  return (
    <>
      <button type="button" className="b-chip" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Face agent={selected?.name ?? ''} className="b-xs" />
        <span>{selected?.name ?? 'Brandy picks the agent'}</span>
        <Icon name="down" className="b-s" />
      </button>
      {open && (
        <Sheet label="Who should do it?" onClose={() => setOpen(false)}>
          <h2 className="b-h2">Who should do it?</h2>
          <ul className="b-hits b-tall">
            {[null, ...agents].map((agent) => (
              <li key={agent?.path ?? ''}>
                <button
                  type="button"
                  data-first={agent?.path === selected?.path || undefined}
                  aria-current={agent?.path === selected?.path || undefined}
                  onClick={() => pick(agent)}
                >
                  <Face agent={agent?.name ?? ''} className="b-sm" />
                  <span>
                    <b>{agent?.name ?? 'Brandy picks the agent'}</b>
                    <small>
                      {agent?.description ??
                        'Does the job alone or splits it between the right agents.'}
                    </small>
                  </span>
                  {agent?.path === selected?.path && <Icon name="check" className="b-s" />}
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => navigate('/agents', { state: { create: true } })}
              >
                <Icon name="plus" />
                <span>
                  <b>Make a new agent</b>
                </span>
              </button>
            </li>
          </ul>
        </Sheet>
      )}
    </>
  );
}
