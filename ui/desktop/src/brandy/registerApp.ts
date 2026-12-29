type Fetch = (url: string, init?: Parameters<typeof fetch>[1]) => Promise<Response>;
type Json = Record<string, unknown>;

/** The engine listens on a free port of its own. These services want to see one, but take any. */
const CALLBACK = 'http://127.0.0.1:43117/oauth_callback';

async function firstWith(urls: string[], field: string, fetchUrl: Fetch): Promise<Json | null> {
  for (const url of urls) {
    const answer = await fetchUrl(url, { headers: { Accept: 'application/json' } });
    if (!answer.ok) continue;
    const found = (await answer.json().catch(() => null)) as Json | null;
    if (found?.[field]) return found;
  }
  return null;
}

/** Finds what a service says about itself and about where it signs users in (RFC 9728 and 8414). */
export async function findSignIn(serverUrl: string, field: string, fetchUrl: Fetch) {
  const { origin, pathname } = new URL(serverUrl);
  const resource = await firstWith(
    [pathname.replace(/\/$/, ''), ''].map(
      (path) => `${origin}/.well-known/oauth-protected-resource${path}`
    ),
    'authorization_servers',
    fetchUrl
  );
  const signIn = new URL((resource?.authorization_servers as string[] | undefined)?.[0] ?? origin);
  const path = signIn.pathname.replace(/\/$/, '');
  const details = await firstWith(
    [
      `${signIn.origin}/.well-known/oauth-authorization-server${path}`,
      `${signIn.origin}/.well-known/openid-configuration${path}`,
      `${signIn.origin}${path}/.well-known/openid-configuration`,
      `${signIn.origin}/.well-known/oauth-authorization-server`,
    ],
    field,
    fetchUrl
  );
  return { resource, details };
}

/** Registers this app where the service signs users in (RFC 7591). */
export async function registerApp(
  serverUrl: string,
  fetchUrl: Fetch
): Promise<{ id: string; secret?: string }> {
  const { resource, details } = await findSignIn(serverUrl, 'registration_endpoint', fetchUrl);
  const endpoint = details?.registration_endpoint as string | undefined;
  if (!endpoint?.startsWith('https://')) throw new Error('The service offers no app registration.');

  const scopes = (resource?.scopes_supported ?? details?.scopes_supported) as string[] | undefined;
  const answer = await fetchUrl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'goose',
      redirect_uris: [CALLBACK],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      application_type: 'native',
      ...(scopes?.length ? { scope: scopes.join(' ') } : {}),
    }),
  });
  const body = await answer.text();
  if (!answer.ok) throw new Error(`Registration failed: ${answer.status} ${body.slice(0, 300)}`);
  const client = JSON.parse(body) as { client_id: string; client_secret?: string };
  return { id: client.client_id, secret: client.client_secret };
}
