import { languageOfFile } from '../../../utils/codeFiles';
import { useOpenFile } from '../space/useOpenFile';
import { IconBtn } from '../ui';
import { CodeView } from './CodeView';
import type { Work } from './work';

function OpenFile({ path }: { path: string }) {
  const open = useOpenFile();
  return <IconBtn icon="expand" label="Open it beside the chat" onClick={() => open(path)} />;
}

/** A command, a new file or a change in one, the way people who code read it. */
export function WorkView({ work, done }: { work: Work; done: boolean }) {
  if (work.kind === 'command') {
    return (
      <>
        <CodeView code={work.command} language="bash" title="Command" />
        {work.folder && <p className="b-dim">In {work.folder}</p>}
      </>
    );
  }
  const name = work.path.split(/[\\/]/).pop()!;
  return (
    <CodeView
      code={work.kind === 'written' ? work.code : work.diff}
      language={work.kind === 'written' ? (languageOfFile(name) ?? 'text') : 'diff'}
      title={name}
      actions={done && <OpenFile path={work.path} />}
    />
  );
}
