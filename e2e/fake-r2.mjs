// Just enough of R2's S3 API for tests: conditional writes, reads, deletes and
// paged lists. Like the real one, it refuses unsigned requests and writes that
// don't say how long they are.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const etag = (body) => `"${createHash('md5').update(body).digest('hex')}"`;

export function fakeR2() {
  /** @type {Map<string, { body: Buffer, type: string }>} */
  const objects = new Map();
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://r2');
    const key = url.pathname.split('/').slice(2).join('/');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const found = objects.get(key);
    if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) return res.writeHead(403).end('<Code>AccessDenied</Code>');
    if (!key) {
      const prefix = url.searchParams.get('prefix') ?? '';
      const keys = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = Number(url.searchParams.get('continuation-token') ?? 0);
      const more = from + 2 < keys.length ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : '';
      return res.end(`<R>${keys.slice(from, from + 2).map((k) => `<Key>${k}</Key>`).join('')}${more}</R>`);
    }
    if (req.method === 'PUT') {
      if (req.headers['content-length'] === undefined) return res.writeHead(411).end('<Code>MissingContentLength</Code>');
      const match = req.headers['if-match'];
      if ((match && (!found || etag(found.body) !== match)) || (req.headers['if-none-match'] === '*' && found)) return res.writeHead(412).end();
      objects.set(key, { body: Buffer.concat(chunks), type: req.headers['content-type'] ?? '' });
      return res.end();
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      return res.writeHead(204).end();
    }
    if (!found) return res.writeHead(404).end('<Code>NoSuchKey</Code>');
    res.writeHead(200, { etag: etag(found.body), 'content-type': found.type }).end(found.body);
  });
}

if (process.argv[2]) fakeR2().listen(Number(process.argv[2]));
