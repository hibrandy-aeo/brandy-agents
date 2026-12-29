import { useCallback, useEffect, useState } from 'react';
import {
  acpClearDefaults,
  acpDeleteProviderSecret,
  acpListProviderSecrets,
  type ProviderSecretDto,
} from '../../../acp/providers';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { refreshServices } from '../models/services';
import { Btn, Confirm, IconBtn, Toggle } from '../ui';
import { Row, Rows } from './rows';
import { useEngineSetting } from './useSetting';

function NumberBox({
  label,
  value,
  min,
  max,
  unit,
  onSave,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onSave: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const save = () => {
    const number = Math.round(Number(text));
    const next = Number.isFinite(number) && text ? Math.min(max, Math.max(min, number)) : value;
    setText(String(next));
    if (next !== value) onSave(next);
  };
  return (
    <span className="b-join">
      <input
        className="b-input b-num"
        type="number"
        aria-label={label}
        min={min}
        max={max}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === 'Enter' && save()}
      />
      <span className="b-dim">{unit}</span>
    </span>
  );
}

function SavedKeys() {
  const [secrets, setSecrets] = useState<ProviderSecretDto[]>([]);
  const [deleting, setDeleting] = useState<ProviderSecretDto | null>(null);
  const load = useCallback(() => {
    acpListProviderSecrets().then(
      (list) => setSecrets(list.filter((secret) => secret.canDelete)),
      () => setSecrets([])
    );
  }, []);
  useEffect(load, [load]);

  const remove = async (secret: ProviderSecretDto) => {
    setDeleting(null);
    try {
      await acpDeleteProviderSecret(secret.id);
      await refreshServices();
    } catch (error) {
      toastError({ title: 'The key was not deleted', msg: errorMessage(error) });
    }
    load();
  };

  if (secrets.length === 0) return null;
  return (
    <Rows title="Keys and sign-ins on this computer">
      {secrets.map((secret) => (
        <Row key={secret.id} title={secret.providerDisplayName} help={secret.name}>
          <IconBtn
            icon="bin"
            label={`Delete the key of ${secret.providerDisplayName}`}
            onClick={() => setDeleting(secret)}
          />
        </Row>
      ))}
      {deleting && (
        <Confirm
          title={`Delete the key of ${deleting.providerDisplayName}?`}
          text="Chats that use it stop working until you connect it again."
          action="Delete the key"
          onConfirm={() => void remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </Rows>
  );
}

export function AdvancedSection() {
  const turns = useEngineSetting<number>('GOOSE_MAX_TURNS');
  const threshold = useEngineSetting<number>('GOOSE_AUTO_COMPACT_THRESHOLD');
  const injection = useEngineSetting<boolean>('SECURITY_PROMPT_ENABLED');
  const [starting, setStarting] = useState(false);
  const { openOwnFolder } = window.electron.brandy;

  return (
    <>
      <Rows title="How agents work">
        <Row
          title="Stop and check with me after"
          help="So a job that runs in circles does not go on forever."
        >
          <NumberBox
            label="Steps before a job stops"
            value={turns.value ?? 1000}
            min={5}
            max={10000}
            unit="steps"
            onSave={(value) => void turns.save(value)}
          />
        </Row>
        <Row
          title="Shorten a long chat when its memory is"
          help="Older parts are summed up, so the model can go on. Lower is cheaper, higher remembers more."
        >
          <NumberBox
            label="How full the memory gets before older parts are summed up"
            value={Math.round((threshold.value ?? 0.8) * 100)}
            min={20}
            max={95}
            unit="% full"
            onSave={(value) => void threshold.save(value / 100)}
          />
        </Row>
        <Row
          title="Watch for hidden instructions"
          help="Websites and files can hold text that tries to steer an agent. This stops a command that looks like that and asks you."
        >
          <Toggle
            label="Watch for hidden instructions"
            on={injection.value ?? false}
            disabled={!injection.ready}
            onChange={(on) => void injection.save(on)}
          />
        </Row>
      </Rows>
      <SavedKeys />
      <Rows title="Under the hood">
        <Row title="Settings folder" help="Agents, skills and workflows are plain files in here.">
          <Btn onClick={() => void openOwnFolder('settings')}>Open the folder</Btn>
        </Row>
        <Row title="Logs" help="Send these along when you report a problem.">
          <Btn onClick={() => void openOwnFolder('logs')}>Open the logs</Btn>
        </Row>
        <Row
          title="Start over"
          help="Choose the AI model again as on the first day. Your work stays."
        >
          <Btn onClick={() => setStarting(true)}>Start over</Btn>
        </Row>
      </Rows>
      {starting && (
        <Confirm
          title="Go back to the first start?"
          text="You choose the AI model again. Brands, workflows, chats, keys and downloaded models stay."
          action="Start over"
          dismiss="Cancel"
          onConfirm={() => void acpClearDefaults().then(() => window.location.reload())}
          onClose={() => setStarting(false)}
        />
      )}
    </>
  );
}
