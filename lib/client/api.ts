import type { PhotoRecipe } from '../photos';
import { UPDATES_ITSELF } from '../types';
import type { GroceryChange, GroceryItem, ImportUpdate, LibraryAnswer, Recipe, Settings, UserSummary } from '../types';
import { forgetCopies } from './device';

/** The server understood and said no, so sending the same again won't help. Anything else is worth another try. */
export class Refused extends Error {}
/** The request never got an answer. */
export class Unreachable extends Error {}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Unreachable('Can’t reach the server. Check your connection.');
  }
  if (response.status === 401) {
    await forgetCopies();
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    return new Promise(() => {}); // The page is leaving, so nothing should react to this.
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body?.error ?? 'Something went wrong. Please try again.';
    throw response.status < 500 && response.status !== 429 ? new Refused(message) : new Error(message);
  }
  return response;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await request(path, init);
  return response.status === 204 ? (undefined as T) : response.json();
}

async function* updatesIn(body: ReadableStream<Uint8Array<ArrayBuffer>>): AsyncGenerator<ImportUpdate, void> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (pending + value).split('\n');
    pending = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as ImportUpdate;
  }
}

/**
 * Imports a link, reporting each stage as the server reaches it. The recipe comes before its pictures. If some of those
 * can't be copied, `onChanged` gets the recipe without them.
 */
async function importLink(link: string, onStage: (stage: string, fraction: number) => void, onChanged: (recipe: Recipe) => void) {
  const response = await request('/api/import', send('POST', { link }));
  const updates = updatesIn(response.body!);
  try {
    for (;;) {
      const { done, value: update } = await updates.next();
      if (done) break;
      if ('error' in update) throw new ImportFailed(update.error);
      if ('recipe' in update) {
        // If the connection drops from here on, the change comes with the next refresh.
        (async () => { for await (const later of updates) if ('recipe' in later) onChanged(later.recipe); })().catch(() => {});
        return update;
      }
      onStage(update.stage, update.fraction);
    }
  } catch (error) {
    if (error instanceof ImportFailed) throw error;
  }
  throw new Error('The connection dropped before the recipe was added. Please try again.');
}

class ImportFailed extends Error {}

const send = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});
/** Goes on when the app is closed right after a change. Browsers only allow that for small requests. */
const sendOn = (method: string, body: unknown): RequestInit => {
  const init = send(method, body);
  return { ...init, keepalive: new Blob([init.body as string]).size < 60_000 };
};

export const api = {
  library: () => call<LibraryAnswer>('/api/library', { headers: { [UPDATES_ITSELF]: 'yes' } }),
  get: (id: string) => call<Recipe>(`/api/recipes/${id}`),
  some: (ids: string[]) => call<Recipe[]>('/api/recipes/some', send('POST', { ids })),
  save: ({ id, version: _, ...recipe }: Recipe) => call<Recipe>(`/api/recipes/${id}`, sendOn('PUT', recipe)),
  remove: (id: string) => call<void>(`/api/recipes/${id}`, { method: 'DELETE', keepalive: true }),
  saveSettings: (settings: Settings) => call<Settings>('/api/settings', sendOn('PUT', settings)),
  changeGroceries: (change: GroceryChange) => call<GroceryItem[]>('/api/groceries', sendOn('PATCH', change)),
  changePassword: (current: string, next: string) => call<void>('/api/account/password', send('PUT', { current, next })),
  signOut: () => call<void>('/api/logout', { method: 'POST' }),
  users: () => call<UserSummary[]>('/api/users'),
  addUser: (name: string, password: string) => call<UserSummary>('/api/users', send('POST', { name, password })),
  setPassword: (id: string, password: string) => call<void>(`/api/users/${id}`, send('PUT', { password })),
  removeUser: (id: string) => call<void>(`/api/users/${id}`, { method: 'DELETE' }),
  import: importLink,
  addPicture: async (file: File, name: string) => call<{ picture: string }>(`/api/pictures?name=${name}`, { method: 'POST', body: await shrink(file, 'image/webp', 0.9) }),
  readPhoto: async (file: File) => call<PhotoRecipe[]>('/api/photos', { method: 'POST', body: await shrink(file, 'image/jpeg', 0.85) }),
  savePhotoRecipe: ({ doubts: _, checked: __, ...recipe }: PhotoRecipe) => call<Recipe>('/api/photos/recipe', send('POST', recipe)),
};

/** Phone photos are bigger than the server accepts, so they are scaled down first. */
async function shrink(file: File, type: string, quality: number): Promise<Blob> {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
    return blob ?? file;
  } catch {
    return file; // A format this browser can't draw; the server may still read it.
  }
}
