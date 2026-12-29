import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { FoundSkill } from '../../../brandy/api';
import { toastSuccess } from '../../../toasts';
import { cn } from '../../../utils';
import { errorMessage } from '../../../utils/conversionUtils';
import { UploadSkill } from '../skills/UploadSkill';
import { ConnectSheet } from '../tools/ConnectSheet';
import type { Connectable } from '../tools/connect';
import { PluginSheet } from '../tools/PluginSheet';
import { Btn, Icon, IconBtn, Page, Problem } from '../ui';
import { BackLink } from './BackLink';

const nameOf = (path: string) => path.split(/[\\/]/).at(-1) ?? path;

export function UploadPage() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [plugins, setPlugins] = useState<string[]>([]);
  const [skills, setSkills] = useState<FoundSkill[] | null>(null);
  const [picked, setPicked] = useState<Connectable | null>(null);

  const add = (more: string[]) => {
    setProblem('');
    setFiles((now) => [...new Set([...now, ...more.filter(Boolean)])]);
  };

  const look = async () => {
    setBusy(true);
    setProblem('');
    try {
      const sorted = await window.electron.brandy.plugins.sort(files);
      if (sorted.skills.length > 0) {
        setSkills(await window.electron.brandy.skills.inspect(sorted.skills));
      }
      setPlugins(sorted.plugins);
    } catch (e) {
      setProblem(errorMessage(e, 'This file could not be read. Choose another one.'));
    }
    setBusy(false);
  };

  /** Files are looked at one after the other, the skills last. */
  const next = () => {
    const left = plugins.slice(1);
    setPlugins(left);
    if (left.length === 0 && !skills) navigate('/plugins');
  };

  return (
    <Page
      title="Upload a plugin"
      className="b-shelves b-upload"
      before={<BackLink label="Plugins" onClick={() => navigate('/plugins')} />}
    >
      <p className="b-dim">
        A plugin as a .zip or .plugin file, or a skill as a .skill, .zip or .md file. Plugins made
        for Claude, Codex and Goose work here.
      </p>
      <p className="b-inform">
        <Icon name="info" />
        Only upload plugins you trust. Agents follow what is written in them.
      </p>
      <div
        className={cn('b-drop', over && 'b-over-it')}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          add([...event.dataTransfer.files].map((file) => window.electron.getPathForFile(file)));
        }}
      >
        <Icon name="up" />
        <b>Drop files or a folder here</b>
        <span className="b-act">
          <Btn onClick={() => void window.electron.brandy.plugins.choose().then(add)}>
            Choose files
          </Btn>
          <Btn
            onClick={() =>
              void window.electron.brandy
                .chooseFolder('Choose the plugin folder')
                .then((folder) => folder && add([folder]))
            }
          >
            Choose a folder
          </Btn>
        </span>
      </div>
      {files.length > 0 && (
        <ul className="b-plugrows b-boxed">
          {files.map((file) => (
            <li key={file}>
              <span className="b-row-main">
                <Icon name="file" />
                <span title={file}>{nameOf(file)}</span>
              </span>
              <IconBtn
                icon="x"
                label={`Take out ${nameOf(file)}`}
                onClick={() => setFiles(files.filter((other) => other !== file))}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="b-note">
        A plugin can hold skills, agents, commands and connectors. You see what is inside before
        anything is added. Its connectors stay off until you connect them, and scripts that run by
        themselves are left out.
      </p>
      {problem && <Problem>{problem}</Problem>}
      <div className="b-act">
        <Btn look="primary" disabled={files.length === 0 || busy} onClick={() => void look()}>
          {busy ? 'Looking inside…' : 'Look inside'}
        </Btn>
        <Btn onClick={() => navigate('/plugins')}>Cancel</Btn>
        {files.length === 0 && <span className="b-dim">Choose a file to continue.</span>}
      </div>

      {plugins.length > 0 && !picked && (
        <PluginSheet
          key={plugins[0]}
          start={{ source: plugins[0] }}
          onConnect={setPicked}
          onAdded={() => setFiles((now) => now.filter((file) => file !== plugins[0]))}
          onClose={next}
        />
      )}
      {picked && (
        <ConnectSheet
          item={picked}
          onClose={() => {
            setPicked(null);
            next();
          }}
        />
      )}
      {plugins.length === 0 && skills && (
        <UploadSkill
          found={skills}
          onClose={() => setSkills(null)}
          onAdded={(added) => {
            toastSuccess({
              title: added.length === 1 ? 'Skill added' : `${added.length} skills added`,
              msg: 'Agents know it from the next message on.',
            });
            navigate('/plugins?show=skills', {
              state: added.length === 1 ? { open: added[0] } : null,
            });
          }}
        />
      )}
    </Page>
  );
}
