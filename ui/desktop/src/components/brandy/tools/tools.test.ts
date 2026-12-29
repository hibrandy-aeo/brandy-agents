import { describe, expect, it, vi } from 'vitest';
import type { ExtensionConfig } from '../../../types/extensions';
import { nameToKey } from '../../settings/extensions/utils';
import { connectionLogo, toolLogo } from '../ToolLogo';
import { GROUPS, TOOLS } from './catalog';
import {
  askForTools,
  fromEntry,
  fromServer,
  fromTool,
  isConnection,
  prepared,
  readPastedConfig,
  toolNamed,
  whyNot,
} from './connect';

const acpNewSession = vi.hoisted(() => vi.fn(async () => ({ sessionId: 'hidden' })));
vi.mock('../../../acp/sessions', () => ({
  acpNewSession,
  acpDeleteSession: vi.fn(async () => {}),
  hiddenSessions: new Set(),
}));
vi.mock('../../../acp/permissions', () => ({ listTools: vi.fn(async () => []) }));
vi.mock('../../../acp/session-extensions', () => ({ addSessionExtension: vi.fn() }));

const httpHeaders = (config: ExtensionConfig) =>
  config.type === 'streamable_http' ? config.headers : undefined;

describe('the tool list', () => {
  it('has more than 200 tools with their own names and safe addresses', () => {
    expect(TOOLS.length).toBeGreaterThan(200);
    expect(new Set(TOOLS.map((tool) => nameToKey(tool.name))).size).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      expect(GROUPS).toContain(tool.group);
      expect(tool.url).toMatch(/^(https:\/\/|\{site\})/);
      expect(tool.url.includes('{site}')).toBe(!!tool.site);
      if (tool.kind === 'api')
        expect(tool.auth).toMatch(/^(none|(header [\w-]+: .*|query \w+=)\{key(64)?\})/);
    }
  });

  it('keeps keys out of the settings file', () => {
    for (const tool of TOOLS) {
      const values = { key: 'very-secret', site: 'shop.example.com' };
      const { config, secrets } = fromTool(tool).prepare(values);
      expect(JSON.stringify(config)).not.toContain('very-secret');
      if (tool.key) expect(Object.values(secrets).join()).toContain('very-secret');
      expect(isConnection(config)).toBe(true);
    }
  });

  it('turns an address as people type it into one that works', () => {
    const { config } = fromTool(toolNamed('n8n')!).prepare({
      site: ' me.app.n8n.cloud/ ',
      key: 'k',
    });
    expect(config.type === 'stdio' && config.args).toContain('https://me.app.n8n.cloud/api/v1');
  });
});

describe('connections from elsewhere', () => {
  it('reads what setup guides print, and asks again for example keys', () => {
    const [mail, files] = readPastedConfig(
      JSON.stringify({
        mcpServers: {
          mail: { url: 'https://mail.example.com/mcp', headers: { 'X-Key': 'YOUR_KEY' } },
          files: { command: 'npx', args: ['-y', 'files'], env: { TOKEN: '<token>' } },
        },
      })
    );
    expect(mail).toMatchObject({ name: 'mail', type: 'http', url: 'https://mail.example.com/mcp' });
    expect(files).toMatchObject({ name: 'files', type: 'program', command: 'npx' });
    expect(() => readPastedConfig('{"mcpServers":')).toThrow('not complete JSON');
    expect(() => readPastedConfig('{"name":"x"}')).toThrow('No connection');
  });

  it('sends a header key through the secret storage', () => {
    const { config, secrets } = fromEntry({
      id: 'a',
      title: 'Post Office',
      description: '',
      website: '',
      publisher: 'x',
      type: 'http',
      url: 'https://post.example.com/mcp',
      inputs: [
        {
          name: 'Authorization',
          description: '',
          secret: true,
          required: true,
          value: 'Bearer {token}',
        },
      ],
    }).prepare({ Authorization: ' abc ' });
    expect(httpHeaders(config)).toEqual({
      Authorization: 'Bearer ${BRANDY_POST_OFFICE_AUTHORIZATION}',
    });
    expect(secrets).toEqual({ BRANDY_POST_OFFICE_AUTHORIZATION: 'abc' });
  });

  it.each(['', '<token>', 'YOUR_API_KEY', 'your-key', 'API_KEY', '${TOKEN}', 'sk-xxxx', 'sk-...'])(
    'asks for the key when the config only shows “%s”',
    (value) => {
      const server = {
        name: 'mail',
        type: 'program' as const,
        command: 'npx',
        env: { KEY: value },
      };
      expect(fromServer(server).fields.map((field) => field.id)).toEqual(['KEY']);
    }
  );

  it('uses the keys that a config does contain', () => {
    const env = { KEY: 'sk-proj-81hf0a', SHOP: 'yourtea.example.com' };
    const item = fromServer({ name: 'mail', type: 'program', command: 'npx', env });
    expect(item.fields).toEqual([]);
    expect(item.prepare({}).secrets).toEqual(env);
  });

  it('keeps “Bearer” from a pasted config, whether or not the key is pasted with it', () => {
    const [server] = readPastedConfig(
      '{"mail":{"url":"https://a.example.com/mcp","headers":{"Authorization":"Bearer YOUR_KEY"}}}'
    );
    for (const key of ['abc', 'Bearer abc']) {
      const { config, secrets } = fromServer(server).prepare({ Authorization: key });
      expect(httpHeaders(config)).toEqual({ Authorization: 'Bearer ${BRANDY_MAIL_AUTHORIZATION}' });
      expect(secrets).toEqual({ BRANDY_MAIL_AUTHORIZATION: 'abc' });
    }
  });

  it('explains failures in plain words', () => {
    const item = fromTool(TOOLS.find((tool) => tool.key)!);
    expect(whyNot(item, 'HTTP 401 Unauthorized')).toContain('did not accept the key');
    expect(whyNot(item, 'dns error')).toContain('internet connection');
  });

  it('does not blame the internet for a problem inside the app', () => {
    const item = fromTool(toolNamed('Notion')!);
    expect(
      whyNot(item, 'Failed to resolve provider and model: Configuration value not found: X')
    ).not.toContain('internet');
  });

  it('says when a sign-in was not finished', () => {
    const item = fromTool(toolNamed('Notion')!);
    expect(whyNot(item, 'Auth required, when send discover request')).toContain('did not finish');
  });

  it('shows the real logo of every tool but one, and never lends it to another address', () => {
    expect(TOOLS.filter((tool) => !toolLogo(tool)).map((tool) => tool.name)).toEqual([
      'DataForSEO',
    ]);
    const { config } = fromTool(toolNamed('Notion')!).prepare({});
    expect(connectionLogo(config)).toBe(toolLogo(toolNamed('Notion')!));
    expect(
      connectionLogo({ ...config, uri: 'https://notion.example.com/mcp' } as typeof config)
    ).toBeUndefined();
    const key = fromTool(toolNamed('Typeform')!).prepare({ key: 'abc' });
    expect(connectionLogo(key.config)).toBe(toolLogo(toolNamed('Typeform')!));
  });

  it('says how to reach a tool that only lets approved apps in', () => {
    const item = fromTool(toolNamed('Salesforce')!);
    expect(item.name).toBe('Zapier');
    expect(item.note).toContain('add Salesforce there');
  });

  it('introduces itself to a service that does not know the engine', async () => {
    window.electron = {
      brandy: { registerApp: vi.fn(async () => ({ id: 'abc', secret: 'shh' })) },
    } as unknown as typeof window.electron;
    const { config, secrets } = await prepared(fromTool(toolNamed('Mailchimp')!), {});
    expect(config).toMatchObject({
      client_id: 'abc',
      client_secret_key: 'BRANDY_MAILCHIMP_CLIENT_SECRET',
    });
    expect(secrets).toEqual({ BRANDY_MAILCHIMP_CLIENT_SECRET: 'shh' });
  });

  it('connects before any model is set up', async () => {
    await askForTools(fromTool(toolNamed('Notion')!).prepare({}).config);
    expect(acpNewSession).toHaveBeenCalledWith(expect.anything(), [], { provider: 'ollama' });
  });
});
