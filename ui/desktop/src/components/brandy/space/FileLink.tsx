import type { ReactNode } from 'react';
import { useOpenFile } from './useOpenFile';

/** A link in an answer that stands for a file in the folder. It opens the file, not the browser. */
export function FileLink({ path, children }: { path: string; children: ReactNode }) {
  const open = useOpenFile();
  return (
    <button type="button" className="b-filelink" onClick={() => open(path)}>
      {children}
    </button>
  );
}
