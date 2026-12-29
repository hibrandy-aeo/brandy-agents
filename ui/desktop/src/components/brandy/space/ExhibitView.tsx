import type { ArtifactFile } from '../../../brandy/api';
import { cn } from '../../../utils';
import { FileView } from './FileView';
import { isPicture } from './Preview';
import type { Exhibit } from './stage';

/** A document often comes as PDF and Word. The PDF is the one that can be shown. */
const mainFile = (files: ArtifactFile[]) =>
  files.find(({ name }) => /\.pdf$/i.test(name)) ?? files[0];

/** Pictures that belong together stand below each other. Of anything else, the main file is shown. */
export function ExhibitView({ exhibit }: { exhibit: Exhibit }) {
  const pictures = exhibit.files.filter(({ name }) => isPicture(name));
  const together = pictures.length === exhibit.files.length;
  const shown = together ? pictures : [mainFile(exhibit.files)];
  return (
    <div className={cn('b-exhibit', together && 'b-pictures')}>
      {shown.map((file, index) => (
        <figure key={file.path}>
          <FileView file={file} />
          {shown.length > 1 && (
            <figcaption>
              {index + 1} of {shown.length}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  );
}
