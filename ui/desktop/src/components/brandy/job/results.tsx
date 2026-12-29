import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { isLong, type JobDocument } from './documents';

interface Results {
  /** Answers of this job that are read on the page beside the conversation. */
  byMessage: Map<string, JobDocument>;
  open: (messageId: string) => void;
}

const Context = createContext<Results | null>(null);

export function ResultsProvider({
  documents,
  open,
  children,
}: {
  documents: (JobDocument | undefined)[];
  open: (messageId: string) => void;
  children: ReactNode;
}) {
  const shown = documents.filter(
    (item): item is JobDocument & { messageId: string } => !!item?.messageId && isLong(item.text)
  );
  // The text of a document grows many times a second while it is written. What the
  // conversation shows of it does not, so only that may wake up every message.
  const key = JSON.stringify(shown.map(({ messageId, title, say }) => [messageId, title, say]));
  const value = useMemo(
    () => ({ byMessage: new Map(shown.map((item) => [item.messageId, item])), open }),
    [key, open] // eslint-disable-line react-hooks/exhaustive-deps
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The document this answer became, if it is shown beside the conversation. */
export function useResult(messageId: string | null | undefined) {
  const results = useContext(Context);
  const document = messageId ? results?.byMessage.get(messageId) : undefined;
  return document && { document, open: () => results!.open(messageId!) };
}

/** Opens any long answer beside the conversation. Missing where there is no room for a page. */
export function useOpenBeside(): ((messageId: string) => void) | undefined {
  return useContext(Context)?.open;
}
