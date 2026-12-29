type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

/** These show their models to anyone, so the engine can't tell a wrong key from a good one. */
const WHOSE_KEY: Record<string, string> = {
  openrouter: 'https://openrouter.ai/api/v1/key',
  huggingface: 'https://huggingface.co/api/whoami-v2',
};

/** What the service said against the key, or null when it had nothing against it. */
export async function keyRefusal(
  service: string,
  key: string,
  fetchUrl: Fetch
): Promise<string | null> {
  const url = WHOSE_KEY[service];
  if (!url) return null;
  const answer = await fetchUrl(url, { headers: { Authorization: `Bearer ${key}` } });
  if (answer.status !== 401 && answer.status !== 403) return null;
  return `${answer.status}: ${(await answer.text()).slice(0, 500)}`;
}

/**
 * The engine would rather use the key storage of the system, but that one entry is shared with an
 * installed Goose, so "Delete my data" would delete its keys too. On Windows it is also too small
 * for most sign-ins, which are then lost right after the user allowed them. A file that only this
 * user can read has neither problem.
 */
export const OWN_KEY_FILE = { GOOSE_DISABLE_KEYRING: '1' };
