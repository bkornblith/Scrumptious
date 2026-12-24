import { hostOf, webAddress } from '../../format';
import type { Recipe, RecipeInput } from '../../types';
import { UserError } from '../errors';
import { storePicture } from '../pictures';
import { cleanRecipe, RecipeBook } from '../recipes';
import { download, HttpError } from './fetch';
import { guessCategory, guessSteps } from './guess';
import { parseRecipe } from './parse';

const MAX_PICTURES = 30;

async function copyPicture(url: string): Promise<string> {
  if (!url) return '';
  try {
    const { body } = await download(url, { accept: 'image/webp,image/jpeg,image/png,*/*;q=0.5', maxBytes: 15_000_000, timeout: 8_000 });
    return await storePicture(body);
  } catch (error) {
    // A recipe without its picture is still worth having.
    console.warn('Skipped a picture:', error instanceof Error ? error.message : error);
    return '';
  }
}

function decodePage(body: Uint8Array, type: string): string {
  const head = new TextDecoder('latin1').decode(body.subarray(0, 2048));
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

async function openPage(address: string, host: string) {
  try {
    return await download(address, { accept: 'text/html,application/xhtml+xml', maxBytes: 8_000_000, timeout: 12_000 });
  } catch (error) {
    if (error instanceof UserError) throw error;
    if (error instanceof HttpError) {
      if (error.status === 404 || error.status === 410) throw new UserError(`${host} says that page doesn’t exist.`, 422);
      if ([401, 402, 403, 429, 451].includes(error.status)) throw new UserError(`${host} doesn’t let apps read its pages.`, 422);
    }
    throw new UserError(`Couldn’t open that page on ${host}.`, 422);
  }
}

export type Imported = { recipe: Recipe; existed: boolean };

export async function importRecipe(link: string): Promise<Imported> {
  const address = webAddress(link);
  if (!address) throw new UserError('That doesn’t look like a link.');
  const host = hostOf(address);
  const book = new RecipeBook();

  const [all, page] = await Promise.all([book.list(), openPage(address, host)]);
  const same = (a: string) => a.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  // Some sites tell recipes apart only by the query, so it counts when there is one on both.
  const already = all.find((r) => r.link && (r.link === address || (same(r.link) === same(address) && !(new URL(r.link).search && new URL(address).search))));
  if (already) return { recipe: await book.get(already.id), existed: true };

  const found = parseRecipe(decodePage(page.body, page.type), page.url);
  if (!found) throw new UserError(`Couldn’t find a recipe on that ${host} page.`, 422);

  // Steps often repeat the main picture, so each address is only copied once.
  const copies = new Map<string, Promise<string>>();
  const copyOnce = (url: string) => {
    if (!copies.has(url)) copies.set(url, copyPicture(url));
    return copies.get(url)!;
  };
  const [main, ...rest] = await Promise.all([found.picture, ...found.steps.slice(0, MAX_PICTURES).map((s) => s.picture)].map(copyOnce));
  const steps = guessSteps(found.steps.map((s, i) => ({ text: s.text, picture: rest[i] ?? '' })));
  const input: RecipeInput = {
    title: found.title,
    category: guessCategory(found.categories, found.title, [...new Set(all.map((r) => r.category))]),
    serves: found.serves || 4,
    minutes: found.minutes,
    // Keep the name already given to this site, so renaming a source sticks.
    source: all.find((r) => r.source && hostOf(r.link) === host)?.source ?? (found.siteName || host),
    link: address,
    picture: main,
    ingredients: found.ingredients,
    steps,
  };
  return { recipe: await book.save(cleanRecipe(input)), existed: false };
}
