// Every web request made by these tools goes through this guard. A web page can
// contain text that tries to trick an agent into opening a private address on the
// user's own network, so only public websites are allowed.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export function isPrivateIp(ip) {
  const s = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  if (isIP(s) === 4) {
    const [a, b] = s.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (isIP(s) === 6) return s === '::' || s === '::1' || /^(f[cd]|fe[89ab]|ff|::ffff:|64:ff9b:)/.test(s);
  return false;
}

export async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses can be opened.');
  if (u.username || u.password) throw new Error('Addresses with a username or password are not allowed.');
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const blocked = () => new Error('That address is not a public website.');
  if (isIP(host)) {
    if (isPrivateIp(host)) throw blocked();
    return;
  }
  if (!host.includes('.') || /\.(localhost|local|internal|lan|home|corp|intranet|home\.arpa)$/.test(host)) throw blocked();
  let addresses = [];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    return; // Unknown name: the request itself reports the failure.
  }
  if (addresses.some((a) => isPrivateIp(a.address))) throw blocked();
}

let installed = false;
export function installGuard() {
  if (installed) return;
  installed = true;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    let url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const manual = init.redirect === 'manual';
    for (let hop = 0; hop < 8; hop++) {
      await assertPublic(url);
      const res = await realFetch(url, { ...init, redirect: 'manual' });
      const next = res.headers.get('location');
      if (manual || res.status < 300 || res.status >= 400 || !next) return res;
      url = new URL(next, url).href;
    }
    throw new Error('Too many redirects.');
  };
}
