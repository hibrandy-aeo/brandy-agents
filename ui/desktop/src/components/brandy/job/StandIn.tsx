import { useEffect } from 'react';
import type { CloudStandIn } from '../../../brandy/api';
import { live } from '../live';

type BySession = Record<string, CloudStandIn | undefined>;

const standIns = live<BySession>({}, (set) =>
  window.electron.brandy.cloud.onStandIn((standIn) =>
    set({ ...standIns.get(), [standIn.session]: standIn })
  )
);

/** Says that Brandy Cloud used its other model for this answer, so nobody wonders about it. */
export function StandIn({ sessionId, busy }: { sessionId: string; busy: boolean }) {
  const standIn = standIns.useValue()[sessionId];
  useEffect(() => {
    if (busy) standIns.set({ ...standIns.get(), [sessionId]: undefined });
  }, [busy, sessionId]);
  if (!standIn) return null;
  const { asked, answered, why } = standIn;
  return (
    <p className="b-row b-note" role="status">
      {answered} answered because {asked} {why === 'busy' ? 'was busy' : 'can’t look at pictures'}.
    </p>
  );
}
