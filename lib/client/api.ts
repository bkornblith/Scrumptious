import type { Recipe, RecipeInput, RecipeSummary } from '../types';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Error('Can’t reach the server. Check your connection.');
  }
  if (response.status === 401) {
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    return new Promise(() => {}); // The page is leaving, so nothing should react to this.
  }
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? 'Something went wrong. Please try again.');
  return body as T;
}

const send = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});

export const api = {
  list: () => call<RecipeSummary[]>('/api/recipes'),
  get: (id: string) => call<Recipe>(`/api/recipes/${id}`),
  create: (recipe: RecipeInput) => call<Recipe>('/api/recipes', send('POST', recipe)),
  save: (id: string, recipe: RecipeInput) => call<Recipe>(`/api/recipes/${id}`, send('PUT', recipe)),
  remove: (id: string) => call<void>(`/api/recipes/${id}`, { method: 'DELETE' }),
  import: (link: string) => call<{ recipe: Recipe; existed: boolean }>('/api/import', send('POST', { link })),
  addPicture: async (file: File) =>
    (await call<{ picture: string }>('/api/pictures', { method: 'POST', body: await shrink(file) })).picture,
};

/** Phone photos are bigger than the server accepts, so they are scaled down first. */
async function shrink(file: File): Promise<Blob> {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9));
    return blob ?? file;
  } catch {
    return file; // A format this browser can't draw; the server may still read it.
  }
}
