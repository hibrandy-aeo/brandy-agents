import { describe, expect, it, vi } from 'vitest';
import { registerApp } from '../registerApp';

const answers = (pages: Record<string, unknown>) =>
  vi.fn(async (url: string) =>
    url in pages
      ? new Response(JSON.stringify(pages[url]), { status: 200 })
      : new Response('', { status: 404 })
  );

describe('registering this app with a service', () => {
  it('follows the service to its sign-in and registers there', async () => {
    const fetchUrl = answers({
      'https://mcp.shop.example/.well-known/oauth-protected-resource': {
        authorization_servers: ['https://login.shop.example/tenant'],
        scopes_supported: ['read', 'write'],
      },
      'https://login.shop.example/.well-known/oauth-authorization-server/tenant': {
        registration_endpoint: 'https://login.shop.example/register',
      },
      'https://login.shop.example/register': { client_id: 'abc' },
    });

    expect(await registerApp('https://mcp.shop.example/mcp', fetchUrl)).toEqual({ id: 'abc' });
    const [, init] = fetchUrl.mock.calls.at(-1) as unknown as [string, { [key: string]: unknown }];
    expect(JSON.parse(String(init.body))).toMatchObject({ scope: 'read write' });
  });

  it('says so when a service has no registration', async () => {
    await expect(registerApp('https://mcp.shop.example/mcp', answers({}))).rejects.toThrow(
      'no app registration'
    );
  });
});
