import { useEffect, useState } from 'react';
import { useBusyChats } from './threads/status';
import { Btn, Sheet } from './ui';

const { background } = window.electron.brandy;

/** Asks what closing the window means: go on in the background, or quit. */
export function ClosingHost() {
  const [open, setOpen] = useState(false);
  const [remember, setRemember] = useState(false);
  const busy = useBusyChats();

  useEffect(() => {
    const off = background.onClosing(() => setOpen(true));
    void background.listen();
    return off;
  }, []);

  if (!open) return null;
  const answer = async (choice: 'keep' | 'quit') => {
    setOpen(false);
    await background.close(choice, remember);
  };

  return (
    <Sheet label="Keep Brandy Agents running?" onClose={() => setOpen(false)}>
      <h2 className="b-h2">Keep Brandy Agents running?</h2>
      <p className="b-sheet-p">
        {busy > 0 &&
          (busy === 1 ? 'One chat is still at work. ' : `${busy} chats are still at work. `)}
        In the background, jobs and schedules go on. Click the icon next to the clock to open the
        window again.
      </p>
      <label className="b-check">
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
        />
        <span>
          Remember my choice
          <small>You can change it in Settings, under Desktop app.</small>
        </span>
      </label>
      <div className="b-act b-end">
        <Btn onClick={() => void answer('quit')}>Quit</Btn>
        <Btn look="ink" data-first onClick={() => void answer('keep')}>
          Run in the background
        </Btn>
      </div>
    </Sheet>
  );
}
