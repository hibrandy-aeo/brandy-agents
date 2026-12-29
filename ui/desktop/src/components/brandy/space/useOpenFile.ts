import { useCallback } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useTalk } from '../job/talk';
import { canShow, linkedFile } from './fileLinks';
import { exhibitOfFile } from './stage';
import { useOpen } from './useOpen';

/** Shows a file that a chat is about beside it, or opens it in its own app. */
export function useOpenFile(): (path: string) => void {
  const open = useOpen();
  const { sessionId } = useTalk();

  return useCallback(
    (path) => {
      const show = async () => {
        const { files } = await window.electron.brandy.files.list();
        const file = linkedFile(path, files);
        if (!file) {
          toastError({
            title: 'That file is not in your folder',
            msg: 'Ask the agent where it saved it, or to make it again.',
          });
        } else if (canShow(file.name)) open([exhibitOfFile(file)], file.path, sessionId);
        else await window.electron.brandy.files.open(file.path);
      };
      void show().catch((e) =>
        toastError({ title: 'It did not open', msg: errorMessage(e, 'It may have been moved.') })
      );
    },
    [open, sessionId]
  );
}
