import { useNavigate } from 'react-router';
import { useHere } from '../space/here';
import { Icon } from '../ui';
import { typeCommand } from './terminals';

const SHELLS = new Set([
  'bash',
  'sh',
  'shell',
  'zsh',
  'console',
  'powershell',
  'ps1',
  'pwsh',
  'cmd',
  'bat',
]);

/**
 * The command that can be typed for the user, who then presses Enter. Null for a script of several
 * lines, because a shell would run all but the last one at once.
 */
export function oneCommand(code: string, language: string): string | null {
  const command = code.trim().replace(/^(\$|>|PS>) /, '');
  // eslint-disable-next-line no-control-regex
  return SHELLS.has(language) && command && !/[\u0000-\u001f\u007f-\u009f]/.test(command)
    ? command
    : null;
}

export function RunInTerminal({ command }: { command: string }) {
  const navigate = useNavigate();
  const { placeId } = useHere();
  return (
    <button
      type="button"
      className="b-code-copy"
      title="It waits in the terminal until you press Enter"
      onClick={() => {
        navigate('/');
        void typeCommand(placeId, command);
      }}
    >
      <Icon name="terminal" className="b-s" />
      To the terminal
    </button>
  );
}
