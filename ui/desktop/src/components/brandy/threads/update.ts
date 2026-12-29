const THREAD_UPDATE = '<thread-update>';

/** What one thread did since the main chat last heard from it. */
export interface ThreadNews {
  id: string;
  title: string;
  agent: string;
  /** The ids of what it made. */
  files: string[];
}

const attribute = (value: string) => value.replace(/["<>]/g, "'");

/** Tells the main chat what came out. The app shows it as one line, the agent reads all of it. */
export function updateNote(
  news: (ThreadNews & { outcome: string })[],
  /** The titles of what still works, so that the main chat does not call the whole job done. */
  open: string[] = []
): string {
  const parts = news.map(
    ({ id, title, agent, files, outcome }) =>
      `<thread title="${attribute(title)}" id="${id}" agent="${attribute(agent || 'Brandy')}" files="${files.join(' ')}">\n${outcome}\n</thread>`
  );
  const working = open.length
    ? ` Still at work, so the job as a whole is not done yet: ${open.map((title) => `"${attribute(title)}"`).join(', ')}.`
    : '';
  return `${THREAD_UPDATE}\nThe app sends you this, not the user. The user has not read it and sees only your answer, with a card for each file under it.${working}\n\n${parts.join('\n\n')}\n</thread-update>`;
}

export function parseUpdate(text: string): ThreadNews[] | null {
  if (!text.startsWith(THREAD_UPDATE)) return null;
  return [
    ...text.matchAll(
      /^<thread title="([^"]*)" id="([^"]*)" agent="([^"]*)"(?: files="([^"]*)")?>$/gm
    ),
  ].map(([, title, id, agent, files = '']) => ({
    id,
    title,
    agent: agent === 'Brandy' ? '' : agent,
    files: files.split(' ').filter(Boolean),
  }));
}
