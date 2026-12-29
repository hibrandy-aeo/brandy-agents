import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../utils/conversionUtils';
import { AGENTS_CHANGED, listAgents, type MarketingAgent } from './agents';
import { useKept } from './kept';

export function useAgents() {
  const [agents, setAgents] = useKept<MarketingAgent[]>('agents', []);
  const [loading, setLoading] = useKept('agents are loading', true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setAgents(await listAgents());
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Could not load the agents.'));
    } finally {
      setLoading(false);
    }
  }, [setAgents, setLoading]);

  useEffect(() => {
    void reload();
    const onChange = () => void reload();
    window.addEventListener(AGENTS_CHANGED, onChange);
    window.addEventListener('focus', onChange);
    return () => {
      window.removeEventListener(AGENTS_CHANGED, onChange);
      window.removeEventListener('focus', onChange);
    };
  }, [reload]);

  return { agents, loading, error, reload };
}
