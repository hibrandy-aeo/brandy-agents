/**
 * Chats reach our own tools at one address, where one program answers for all of them
 * (`brandy/sharedTools.ts`). Everywhere else in the app they stay the program they are in the
 * settings, so that nothing else has to know.
 */
import type { GooseExtension } from '@aaif/goose-acp-client';
import { getAcpClient } from './acpConnection';

const PROGRAM = 'brandy-tools';
const JOBS = new Set(['marketing', 'lead', 'search', 'memory', 'threads', 'buddy', 'chrome']);
/** The engine fills these in each time it opens a chat, because they change with each start. */
const URL_KEY = 'BRANDY_TOOLS_URL';
const SECRET_KEY = 'BRANDY_TOOLS_KEY';
const PLACE = `\${${URL_KEY}}/`;

export function toShared(extension: GooseExtension, folder: string): GooseExtension {
  if (extension.type !== 'mcp' || !('command' in extension.server)) return extension;
  const { name, command, args } = extension.server;
  const [job = 'marketing'] = args;
  if (command !== PROGRAM || !JOBS.has(job)) return extension;
  // With a call the engine says the folder, but memory belongs to it from the start of the chat.
  const about = job === 'memory' ? `?${new URLSearchParams({ folder })}` : '';
  return {
    ...extension,
    server: {
      type: 'http',
      name,
      url: `${PLACE}${job}${about}`,
      headers: [{ name: 'Authorization', value: `Bearer \${${SECRET_KEY}}` }],
    },
    envKeys: [URL_KEY, SECRET_KEY],
  };
}

export function toProgram(extension: GooseExtension): GooseExtension {
  if (extension.type !== 'mcp' || !('url' in extension.server)) return extension;
  const { name, url } = extension.server;
  if (!url.startsWith(PLACE)) return extension;
  const [job] = url.slice(PLACE.length).split('?');
  return {
    ...extension,
    server: { name, command: PROGRAM, args: job === 'marketing' ? [] : [job], env: [] },
    envKeys: [],
  };
}

const isShared = () => window.electron.brandy.sharedToolsRun();
const addressOf = (extension: GooseExtension) =>
  extension.type === 'mcp' && 'url' in extension.server ? extension.server.url : '';

export async function forChat(
  extensions: GooseExtension[],
  folder: string
): Promise<GooseExtension[]> {
  return (await isShared())
    ? extensions.map((extension) => toShared(extension, folder))
    : extensions;
}

/** For chats from before, and for those that moved to another folder. */
export async function shareTools(sessionId: string, folder: string): Promise<void> {
  if (!(await isShared())) return;
  const { goose } = await getAcpClient();
  const { extensions } = await goose.sessionExtensionsList_unstable({ sessionId });
  for (const { extension } of extensions) {
    const shared = toShared(toProgram(extension), folder);
    if (addressOf(shared) === addressOf(extension)) continue;
    await goose.sessionExtensionsAdd_unstable({ sessionId, extension: shared });
  }
}
