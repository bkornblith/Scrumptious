import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AwsClient } from 'aws4fetch';
import { UserError } from '@/lib/errors';

export type StoredObject = { body: Uint8Array<ArrayBuffer>; etag: string; type: string };

/** Write only if the object still has this etag, or only if it doesn't exist yet. */
export type Condition = { ifMatch: string } | { ifAbsent: true };

/** Where finished drawings are kept, under their picture's name. Change the number here and in pictureUrl when the drawing changes. */
export const SKETCHES = 'sketches/3/';

export interface Storage {
  get(key: string): Promise<StoredObject | null>;
  /** Resolves to false when the condition no longer holds. */
  put(key: string, body: Uint8Array | string, type: string, condition?: Condition): Promise<boolean>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

type R2Options = { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string };

export class R2Storage implements Storage {
  private client: AwsClient;
  private base: string;

  constructor({ endpoint, bucket, accessKeyId, secretAccessKey }: R2Options) {
    this.client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' });
    this.base = `${endpoint}/${bucket}`;
  }

  private async send(url: string, init: RequestInit = {}, accept: number[] = []) {
    // Compressed responses come back with weakened etags, which can't be used in If-Match.
    const headers = { 'accept-encoding': 'identity', ...(init.headers as Record<string, string>) };
    let response: Response;
    for (let attempt = 1; ; attempt += 1) {
      const signed = await this.client.sign(url, { ...init, headers });
      // The body is sent as it is, not from the signed Request: that would turn it
      // into a stream of unknown length, which R2 refuses.
      response = await fetch(url, { method: init.method, headers: signed.headers, body: init.body, cache: 'no-store' });
      if (attempt === 3 || (response.status < 500 && response.status !== 429)) break;
      await response.body?.cancel();
      await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
    }
    if (!response.ok && !accept.includes(response.status)) {
      const code = (await response.text()).match(/<Code>([^<]+)/)?.[1] ?? '';
      const problem = `R2 answered ${response.status} ${code} to ${init.method ?? 'GET'} ${new URL(url).pathname}`;
      if (response.status === 401 || response.status === 403) {
        console.error(problem);
        throw new UserError('Cloudflare R2 refused the app’s key. Check that its token allows reading and writing this bucket.', 502);
      }
      throw new Error(problem);
    }
    return response;
  }

  async get(key: string) {
    const response = await this.send(`${this.base}/${key}`, {}, [404]);
    if (response.status === 404) {
      // A missing bucket is also a 404, and must not pass for an empty library.
      if ((await response.text()).includes('NoSuchBucket')) throw new Error('The R2 bucket does not exist');
      return null;
    }
    return {
      body: new Uint8Array(await response.arrayBuffer()),
      etag: (response.headers.get('etag') ?? '').replace(/^W\//, ''),
      type: response.headers.get('content-type') ?? 'application/octet-stream',
    };
  }

  async put(key: string, body: Uint8Array | string, type: string, condition?: Condition) {
    const headers: Record<string, string> = { 'content-type': type };
    if (condition && 'ifMatch' in condition) headers['if-match'] = condition.ifMatch;
    if (condition && 'ifAbsent' in condition) headers['if-none-match'] = '*';
    const init = { method: 'PUT', headers, body: body as BodyInit };
    // 409 means another conditional write to this key was in flight.
    const response = await this.send(`${this.base}/${key}`, init, condition ? [409, 412] : []);
    return response.ok;
  }

  async delete(key: string) {
    await this.send(`${this.base}/${key}`, { method: 'DELETE' }, [404]);
  }

  async list(prefix: string) {
    const keys: string[] = [];
    let token = '';
    do {
      const query = new URLSearchParams({ 'list-type': '2', prefix, ...(token && { 'continuation-token': token }) });
      const xml = await (await this.send(`${this.base}?${query}`)).text();
      keys.push(...[...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]));
      token = xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? '';
    } while (token);
    return keys;
  }
}

/** Keeps everything in a local folder, for development and tests. */
export class FileStorage implements Storage {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private root: string) {}

  async get(key: string) {
    try {
      const body = new Uint8Array(await readFile(path.join(this.root, key)));
      const type = key.endsWith('.json') ? 'application/json' : 'image/webp';
      return { body, etag: `"${createHash('md5').update(body).digest('hex')}"`, type };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  put(key: string, body: Uint8Array | string, _type: string, condition?: Condition) {
    const write = async () => {
      if (condition) {
        const current = await this.get(key);
        if ('ifMatch' in condition ? current?.etag !== condition.ifMatch : current) return false;
      }
      const file = path.join(this.root, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, body);
      await rename(`${file}.tmp`, file);
      return true;
    };
    const result = this.queue.then(write);
    this.queue = result.catch(() => {});
    return result;
  }

  async delete(key: string) {
    await rm(path.join(this.root, key), { force: true });
  }

  async list(prefix: string) {
    try {
      return (await readdir(path.join(this.root, prefix))).filter((f) => !f.endsWith('.tmp')).map((f) => prefix + f);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }
}

/** The part of a storage that sits under one prefix, as if it were all there is. */
export const within = (store: Storage, prefix: string): Storage => ({
  get: (key) => store.get(prefix + key),
  put: (key, body, type, condition) => store.put(prefix + key, body, type, condition),
  delete: (key) => store.delete(prefix + key),
  list: async (under) => (await store.list(prefix + under)).map((key) => key.slice(prefix.length)),
});

/** Changes a JSON file, starting over if someone else changed it meanwhile. `first` is the file when it is already being read. */
export async function updateJson<T>(store: Storage, key: string, whenMissing: () => T | Promise<T>, change: (value: T) => T, first?: Promise<StoredObject | null>): Promise<T> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (attempt) await new Promise((r) => setTimeout(r, Math.random() * 100 * attempt));
    const current = await (attempt || !first ? store.get(key) : first);
    const next = change(current ? JSON.parse(new TextDecoder().decode(current.body)) : await whenMissing());
    const condition = current ? { ifMatch: current.etag } : { ifAbsent: true as const };
    if (await store.put(key, JSON.stringify(next), 'application/json', condition)) return next;
  }
  throw new Error(`${key} kept changing`);
}

const R2_SETTINGS = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'] as const;
const setting = (name: string) => process.env[name]?.trim() ?? '';

/** Settings the app can't run without in production. */
export function missingSettings(): string[] {
  if (process.env.NODE_ENV !== 'production') return [];
  const storage = setting('DATA_DIR') ? [] : R2_SETTINGS.filter((name) => !setting(name));
  return [...(setting('APP_PASSWORD') ? [] : ['APP_PASSWORD']), ...storage];
}

let instance: Storage | undefined;

export function storage(): Storage {
  if (instance) return instance;
  if (!setting('DATA_DIR') && R2_SETTINGS.every(setting)) {
    instance = new R2Storage({
      endpoint: setting('R2_ENDPOINT') || `https://${setting('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
      bucket: setting('R2_BUCKET'),
      accessKeyId: setting('R2_ACCESS_KEY_ID'),
      secretAccessKey: setting('R2_SECRET_ACCESS_KEY'),
    });
  } else if (setting('DATA_DIR') || process.env.NODE_ENV !== 'production') {
    instance = new FileStorage(path.resolve(/* turbopackIgnore: true */ setting('DATA_DIR') || '.data'));
  } else {
    throw new Error(`Storage is not set up: ${missingSettings().join(', ')}`);
  }
  return instance;
}
