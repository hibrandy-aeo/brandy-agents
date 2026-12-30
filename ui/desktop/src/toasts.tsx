import { useState } from 'react';
import { toast, type ToastOptions } from 'react-toastify';
import { MissingTools } from './components/MissingTools';
import type { ExtensionLoadResult } from './types/extensions';

const OPTIONS: ToastOptions = {
  position: 'top-right',
  closeButton: true,
  hideProgressBar: true,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: true,
};

export function toastSuccess({ title, msg }: { title: string; msg?: string }) {
  return toast.success(
    <div>
      <b>{title}</b>
      {msg && <p>{msg}</p>}
    </div>,
    { ...OPTIONS, autoClose: 3000, pauseOnFocusLoss: false }
  );
}

/** For something done to many things at once, which the user can take back. */
export function toastUndo({ title, undo }: { title: string; undo: () => void | Promise<void> }) {
  return toast(
    ({ closeToast }) => (
      <div className="b-undo">
        <b>{title}</b>
        <button
          type="button"
          onClick={() => {
            void undo();
            closeToast();
          }}
        >
          Undo
        </button>
      </div>
    ),
    { ...OPTIONS, autoClose: 7000, closeOnClick: false }
  );
}

interface ToastErrorProps {
  title: string;
  msg: string;
  /** What support needs to know. It goes to the clipboard and is never shown. */
  traceback?: string;
}

function ToastErrorContent({ title, msg, traceback }: ToastErrorProps) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <b>{title}</b>
      <p>{msg}</p>
      {traceback && (
        <div className="b-links">
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard.writeText(traceback).then(() => setCopied(true))
            }
          >
            {copied ? 'Copied' : 'Copy error details'}
          </button>
        </div>
      )}
    </div>
  );
}

export function toastError(props: ToastErrorProps) {
  return toast.error(<ToastErrorContent {...props} />, {
    ...OPTIONS,
    autoClose: props.traceback ? 12000 : 5000,
    closeOnClick: !props.traceback,
  });
}

const MISSING_TOOLS = 'missing-tools';

/** One message for all tools that did not start with a job, updated when the job tries again. */
export function toastMissingTools(results: ExtensionLoadResult[] | null | undefined) {
  const missing = (results ?? []).filter(({ success }) => !success);
  if (missing.length === 0) return toast.dismiss(MISSING_TOOLS);
  const content = <MissingTools missing={missing} />;
  const options = { ...OPTIONS, autoClose: 12000, closeOnClick: false } as const;
  if (toast.isActive(MISSING_TOOLS)) toast.update(MISSING_TOOLS, { render: content, ...options });
  else toast(content, { ...options, toastId: MISSING_TOOLS });
}
