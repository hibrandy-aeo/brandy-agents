import type { GooseExtension } from '@aaif/goose-acp-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAcpClient } from '../acpConnection';
import { forChat, shareTools, toProgram } from '../sharedTools';

vi.mock('../acpConnection', () => ({ getAcpClient: vi.fn() }));

const program = (name: string, args: string[], command = 'brandy-tools'): GooseExtension => ({
  type: 'mcp',
  server: { name, command, args, env: [] },
  envKeys: [],
  description: 'Tea',
  timeout: 300,
});
const marketing = program('marketing', []);
const memory = program('memory', ['memory']);
const crm = program('crm', ['api', '--base', 'https://crm.example']);
const notion = program('notion', ['-y', 'notion'], 'npx');
const files: GooseExtension = { type: 'platform', name: 'developer' };

let runs = true;
beforeEach(() => {
  runs = true;
  Object.assign(window.electron, { brandy: { sharedToolsRun: async () => runs } });
});

describe('our own tools in a chat', () => {
  it('come from the one program for all chats, and everything else stays', async () => {
    const [ours, remembered, ...others] = await forChat(
      [marketing, memory, crm, notion, files],
      'C:\\Tea & Co'
    );
    expect(ours).toEqual({
      ...marketing,
      server: {
        type: 'http',
        name: 'marketing',
        url: '${BRANDY_TOOLS_URL}/marketing',
        headers: [{ name: 'Authorization', value: 'Bearer ${BRANDY_TOOLS_KEY}' }],
      },
      envKeys: ['BRANDY_TOOLS_URL', 'BRANDY_TOOLS_KEY'],
    });
    expect(remembered).toMatchObject({
      server: { url: '${BRANDY_TOOLS_URL}/memory?folder=C%3A%5CTea+%26+Co' },
    });
    expect(others).toEqual([crm, notion, files]);
  });

  it('stay programs of the chat when the one for all does not run', async () => {
    runs = false;
    expect(await forChat([marketing, memory], '/tea')).toEqual([marketing, memory]);
  });

  it('look everywhere else like the programs that they are in the settings', async () => {
    const all = [marketing, memory, crm, notion, files];
    expect((await forChat(all, '/tea')).map(toProgram)).toEqual(all);
  });

  it('move over in a chat from before, and memory follows the folder', async () => {
    const [shared, oldFolder] = await forChat([marketing, memory], '/coffee');
    const add = vi.fn();
    vi.mocked(getAcpClient).mockResolvedValue({
      goose: {
        sessionExtensionsList_unstable: async () => ({
          extensions: [shared, oldFolder, program('search', ['search']), notion].map(
            (extension) => ({ extension, extensionKey: 'x' })
          ),
        }),
        sessionExtensionsAdd_unstable: add,
      },
    } as unknown as Awaited<ReturnType<typeof getAcpClient>>);
    await shareTools('a', '/tea');
    expect(add.mock.calls.map(([{ extension }]) => extension.server.url)).toEqual([
      '${BRANDY_TOOLS_URL}/memory?folder=%2Ftea',
      '${BRANDY_TOOLS_URL}/search',
    ]);
  });
});
