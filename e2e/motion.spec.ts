import { expect, test, type Locator, type Page } from './test';

// Nothing jumps: what you touch stays where it is, and what moves glides there.

const step = (key: number, more: object = {}) => ({ key, text: `Stir the pot, round ${key}`, minutes: 0, handsOff: false, starts: 'after', picture: '', ...more });
const save = async (page: Page, data: object) => {
  const id = crypto.randomUUID();
  await page.request.put(`/api/recipes/${id}`, { data: { title: 'Rice', category: '', minutes: 0, serves: 2, source: '', link: '', picture: '', ingredients: [], steps: [], notes: [], ...data } });
  return id;
};
const top = (l: Locator) => l.evaluate((e) => Math.round(e.getBoundingClientRect().top));
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));
/** Where each line of the list ends up, once nothing moves. */
const places = (page: Page) => page.evaluate(async () => {
  await Promise.all(document.getAnimations().filter((a) => a.timeline === document.timeline).map((a) => a.finished.catch(() => {})));
  return [...document.querySelectorAll<HTMLElement>('.groceries .row')].map((e) => Math.round(e.getBoundingClientRect().top + scrollY));
});

test.beforeEach(async ({ page }) => {
  await page.request.post('/api/login', { data: { name: 'Ben', password: 'correct horse' } });
  const { recipes, groceries } = await (await page.request.get('/api/library', { headers: { 'x-updates-itself': 'yes' } })).json();
  await Promise.all(recipes.map((r: { id: string }) => page.request.delete(`/api/recipes/${r.id}`)));
  await page.request.patch('/api/groceries', { data: { remove: groceries.map((i: { id: string }) => i.id) } });
});

for (const theme of ['panels', 'sketchbook']) test.describe(theme, () => {
  test.beforeEach(({ page }) => page.request.put('/api/settings', { data: { theme } }).then(() => {}));

  test('opening a step leaves it where it was tapped @phone', async ({ page }) => {
    const id = await save(page, { steps: Array.from({ length: 12 }, (_, i) => step(i + 1)) });
    await page.goto(`/recipes/${id}/edit`);
    await page.getByRole('button', { name: 'Edit step 3:' }).click();
    const sixth = page.locator('.step-row').nth(5);
    await sixth.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const before = await top(sixth);
    await sixth.locator('.step-closed').click();
    await expect(page.getByRole('textbox', { name: 'Step 6', exact: true })).toBeFocused();
    expect(await top(sixth)).toBe(before);
  });

  test('a page fades into the next, and All recipes returns to your place @phone', async ({ page }) => {
    for (let i = 0; i < 40; i += 1) await save(page, { title: `Recipe ${String(i).padStart(2, '0')}` });
    await page.goto('/');
    await page.getByRole('link', { name: 'Recipe 30' }).scrollIntoViewIfNeeded();
    const before = await scrolled(page);
    expect(before).toBeGreaterThan(200);
    await page.evaluate(() => {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (change) => { document.documentElement.dataset.fades = String(Number(document.documentElement.dataset.fades ?? 0) + 1); return start(change); };
    });
    await page.getByRole('link', { name: 'Recipe 30' }).click();
    await expect(page.getByRole('heading', { name: 'Recipe 30' })).toBeVisible();
    expect(await scrolled(page)).toBe(0);
    await page.getByRole('link', { name: 'All recipes' }).click();
    await expect(page.getByRole('link', { name: 'Recipe 30' })).toBeInViewport();
    expect(await scrolled(page)).toBe(before);
    await expect(page.locator('html')).toHaveAttribute('data-fades', '2');
  });

  test('the grocery list glides when something is added or removed @phone', async ({ page }) => {
    const put = Array.from({ length: 45 }, (_, i) => ({ id: crypto.randomUUID(), amount: null, unit: '', name: `onion ${String(i).padStart(2, '0')}`, scale: 1, done: i === 1 }));
    put.push({ ...put[0], id: crypto.randomUUID(), name: 'paper towels' }); // In a later aisle, so a new onion goes above it.
    await page.request.patch('/api/groceries', { data: { put } });
    await page.goto('/groceries');
    await expect(page.locator('.grocery')).toHaveCount(46);
    const moving = () => page.evaluate(() => document.getAnimations().filter((a) => ((a.effect as KeyframeEffect).target as Element)?.matches('.row')).length);
    const asOpened = async () => { const now = await places(page); await page.reload(); await expect(page.locator('.grocery').first()).toBeVisible(); expect(now).toEqual(await places(page)); };

    await page.getByRole('button', { name: 'Done shopping' }).click();
    await expect.poll(moving, { intervals: [10] }).toBeGreaterThan(30);
    await expect(page.locator('.grocery')).toHaveCount(45);
    await asOpened();

    await page.getByLabel('Add something else').fill('onion 50');
    await page.keyboard.press('Enter');
    await expect.poll(moving, { intervals: [10] }).toBeGreaterThan(1);
    await expect(page.locator('.grocery')).toHaveCount(46);
    await asOpened();
  });

  test('the bar at the bottom keeps its height when it asks to stop @phone', async ({ page }) => {
    const id = await save(page, { steps: [step(1), step(2), step(3)] });
    await page.goto(`/recipes/${id}`);
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await page.getByRole('button', { name: 'Stir the pot, round 1', exact: true }).click();
    const bar = page.locator('.cook-bar');
    const { height } = (await bar.boundingBox())!;
    await page.getByRole('button', { name: 'Stop cooking' }).click();
    await expect(page.getByText('Lose your progress?')).toBeVisible();
    expect((await bar.boundingBox())!.height).toBe(height);
  });
});

test('filtering moves nothing above the list', async ({ page }) => {
  for (const title of ['Curry', 'Pasta', 'Pesto']) await save(page, { title, category: 'Dinner' });
  await page.goto('/');
  const headings = page.locator('.row.headings');
  await expect(headings).toBeVisible();
  const before = await headings.boundingBox();
  await page.getByLabel('Search recipes').fill('P');
  await expect(page.getByText('2 of 3')).toBeVisible();
  expect(await headings.boundingBox()).toEqual(before);
});
