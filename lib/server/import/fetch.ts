import { lookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { Agent, fetch } from 'undici';
import { UserError } from '@/lib/errors';

// Import fetches whatever address it is given, so it must not be usable to
// reach things that only this server can see.
const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) {
  blocked.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  blocked.addSubnet(net, bits, 'ipv6');
}

export function isPrivateAddress(ip: string): boolean {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isPrivateAddress(mapped[1]);
  if (/^::ffff:/i.test(ip)) return true;
  return blocked.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
}

/** Only for tests, which import from a local server. */
const allowPrivate = () => process.env.IMPORT_ALLOW_PRIVATE === 'yes';

const agent = new Agent({
  connect: {
    // Checked at connection time, so a name can't pass and then resolve elsewhere.
    lookup(host, options, callback) {
      lookup(host, { ...options, all: true }, (error, found) => {
        if (error) return callback(error, '', 0);
        const safe = found.filter((a) => allowPrivate() || !isPrivateAddress(a.address));
        if (!safe.length) return callback(new Error('Blocked address'), '', 0);
        if (options.all) callback(null, safe as never, 0);
        else callback(null, safe[0].address, safe[0].family);
      });
    },
  },
});

function check(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol) || (isIP(host) && isPrivateAddress(host) && !allowPrivate())) {
    throw new UserError('That link can’t be imported.');
  }
}

export type Fetched = { url: string; type: string; body: Uint8Array };

export async function download(address: string, { accept, maxBytes, timeout }: { accept: string; maxBytes: number; timeout: number }): Promise<Fetched> {
  const signal = AbortSignal.timeout(timeout);
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop += 1) {
    check(url);
    const response = await fetch(url, {
      dispatcher: agent,
      redirect: 'manual',
      signal,
      headers: { accept, 'accept-language': 'en-US,en;q=0.9', 'user-agent': 'Mozilla/5.0 (compatible; Scrumptious recipe importer)' },
    });
    const next = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      url = new URL(next, url);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpError(response.status);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      if (size > maxBytes) throw new Error('Too large');
      chunks.push(chunk);
    }
    return { url: url.href, type: response.headers.get('content-type') ?? '', body: Buffer.concat(chunks) };
  }
  throw new Error('Too many redirects');
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`The site answered ${status}`);
  }
}
