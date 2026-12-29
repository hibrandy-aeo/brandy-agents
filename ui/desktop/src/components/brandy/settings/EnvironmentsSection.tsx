import { useNavigate } from 'react-router';
import type { Brand, Project } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Choice, Icon, IconBtn } from '../ui';
import {
  saveGuardrails,
  savePlace,
  useBrands,
  useGuardrails,
  useProjects,
} from '../workflows/store';
import { Soon } from './CloudSection';
import { Row, Rows } from './rows';

const OUTSIDE = [
  { value: 'allow', label: 'Let them' },
  { value: 'ask', label: 'Ask me' },
  { value: 'never', label: 'Never' },
] as const;

const openFolder = (dir: string) => void window.electron.brandy.files.reveal(dir);

function Folders({ place }: { place: Brand | Project }) {
  const linked = place.folders ?? [];
  const save = (folders: string[]) =>
    void savePlace({ ...place, folders }).catch((e) =>
      toastError({ title: 'The folders were not saved', msg: errorMessage(e, 'Try again.') })
    );
  const add = async () => {
    const dir = await window.electron.brandy.chooseFolder('Folder that agents may use');
    if (dir && dir !== place.dir && !linked.includes(dir)) save([...linked, dir]);
  };

  return (
    <section className="b-setgroup b-envfolders">
      <div className="b-head">
        <h2 className="b-h2">{place.name}</h2>
        <span className="b-grow" />
        <Btn icon="plus" onClick={() => void add()}>
          Add a folder
        </Btn>
      </div>
      <ul className="b-setrows">
        {[place.dir, ...linked].map((dir, index) => (
          <li key={dir}>
            <Icon name="folder" />
            <div>
              <b className="b-break">{dir}</b>
              <p>{index === 0 ? 'Its own folder. New files land here.' : 'Added by you'}</p>
            </div>
            <Btn onClick={() => openFolder(dir)}>Open</Btn>
            {index > 0 && (
              <IconBtn
                icon="x"
                label={`Take ${dir} off the list`}
                onClick={() => save(linked.filter((other) => other !== dir))}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where agents work, and which folders are theirs to use there. */
export function EnvironmentsSection() {
  const navigate = useNavigate();
  const { brands } = useBrands();
  const { projects } = useProjects();
  const rules = useGuardrails();

  return (
    <>
      <Rows>
        <Row
          title="This computer"
          help="Agents, chats, files and commands. Only the words for an online model go out."
        >
          <span className="b-dim">In use</span>
        </Row>
        <Row
          title="Brandy Cloud"
          help="Larger models on servers, for work this PC is too small for."
        >
          <Soon />
        </Row>
      </Rows>
      <Rows title="Folders on this computer">
        <Row
          title="Files anywhere else"
          help="What happens when an agent wants to open, save or find something outside its folders."
        >
          <Choice
            label="Files anywhere else"
            value={rules.actions.outside}
            options={[...OUTSIDE]}
            disabled={!rules.on}
            onChange={(outside) =>
              void saveGuardrails({ ...rules, actions: { ...rules.actions, outside } }).catch((e) =>
                toastError({
                  title: 'Could not save this rule',
                  msg: errorMessage(e, 'Try again.'),
                })
              )
            }
          />
        </Row>
      </Rows>
      {[...brands, ...projects].map((place) => (
        <Folders key={place.id} place={place} />
      ))}
      {brands.length === 0 && (
        <p className="b-note">
          Folders belong to a brand. <Btn onClick={() => navigate('/brand')}>Add your brand</Btn>
        </p>
      )}
    </>
  );
}
