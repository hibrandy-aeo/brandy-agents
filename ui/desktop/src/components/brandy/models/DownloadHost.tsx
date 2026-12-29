import { useEffect } from 'react';
import { acpReadDefaults } from '../../../acp/providers';
import { toastError, toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { LOCAL_PROVIDER } from '../modelNames';
import { onModelReady, resumeDownloads } from './downloads';
import { fitTools } from './fitToComputer';
import { usePutToWork } from './usePutToWork';

/** Goes on with downloads after a restart, puts a finished model to work and fits it to the computer. */
export function DownloadHost() {
  const putToWork = usePutToWork();
  const { getExtensions } = useConfig();
  const { currentProvider } = useModelAndProvider();

  useEffect(() => {
    if (!currentProvider) return;
    void fitTools(currentProvider === LOCAL_PROVIDER).then((changed) => {
      if (changed) void getExtensions(true);
    });
  }, [currentProvider, getExtensions]);

  useEffect(() => {
    resumeDownloads().catch((error) =>
      toastError({ title: 'The download did not go on', msg: errorMessage(error) })
    );
  }, []);

  useEffect(
    () =>
      onModelReady(async (download) => {
        const { modelId } = await acpReadDefaults();
        const use = download.useWhenDone || !modelId;
        if (use) await putToWork(download.id);
        const title = `${download.name} is ready`;
        const body = use ? 'New chats use it from now on.' : 'You can choose it in every chat.';
        toastSuccess({ title, msg: body });
        void window.electron.brandy.notify({ kind: 'downloads', title, body, route: '/' });
      }),
    [putToWork]
  );

  return null;
}
