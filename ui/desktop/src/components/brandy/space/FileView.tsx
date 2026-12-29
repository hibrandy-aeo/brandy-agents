import { useEffect, useState } from 'react';
import type { ArtifactFile, FileContent } from '../../../brandy/api';
import { fileAddress, pageAddress } from '../../../brandy/fileAddress';
import { languageOfFile } from '../../../utils/codeFiles';
import MarkdownContent from '../../MarkdownContent';
import { CodeView } from '../code/CodeView';
import { Btn, Choice } from '../ui';
import { csvRows } from './csv';
import { MOST_ROWS, Sheets, Table } from './office/Sheets';
import { WordPages } from './office/WordPages';
import { useLibrary } from './library';
import { PdfPages } from './PdfPages';
import { isPicture } from './Preview';

const PAGES = { pdf: PdfPages, sheets: Sheets, word: WordPages };
const VIDEOS = /\.(mp4|webm|mov)$/i;

const openOutside = (path: string) => void window.electron.brandy.files.open(path);

function Outside({ file, why }: { file: ArtifactFile; why: string }) {
  return (
    <div className="b-outside">
      <p>{why}</p>
      <Btn look="primary" onClick={() => openOutside(file.path)}>
        Open {file.name}
      </Btn>
    </div>
  );
}

const PREVIEWS = {
  page: /\.(html?|svg)$/i,
  words: /\.(md|markdown)$/i,
};

/** Code, and what it looks like for a file that is meant to be looked at. */
function CodeFile({
  file,
  code,
  language,
  version,
}: {
  file: ArtifactFile;
  code: string;
  language: string;
  version: number;
}) {
  const page = PREVIEWS.page.test(file.name);
  const words = PREVIEWS.words.test(file.name);
  const [at, setAt] = useState<'preview' | 'code'>(page || words ? 'preview' : 'code');
  return (
    <>
      {(page || words) && (
        <div className="b-look-at">
          <Choice
            label="How to show it"
            value={at}
            options={[
              { value: 'preview', label: 'Preview', icon: 'eye' },
              { value: 'code', label: 'Code', icon: 'code' },
            ]}
            onChange={setAt}
          />
        </div>
      )}
      {at === 'code' ? (
        <CodeView code={code} language={language} whole />
      ) : page ? (
        <iframe
          className="b-webpage"
          title={file.name}
          sandbox="allow-scripts"
          src={pageAddress(file.path, version)}
        />
      ) : (
        <div className="b-doc">
          <MarkdownContent content={code} />
        </div>
      )}
    </>
  );
}

function Read({ file, version }: { file: ArtifactFile; version: number }) {
  const [content, setContent] = useState<FileContent | 'gone' | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    let current = true;
    setBroken(false);
    window.electron.brandy.files
      .read(file.path)
      .then((next) => current && setContent(next))
      .catch(() => current && setContent('gone'));
    return () => {
      current = false;
    };
  }, [file.path, version]);

  if (!content) return <p className="b-none b-late">Opening {file.name}</p>;
  if (content === 'gone') {
    return <p className="b-none">{file.name} is no longer in its folder.</p>;
  }
  if (broken || content.kind === 'other') {
    return <Outside file={file} why="This file opens in its own app." />;
  }
  if ('bytes' in content) {
    const Pages = PAGES[content.kind];
    return <Pages bytes={content.bytes} onFail={() => setBroken(true)} />;
  }
  if (content.kind === 'image') return <img src={content.url} alt={file.name} />;
  if (/\.csv$/i.test(file.name)) {
    const rows = csvRows(content.text, MOST_ROWS + 1);
    return <Table rows={rows.slice(0, MOST_ROWS)} more={rows.length > MOST_ROWS} />;
  }
  const language = languageOfFile(file.name);
  if (language)
    return <CodeFile file={file} code={content.text} language={language} version={version} />;
  return <pre className="b-plain">{content.text}</pre>;
}

/** Shows a file inside the app, and shows it again when an agent changes it. */
export function FileView({ file }: { file: ArtifactFile }) {
  const { library } = useLibrary();
  const version = library?.files.find(({ path }) => path === file.path)?.changedAt ?? 0;
  if (isPicture(file.name)) {
    return (
      <img
        src={fileAddress(file.path, version)}
        alt={file.name}
        width={file.width}
        height={file.height}
      />
    );
  }
  if (VIDEOS.test(file.name)) {
    return <video src={fileAddress(file.path, version)} controls playsInline preload="metadata" />;
  }
  return <Read key={file.path} file={file} version={version} />;
}
