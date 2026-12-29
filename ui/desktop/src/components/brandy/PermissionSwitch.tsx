import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toastError } from '../../toasts';
import { errorMessage } from '../../utils/conversionUtils';
import { useConfig } from '../ConfigContext';
import {
  ACCESS_LEVELS,
  isAccessLevel,
  setSessionAccess,
  useSessionAccess,
  type AccessLevel,
} from './permissions';
import { Icon, Sheet } from './ui';

/** On the home screen this sets the level for new jobs. Inside a job it changes that job. */
export function PermissionSwitch({ sessionId }: { sessionId: string | null }) {
  const navigate = useNavigate();
  const { config, upsert } = useConfig();
  const sessionLevel = useSessionAccess(sessionId);
  const [open, setOpen] = useState(false);

  const saved = config.GOOSE_MODE;
  const level: AccessLevel = sessionLevel ?? (isAccessLevel(saved) ? saved : 'auto');
  const current = ACCESS_LEVELS.find((item) => item.id === level)!;

  const choose = async (next: AccessLevel) => {
    setOpen(false);
    try {
      if (sessionId) await setSessionAccess(sessionId, next);
      else await upsert('GOOSE_MODE', next, false);
    } catch (e) {
      toastError({ title: 'Could not change this', msg: errorMessage(e, 'Try again.') });
    }
  };

  return (
    <>
      <button
        type="button"
        className="b-chip"
        aria-haspopup="dialog"
        aria-label={`Access: ${current.label}`}
        onClick={() => setOpen(true)}
      >
        <Icon name="shield" className="b-s" />
        <span>{current.label}</span>
      </button>
      {open && (
        <Sheet label="What may agents do?" onClose={() => setOpen(false)}>
          <h2 className="b-h2">
            {sessionId ? 'What may agents do in this chat?' : 'What may agents do in new chats?'}
          </h2>
          <ul className="b-hits b-tall">
            {ACCESS_LEVELS.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-first={item.id === level || undefined}
                  aria-current={item.id === level || undefined}
                  onClick={() => void choose(item.id)}
                >
                  <span>
                    <b>{item.label}</b>
                    <small>{item.description}</small>
                  </span>
                  {item.id === level && <Icon name="check" className="b-s" />}
                </button>
              </li>
            ))}
          </ul>
          <p className="b-sheet-p b-foot">
            Sending, publishing, spending and deleting follow your{' '}
            <button
              type="button"
              className="b-link"
              onClick={() => {
                setOpen(false);
                navigate('/settings?section=guardrails');
              }}
            >
              guardrails
            </button>{' '}
            at every level.
          </p>
        </Sheet>
      )}
    </>
  );
}
