import { useEffect, useRef } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { patchRun } from '../workflows/store';
import type { WorkflowRun } from '../workflows/types';
import { resultFolder, type JobDocument } from './documents';

const folderOf = ({ startedAt, name, values }: WorkflowRun) =>
  resultFolder(
    startedAt,
    name,
    Object.values(values ?? {}).find((value) => value.trim())
  );

/** A finished workflow leaves its results in the brand's folder, and later changes too. */
export function useSavedResults(
  run: WorkflowRun | undefined,
  documents: (JobDocument | undefined)[],
  busy: boolean
) {
  const saved = useRef<string | null>(null);

  useEffect(() => {
    if (!run || run.status !== 'done' || busy) return;
    const files = documents.flatMap((document, index) =>
      document ? [{ title: `${index + 1} ${document.title}`, text: document.text }] : []
    );
    if (!files.length) return;
    const content = JSON.stringify(files);
    if (saved.current === content) return;
    const seenBefore = saved.current === null && !!run.savedTo;
    saved.current = content;
    if (seenBefore) return;
    window.electron.brandy.files.saveResults(folderOf(run), files).then(
      (savedTo) => patchRun(run.sessionId, { savedTo }),
      (error) =>
        toastError({
          title: 'The results are not saved as files',
          msg: errorMessage(error, 'You can still read and save them here.'),
        })
    );
  }, [run, documents, busy]);
}
