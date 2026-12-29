import { useCallback } from 'react';
import { acpSaveDefaults } from '../../../acp/providers';
import { useConfig } from '../../ConfigContext';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { LOCAL_PROVIDER } from '../modelNames';
import { fitTools } from './fitToComputer';

/** Makes a model on this computer the one that new jobs start with. */
export function usePutToWork() {
  const { refreshCurrentModelAndProvider } = useModelAndProvider();
  const { getExtensions } = useConfig();
  return useCallback(
    async (id: string) => {
      await fitTools(true);
      await getExtensions(true);
      await acpSaveDefaults(LOCAL_PROVIDER, id);
      await refreshCurrentModelAndProvider();
    },
    [getExtensions, refreshCurrentModelAndProvider]
  );
}
