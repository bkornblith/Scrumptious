import { hostOf, webAddress } from '../../format';
import type { Recipe, RecipeInput } from '../../types';
import { UserError } from '@/lib/errors';
import { storePicture } from '../pictures';
import { cleanRecipe } from '../../recipe';
import { RecipeBook } from '../recipes';
import type { Storage } from '../storage';
import { download, HttpError } from './fetch';
import { guessCategory } from './guess';
import { askRemarks, tidyIngredients } from './ingredients';
import { askLabels } from './label';
import { parseRecipe } from './parse';
import { labelled, readSteps } from './steps';

const MAX_PICTURES = 30;

async function copyPicture(store: Storage, url: string): Promise<string> {
  try {
    const { body } = await download(url, { accept: 'image/webp,image/jpeg,image/png,*/*;q=0.5', maxBytes: 15_000_000, timeout: 8_000 });
    return await storePicture(store, body);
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
type Report = (stage: string, fraction: number) => void;

export async function importRecipe(store: Storage, link: string, report: Report): Promise<Imported> {
  const address = webAddress(link);
  if (!address) throw new UserError('That doesn’t look like a link.');
  const host = hostOf(address);
  const book = new RecipeBook(store);
  report('Opening the page', 0.1);

  const [all, page] = await Promise.all([book.list(), openPage(address, host)]);
  const same = (a: string) => a.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  // Some sites tell recipes apart only by the query, so it counts when there is one on both.
  const already = all.find((r) => r.link && (r.link === address || (same(r.link) === same(address) && !(new URL(r.link).search && new URL(address).search))));
  if (already) return { recipe: await book.get(already.id), existed: true };

  report('Reading the recipe', 0.4);
  const found = parseRecipe(decodePage(page.body, page.type), page.url);
  if (!found) throw new UserError(`Couldn’t find a recipe on that ${host} page.`, 422);

  // The AI reads the steps and ingredients while the pictures are copied.
  const reading = readSteps(found.steps, found.notes, found.title, askLabels);
  const tidying = tidyIngredients(found.ingredients, askRemarks);

  // Steps often repeat the main picture, so each address is only copied once.
  const copies = new Map<string, Promise<string>>();
  const wanted = [found.picture, ...found.steps.slice(0, MAX_PICTURES).map((s) => s.picture)];
  const total = new Set(wanted.filter(Boolean)).size;
  let copied = 0;
  const showPictures = () => report(total === 1 ? 'Copying the picture' : `Copying pictures: ${copied} of ${total}`, 0.5 + (0.4 * copied) / total);
  const copyOnce = (url: string) => {
    if (!url) return '';
    if (!copies.has(url)) {
      copies.set(url, copyPicture(store, url).then((name) => {
        copied += 1;
        showPictures();
        return name;
      }));
    }
    return copies.get(url)!;
  };
  if (total) showPictures();
  else report('Sorting the steps', 0.5);
  const [main, ...rest] = await Promise.all(wanted.map(copyOnce));
  report('Sorting the steps', 0.92);
  const { steps, notes, pictureOf } = await reading;
  const { ingredients, original } = await tidying;
  report('Saving', 0.95);
  const input: RecipeInput = {
    title: found.title,
    category: guessCategory(found.categories, found.title, [...new Set(all.map((r) => r.category))]),
    serves: found.serves || 4,
    minutes: found.minutes,
    // Keep the name already given to this site, so renaming a source sticks.
    source: all.find((r) => r.source && hostOf(r.link) === host)?.source ?? (found.siteName || host),
    link: address,
    picture: main,
    ingredients,
    steps: steps.map((s) => ({ ...s, picture: rest[pictureOf.get(s.key) ?? -1] ?? '' })),
    notes,
    // Notes that were left out can still be read here.
    original: [...original, ...found.steps.map((s) => labelled(s.label, s.text)), ...found.notes.map((n) => `Note: ${n}`)],
  };
  return { recipe: await book.save(cleanRecipe(input)), existed: false };
}
