import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { cancelAcpElicitationRequestsForSession } from '../../acp/elicitationRequests';
import { cancelAcpPermissionRequestsForSession } from '../../acp/permissionRequests';
import { acpChatSessionActions } from '../../acp/chatSessionStore';
import {
  acpDeleteSession,
  acpExportSession,
  acpForkSession,
  acpRenameSession,
  type SessionListItem,
} from '../../acp/sessions';
import { AppEvents } from '../../constants/events';
import { toastError, toastSuccess } from '../../toasts';
import type { Session } from '../../types/session';
import { errorMessage } from '../../utils/conversionUtils';
import { conversationText } from './job/documents';
import { Btn, Confirm, Field, Sheet } from './ui';

const announce = (event: string, detail?: object) =>
  window.dispatchEvent(new CustomEvent(event, { detail }));

const failed = (title: string, hint: string) => (error: unknown) => {
  toastError({ title, msg: errorMessage(error, hint) });
  return null;
};

const samePlace = (dir: string) =>
  dir
    .replace(/[\\/]+/g, '/')
    .replace(/\/$/, '')
    .toLowerCase();

interface Place {
  id: string;
  dir: string;
}

/** The brand or project whose folder a job works in. Undefined for one that started elsewhere. */
export const placeOfJob = (
  { workingDir = '' }: Pick<SessionListItem, 'workingDir'>,
  places: Place[]
): string | undefined => places.find(({ dir }) => samePlace(dir) === samePlace(workingDir))?.id;

export async function renameJob(id: string, name: string): Promise<boolean> {
  try {
    await acpRenameSession(id, name);
    announce(AppEvents.SESSION_RENAMED, { sessionId: id, newName: name, userInitiated: true });
    return true;
  } catch (error) {
    failed('The name did not change', 'Try again.')(error);
    return false;
  }
}

/** Gives the id of the copy, or null when it did not work. */
export async function copyJob(id: string): Promise<string | null> {
  try {
    const copy = await acpForkSession(id);
    announce(AppEvents.SESSION_CREATED);
    return copy;
  } catch (error) {
    return failed('Could not copy the thread', 'Try again.')(error);
  }
}

export async function deleteJob(id: string): Promise<boolean> {
  try {
    await acpDeleteSession(id);
    cancelAcpPermissionRequestsForSession(id);
    cancelAcpElicitationRequestsForSession(id);
    acpChatSessionActions.deleteSnapshot(id);
    announce(AppEvents.SESSION_DELETED, { sessionId: id });
    return true;
  } catch (error) {
    failed('The thread was not deleted', 'Try again.')(error);
    return false;
  }
}

async function htmlOf(markdown: string): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server');
  return renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>{markdown}</ReactMarkdown>
  );
}

export async function saveConversation(title: string, text: string): Promise<void> {
  try {
    const path = await window.electron.brandy.files.save({
      title,
      text,
      html: await htmlOf(text),
    });
    if (path) toastSuccess({ title: 'Saved', msg: path });
  } catch (error) {
    failed('Could not save it', 'Try another folder.')(error);
  }
}

export async function saveJob(job: Pick<SessionListItem, 'id' | 'name'>): Promise<void> {
  try {
    const { conversation } = JSON.parse(await acpExportSession(job.id)) as Pick<
      Session,
      'conversation'
    >;
    await saveConversation(job.name, conversationText(job.name, conversation ?? []));
  } catch (error) {
    failed('Could not save it', 'Try again.')(error);
  }
}

export function RenameJob({
  id,
  name,
  onRenamed,
  onClose,
}: {
  id: string;
  name: string;
  onRenamed?: (name: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(name);

  const rename = async () => {
    const next = draft.trim();
    onClose();
    if (!next || next === name) return;
    if (await renameJob(id, next)) onRenamed?.(next);
  };

  return (
    <Sheet label="Rename this thread" onClose={onClose}>
      <form
        className="b-form"
        onSubmit={(event) => {
          event.preventDefault();
          void rename();
        }}
      >
        <h2 className="b-h2">Rename this thread</h2>
        <Field label="Name">
          <input
            className="b-input"
            data-first
            value={draft}
            maxLength={200}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setDraft(event.target.value)}
          />
        </Field>
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" look="primary" disabled={!draft.trim()}>
            Rename
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}

export function DeleteJob({
  name,
  onConfirm,
  onClose,
}: {
  name: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Confirm
      title={`Delete “${name || 'Untitled thread'}”?`}
      text="The conversation goes away for good. Files the agents saved stay in your folder."
      action="Delete the thread"
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
