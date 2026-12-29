import { expect, test, type APIRequestContext, type Locator, type Page } from './test';
import sharp from 'sharp';

// Resolves to this machine, and has the dot that a real site's address has.
const SITE = 'http://127.0.0.1:3101';

type Library = { recipes: { id: string; title: string }[]; groceries: { id: string; name: string; done: boolean }[]; settings: object };
const askLibrary = (request: APIRequestContext) => request.get('/api/library', { headers: { 'x-updates-itself': 'yes' } });
const library = async (request: APIRequestContext) => (await (await askLibrary(request)).json()) as Library;
async function clear(page: Page) {
  const { recipes, groceries } = await library(page.request);
  for (const r of recipes) await page.request.delete(`/api/recipes/${r.id}`);
  await page.request.patch('/api/groceries', { data: { remove: groceries.map((i) => i.id) } });
}
const add = (page: Page, data: object) => page.request.put(`/api/recipes/${crypto.randomUUID()}`, { data });
const importing = async (page: Page, path: string) => {
  await page.getByLabel('Search recipes').fill(SITE + path);
  await page.keyboard.press('Enter');
};

test('needs the password', async ({ page, request }) => {
  for (const file of ['/icon.svg', '/favicon.ico', '/apple-icon.png', '/icon-192.png', '/manifest.webmanifest']) {
    const response = await request.get(file, { maxRedirects: 0 });
    expect(response.status(), file).toBe(200);
  }
  expect((await askLibrary(request)).status()).toBe(401);
  expect((await request.post('/api/import', { data: { link: SITE } })).status()).toBe(401);
  await page.goto('/recipes/new');
  await expect(page).toHaveURL(/\/login\?next=(\/|%2F)recipes(\/|%2F)new$/);
  // A cookie that no longer counts gets the form too, and isn't repeated in any answer.
  const old = await request.get('/login?next=/groceries', { maxRedirects: 0, headers: { cookie: 'scrumptious=out-of-date' } });
  expect(old.status()).toBe(200);
  expect(JSON.stringify(old.headers()) + (await old.text())).not.toContain('out-of-date');
  await page.getByLabel('Username').fill('ben');
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('don’t match')).toBeVisible();
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/recipes/new');
});

const showPictures = (page: Page) => page.request.put('/api/settings', { data: { pictures: true } });

/** Phones start at the menu, and go back to it between sections. */
const openSection = async (page: Page, name: string) => {
  await page.waitForURL(/\/settings/);
  const back = page.getByRole('main').getByRole('link', { name: 'Settings', exact: true });
  if (await back.isVisible()) await back.click();
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page).toHaveTitle(`${name} · Settings · Scrumptious`);
};

test.describe('signed in', () => {
  test.beforeEach(async ({ page }) => {
    await page.request.post('/api/login', { data: { name: 'Ben', password: 'correct horse' } });
    await clear(page);
    await page.request.put('/api/settings', { data: {} });
    await page.goto('/');
    await expect(page.getByText('No recipes yet')).toBeVisible();
  });

  test('shows a drawing on empty lists, in the style of the theme @phone', async ({ page }) => {
    const drawing = page.locator('.blank-drawing');
    for (const theme of ['panels', 'sketchbook']) {
      await page.request.put('/api/settings', { data: { theme } });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('heading', { name: 'No recipes yet' })).toBeVisible();
      await expect(drawing.locator('svg')).toBeVisible({ visible: theme === 'panels' });
      await expect(drawing).toHaveCSS('background-image', theme === 'panels' ? 'none' : /blank-pot/);
      const place = await drawing.boundingBox();
      await page.getByRole('link', { name: 'Grocery list' }).click();
      await expect(page.getByRole('heading', { name: 'Nothing to buy yet' })).toBeVisible();
      expect(await drawing.boundingBox()).toEqual(place);
    }
    await page.request.put('/api/settings', { data: { theme: 'panels' } });

    await page.getByLabel('Add something else').fill('paper towels');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /paper towels/ })).toBeVisible();
    await expect(drawing).toHaveCount(0);
  });

  const soup = { title: 'Tomato soup', serves: 'Serves 4', time: '30 minutes', ingredients: ['2 cans tomatoes', '¾ cup cream'], steps: ['Simmer the tomatoes for 20 minutes.', 'Stir in the cream.'], notes: [], doubts: [], checked: true };
  const unsure = { ...soup, doubts: [{ list: 'ingredients', at: 1, about: 'cream', ask: 'which', options: [{ label: '¾ cup', line: '¾ cup cream' }, { label: '¼ cup', line: '¼ cup cream' }] }] };
  const bread = { ...soup, title: 'Bread', ingredients: ['3 cups flour'], steps: ['Bake for 40 minutes.'] };
  const back = { ...soup, title: '', serves: '', time: '', ingredients: [], steps: ['Cool on a rack.'] };
  /** Answers for the AI: each photo is a different width, which picks what is found in it. */
  const readAs = (page: Page, answers: Record<number, object[] | string>) => page.route('**/api/photos', async (route) => {
    const { width } = await sharp(route.request().postDataBuffer()!).metadata();
    const answer = answers[width];
    await route.fulfill(typeof answer === 'string' ? { status: 502, json: { error: answer } } : { json: answer });
  });
  const photo = async (width: number, name = `${width}.png`) => ({ name, mimeType: 'image/png', buffer: await sharp({ create: { width, height: 40, channels: 3, background: '#eee' } }).png().toBuffer() });

  test('imports recipes from photos @phone', async ({ page }) => {
    await readAs(page, { 101: [unsure, bread], 102: [back] });
    // From the menu, which closes while the photos are still being read.
    await page.getByRole('button', { name: 'Add recipe' }).click();
    await page.getByRole('group', { name: 'Add recipe' }).getByLabel('From photos').setInputFiles([await photo(101), await photo(102)]);
    await expect(page.getByRole('heading', { name: '2 recipes in your 2 photos' })).toBeVisible();
    const save = page.getByRole('button', { name: /^Save/ });
    await expect(save).toBeDisabled();
    await page.getByRole('group', { name: 'cream' }).getByRole('button', { name: '¼ cup' }).click();
    await expect(save).toHaveText('Save 2 recipes');

    const loaf = page.getByRole('region', { name: 'Bread' });
    await expect(loaf).toContainText('Photos 1 and 2 · 1 ingredient, 2 steps');
    await loaf.getByRole('button', { name: 'View' }).click();
    await loaf.getByRole('button', { name: 'Split into two recipes' }).click();
    await expect(save).toBeDisabled();
    await page.getByRole('checkbox', { name: 'Save A recipe without a name' }).uncheck();
    await loaf.getByRole('button', { name: 'Edit' }).click();
    await loaf.getByLabel('Name').fill('Rye bread');
    await loaf.getByLabel('Ingredients, one on each line').fill('3 cups rye flour\n1 tsp salt');
    await loaf.getByRole('button', { name: 'Done' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await save.click();
    await expect(page.getByText('Saved 2 recipes')).toBeVisible();
    await page.getByRole('link', { name: /Tomato soup/ }).click();
    await expect(page.getByText('¼ cup')).toBeVisible();
    const { recipes: all } = await library(page.request);
    expect(all.map((r) => r.title).sort()).toEqual(['Rye bread', 'Tomato soup']);
  });

  test('takes photos dropped on the list, and says which couldn’t be read', async ({ page }) => {
    await readAs(page, { 101: [bread], 102: [back], 103: 'That photo couldn’t be read.' });
    const files = await Promise.all([photo(102, 'IMG_10.png'), photo(103, 'IMG_11.png'), photo(101, 'IMG_9.png')]);
    const data = await page.evaluateHandle((all) => {
      const transfer = new DataTransfer();
      for (const f of all) transfer.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: 'image/png' }));
      return transfer;
    }, files.map((f) => ({ name: f.name, data: f.buffer.toString('base64') })));
    await page.dispatchEvent('body', 'dragenter', { dataTransfer: data });
    await expect(page.getByText('Drop to add 3 photos')).toBeVisible();
    await page.dispatchEvent('body', 'drop', { dataTransfer: data });
    await expect(page.getByText('Drop to add')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Bread' })).toContainText('Photos 1 and 2');
    await expect(page.getByText('Photo 3: That photo couldn’t be read.')).toBeVisible();

    // They wait while the person looks at something else, until they are left out.
    await page.getByRole('link', { name: 'All recipes' }).click();
    await page.getByRole('link', { name: 'See them' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await page.getByRole('group', { name: 'Discard these recipes?' }).getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByText('No recipes yet')).toBeVisible();
    await expect(page.getByText('to approve')).toHaveCount(0);
  });

  test('drags a step with a held finger without highlighting any text @phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Needs a touch screen');
    await page.goto('/recipes/new');
    await page.getByLabel('Step 1', { exact: true }).fill('Cook the rice.');
    for (const [n, text] of [[2, 'Warm the beans.'], [3, 'Serve together.']] as const) {
      await page.getByRole('button', { name: 'Add step or note' }).click();
      await page.getByLabel(`Step ${n}`, { exact: true }).fill(text);
    }
    const handles = page.locator('.step-row .handle');
    await handles.nth(0).evaluate((x) => x.scrollIntoView({ block: 'center' }));
    const [a, b] = [(await handles.nth(0).boundingBox())!, (await handles.nth(1).boundingBox())!];
    const finger = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) =>
      finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: a.x + a.width / 2, y }] });
    const held = () => page.evaluate(() => {
      const probe = document.querySelector('.step-row')!;
      return { text: String(getSelection()), select: getComputedStyle(probe).userSelect };
    });
    // Whether the page let the phone treat the touch as its own, which is what starts a highlight.
    await page.evaluate(() => addEventListener('touchstart', (e) => { document.title = `stopped ${e.defaultPrevented}`; }));
    await touch('touchStart', a.y + a.height / 2);
    await page.waitForTimeout(800); // Long enough for a phone to call it a long press.
    await touch('touchMove', b.y + b.height / 2 + 6);
    expect(await held()).toEqual({ text: '', select: 'none' });
    await expect(page).toHaveTitle('stopped true');
    await touch('touchEnd');
    await expect(page.locator('.step-row').first()).toContainText('Warm the beans.');
    expect((await held()).select).toBe('auto'); // Text can be highlighted again afterwards.
  });

  test('imports, cooks and finishes a recipe @phone', async ({ page }) => {
    await importing(page, '/moved');
    await expect(page.getByRole('heading', { name: 'Coconut chickpea curry' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'One Pan Plenty' })).toHaveAttribute('href', `${SITE}/moved`);
    const sections = page.getByRole('region', { name: 'Ingredients' }).getByRole('heading');
    await expect(sections).toHaveText(['For the rice', 'For the curry']);
    // Pictures are saved, but only shown to those who ask for them.
    await expect(page.locator('main img')).toHaveCount(0);
    await showPictures(page);
    await page.reload();
    await expect(page.getByRole('img', { name: 'Coconut chickpea curry' })).toHaveJSProperty('naturalWidth', 800);
    await expect(page.getByText('At the same time')).toBeVisible();
    // Storage isn't a step, and neither is "Enjoy!".
    await expect(page.getByText('Storage')).toBeVisible();
    await expect(page.getByText('Enjoy!')).toHaveCount(0);
    // Nothing but the recipe on this page.
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByLabel('Search recipes')).toHaveCount(0);

    await expect(page.getByText('1½ cups')).toBeVisible();
    await page.getByRole('button', { name: 'More servings' }).click();
    await expect(page.getByText('Serves 5')).toBeVisible();
    await expect(page.getByText('1¾ cups')).toBeVisible();
    await expect(page.getByText('2 cups')).toBeVisible();

    await page.clock.install();
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await expect(page.getByText(/^After step/)).toHaveCount(0);
    // Every step has the amounts its sentence leaves out, for the chosen servings.
    await expect(page.locator('.cook .step-text')).toHaveText([/^Cover 1¾ cups rice with water/, /fry 1¼ onions in 1¼ tbsp coconut oil/, /^Stir in 2½ tbsp curry powder and 2 cups coconut milk/, /^Squeeze in 1¼ limes and serve over the rice/]);
    await page.getByRole('button', { name: 'Start timer' }).click();
    await expect(page.getByText('18 min left')).toBeVisible();
    // The time is only in the sentence, where it starts a timer for work you stand over.
    await expect(page.getByText('hands-off')).toHaveCount(0);
    await page.getByRole('button', { name: 'Start a timer for 8 minutes' }).click();
    await expect(page.getByText('Step 2: 8 min')).toBeVisible();
    await page.getByRole('button', { name: '8 min left, stop timer' }).click();
    await expect(page.getByText('Step 2: 8 min')).toHaveCount(0);
    await page.getByRole('button', { name: /fry 1¼ onions/ }).click();
    await page.clock.fastForward('10:00');
    await expect(page.getByText('8 min left')).toBeVisible();
    await page.reload();
    await expect(page.getByText('1 of 4 done')).toBeVisible();
    await page.clock.fastForward('09:00');
    await expect(page.getByRole('button', { name: 'Time’s up' })).toBeVisible();

    await page.getByRole('link', { name: 'All recipes' }).click();
    await expect(page.getByText('Time’s up', { exact: true }).filter({ visible: true })).toBeVisible();
    await page.getByRole('link', { name: /Coconut chickpea curry/ }).filter({ visible: true }).first().click();
    for (const step of [/Cover 1½ cups rice/, /Stir in 2 tbsp curry/, /Squeeze/]) await page.getByRole('button', { name: step }).click();
    await expect(page.getByText('All steps done')).toBeVisible();
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByRole('button', { name: 'Start cooking' })).toBeVisible();
  });

  for (const theme of ['panels', 'sketchbook']) test(`keeps every step in place while cooking in ${theme} @phone`, async ({ page }) => {
    await page.request.put('/api/settings', { data: { theme } });
    const text = 'Simmer the rice and onion in the coconut milk until it is thick, stirring now and then';
    const step = (key: number, more: object = {}) => ({ key, text: `${key}. ${text}`, minutes: 0, handsOff: false, starts: 'after', picture: '', ...more });
    const response = await add(page, {
      title: 'Long one', category: '', minutes: 0, serves: 2, source: '', link: '', picture: '',
      ingredients: [{ amount: 1, unit: 'cup', name: 'rice' }, { amount: 1, unit: '', name: 'onion' }, { amount: 400, unit: 'ml', name: 'coconut milk' }],
      steps: [step(1, { minutes: 20, handsOff: true }), step(2, { minutes: 5, starts: 'with' }), step(3), step(4, { minutes: 10, handsOff: true }), step(5, { minutes: 5, text: `5. ${text}, about 5 minutes, and then keep it warm until everyone is ready to eat` }), step(6), step(7)],
    });
    const { id } = (await response.json()) as { id: string };
    await page.goto(`/recipes/${id}`);
    await page.clock.install();
    await page.getByRole('button', { name: 'Start cooking' }).click();
    const steps = page.locator('.cook .step-check');
    await expect(steps).toHaveCount(7);
    const places = () => steps.evaluateAll((all) => all.map((el) => { const { x, y } = el.getBoundingClientRect(); return [x + scrollX, y + scrollY].map(Math.round); }));
    const before = await places();
    // One column, apart from the two steps that happen at the same time.
    const rows = before.map(([, y]) => y);
    expect([...rows].sort((a, b) => a - b)).toEqual(rows);
    expect(new Set(before.filter((_, i) => i !== 1).map(([x]) => x)).size).toBe(1);
    // The ingredients scroll away with everything else.
    const ingredients = page.getByRole('region', { name: 'Ingredients' });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const top = (await ingredients.boundingBox())!.y;
    await page.evaluate(() => scrollTo({ top: 30, behavior: 'instant' }));
    expect(await page.evaluate(() => scrollY)).toBe(30);
    expect((await ingredients.boundingBox())!.y).toBeCloseTo(top - 30, 0);
    await page.getByRole('button', { name: 'Start 20 min timer' }).click();
    await expect(page.getByText('20 min left')).toBeVisible();
    expect(await places()).toEqual(before);
    await page.clock.fastForward('21:00');
    await expect(page.getByRole('button', { name: 'Time’s up' })).toBeVisible();
    expect(await places()).toEqual(before);
    await page.getByRole('button', { name: 'Start a timer for 5 minutes' }).click();
    await expect(page.getByRole('button', { name: '5 min left, stop timer' })).toBeVisible();
    expect(await places()).toEqual(before);
    for (let i = 0; i < 7; i++) {
      await steps.nth(i).click();
      await expect(steps.nth(i)).toHaveAttribute('aria-pressed', 'true');
      expect(await places(), `after step ${i + 1}`).toEqual(before);
    }
  });

  for (const theme of ['panels', 'sketchbook']) test(`follows the steps while cooking in ${theme} @phone`, async ({ page }) => {
    await page.request.put('/api/settings', { data: { theme } });
    const response = await add(page, {
      title: 'Many ingredients', category: '', minutes: 0, serves: 2, source: '', link: '', picture: '',
      ingredients: Array.from({ length: 25 }, (_, i) => ({ amount: null, unit: '', name: `rice number ${i + 1}` })),
      steps: Array.from({ length: 25 }, (_, i) => ({ key: i + 1, text: `Stir the pot, round ${i + 1}`, minutes: 0, handsOff: false, starts: i === 1 ? 'with' : 'after', picture: '' })),
      notes: [{ kind: 'ahead', text: 'Wash the rice the day before', after: null }],
    });
    const { id } = (await response.json()) as { id: string };
    await page.goto(`/recipes/${id}`);
    await page.getByRole('button', { name: 'Start cooking' }).click();
    const first = page.getByRole('button', { name: 'Stir the pot, round 1', exact: true });
    await expect(first).toBeFocused();
    // At the top of the screen, below the words that say two steps go together.
    const label = page.getByText('At the same time');
    await expect(label).toBeInViewport({ ratio: 1 });
    expect((await label.boundingBox())!.y).toBeLessThan(40);
    expect((await first.boundingBox())!.y).toBeLessThan(120);

    // Each tick goes on to the next step, which glides to where the ticked one was. Taking one away stays put.
    const step = (n: number) => page.getByRole('button', { name: `Stir the pot, round ${n}`, exact: true });
    const seenAt = async (n: number) => Math.round((await step(n).boundingBox())!.y);
    await first.click();
    await expect(step(2)).toBeFocused();
    await page.waitForTimeout(800); // Longer than any glide.
    const spot = await seenAt(2);
    expect(spot).toBeLessThan(page.viewportSize()!.height * 0.4);
    for (const n of [2, 3, 4]) {
      await step(n).click();
      await expect(step(n + 1)).toBeFocused();
      await expect.poll(async () => Math.abs((await seenAt(n + 1)) - spot)).toBeLessThanOrEqual(2);
    }
    // Ticking on without waiting for the page ends in the same place.
    for (const n of [5, 6, 7]) await step(n).evaluate((el: HTMLElement) => el.click());
    await expect.poll(async () => Math.abs((await seenAt(8)) - spot)).toBeLessThanOrEqual(2);
    await page.waitForTimeout(800);
    const place = await page.evaluate(() => scrollY);
    await step(4).evaluate((el: HTMLElement) => el.click());
    await expect(step(4)).toHaveAttribute('aria-pressed', 'false');
    await page.evaluate(() => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then))));
    expect(await page.evaluate(() => scrollY)).toBe(place);

    // Stopping goes back to the top of the recipe.
    await page.getByRole('button', { name: 'Stop cooking' }).click();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start cooking' })).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  for (const theme of ['panels', 'sketchbook']) test(`stops cooking from the list in ${theme} @phone`, async ({ page }) => {
    await page.request.put('/api/settings', { data: { theme } });
    for (const title of ['Braised mushrooms and tofu with soy ginger sauce', 'Cornbread']) {
      await add(page, {
        title, category: '', minutes: 0, serves: 2, source: '', link: '', picture: '', notes: [], ingredients: [],
        steps: [1, 2].map((key) => ({ key, text: `Stir, round ${key}`, minutes: 0, handsOff: false, starts: 'after', picture: '' })),
      });
    }
    await page.goto('/');
    const list = page.locator('.cooking');
    const cook = async (title: string, ticks: number) => {
      await page.locator('.recipe').getByRole('link', { name: title }).click();
      await page.getByRole('button', { name: 'Start cooking' }).click();
      for (let n = 1; n <= ticks; n += 1) await page.getByRole('button', { name: `Stir, round ${n}`, exact: true }).click();
      await page.getByRole('link', { name: 'All recipes' }).click();
      await expect(list.getByRole('link', { name: title })).toContainText(`${ticks} of 2 done`);
    };
    await cook('Braised', 1);
    await cook('Cornbread', 0);

    // Nothing ticked yet, so it stops at once, and the other one goes on.
    await list.getByRole('button', { name: 'Stop cooking Cornbread' }).click();
    await expect(list.getByRole('link')).toHaveCount(1);
    await expect(page).toHaveURL('/');

    // With progress it asks first, and everything still fits.
    const stop = list.getByRole('button', { name: 'Stop cooking Braised' });
    await stop.click();
    await expect(list.getByRole('group', { name: 'Lose your progress?' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await list.getByRole('button', { name: 'Cancel' }).click();
    await expect(list.getByRole('link')).toContainText('1 of 2 done');
    await stop.click();
    await list.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(list).toHaveCount(0);
    await expect(page).toHaveURL('/');

    // With every step done there is nothing to lose.
    await cook('Cornbread', 2);
    await list.getByRole('button', { name: 'Finish cooking Cornbread' }).click();
    await expect(list).toHaveCount(0);
  });

  test('says which ingredients no step names when cooking starts @phone', async ({ page }) => {
    const { id } = (await (await add(page, {
      title: 'Pasta', category: '', minutes: 0, serves: 2, source: '', link: '', picture: '', notes: [{ kind: 'tip', text: 'Finish with 1 tsp chili oil.', after: 20 }],
      ingredients: [{ amount: 8, unit: 'oz', name: 'elbows' }, { amount: 1, unit: 'tbsp', name: 'capers' }, { amount: 1, unit: 'tsp', name: 'chili oil' }],
      steps: Array.from({ length: 20 }, (_, i) => ({ key: i + 1, text: i ? `Stir, round ${i}` : 'Boil the pasta.', minutes: 0, handsOff: false, starts: 'after', picture: '' })),
    })).json()) as { id: string };
    await page.goto(`/recipes/${id}`);
    await expect(page.getByText('Boil the pasta.')).toBeVisible();
    await expect(page.getByText('Not named in a step')).toHaveCount(0);
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await expect(page.locator('.cook .step-text').first()).toHaveText(/^Boil ½ lb pasta/);
    await expect(page.locator('.notes', { hasText: 'Not named in a step' })).toHaveText(/1 tbsp capers$/);
    await expect(page.locator('.notes', { hasText: 'Not named in a step' })).toBeInViewport({ ratio: 0.9 });
    await expect(page.locator('.cook .step-text').first()).toBeInViewport();
  });

  test('splits a long page into sheets in Sketchbook, and cuts nothing in two @phone', async ({ page }) => {
    await page.request.put('/api/settings', { data: { theme: 'sketchbook' } });
    const response = await add(page, {
      title: 'Very long one', category: '', minutes: 0, serves: 2, source: '', link: '', picture: '',
      ingredients: Array.from({ length: 30 }, (_, i) => ({ amount: i + 1, unit: 'cup', name: `rice number ${i + 1}`, section: i < 15 ? 'First' : 'Second' })),
      steps: Array.from({ length: 30 }, (_, i) => ({ key: i + 1, text: `Stir the rice and onion into the pot, round ${i + 1}`, minutes: 0, handsOff: false, starts: 'after', picture: '' })),
      notes: [{ kind: 'storage', text: 'Two days in the fridge', after: 30 }],
    });
    const { id } = (await response.json()) as { id: string };
    await page.goto(`/recipes/${id}`);
    const sheets = page.locator('.sheet');
    const cut = () => page.evaluate(() => {
      const sheets = [...document.querySelectorAll('.sheet')].map((s) => s.getBoundingClientRect());
      return [...document.querySelectorAll('.ingredient, .step, .part h2, .notes p')]
        .map((el) => el.getBoundingClientRect())
        .filter((box) => !sheets.some((s) => box.top >= s.top && box.bottom <= s.bottom)).length;
    });
    await expect(page.locator('.step')).toHaveCount(30);
    await expect.poll(() => sheets.count()).toBeGreaterThan(1);
    expect(await cut()).toBe(0);
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await expect(page.locator('.cook')).toHaveCount(30);
    expect(await cut()).toBe(0);
    // Typing would be a mess if lines jumped between sheets.
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
    await expect(sheets).toHaveCount(0);
    await page.request.put('/api/settings', { data: { theme: 'panels' } });
    await page.goto(`/recipes/${id}`);
    await expect(page.locator('.step')).toHaveCount(30);
    await expect(sheets).toHaveCount(0);
  });

  test('imports a pasted link at once, showing progress, without duplicates', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate((text) => navigator.clipboard.writeText(text), `${SITE}/curry`);
    await page.getByLabel('Search recipes').focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(page.getByRole('progressbar')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Coconut chickpea curry' })).toBeVisible();
    await expect(page.getByText('Undo')).toHaveCount(0);
    await page.goto('/');
    await importing(page, '/curry');
    await expect(page.getByText('You already have this one')).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('link', { name: /Coconut/ })).toHaveCount(1);
  });

  test('shows an imported recipe before its pictures, and keeps their place @phone', async ({ page }) => {
    await showPictures(page);
    await page.reload();
    let here = false;
    await page.route('**/api/pictures/*', (route) => (here ? route.continue() : route.fulfill({ status: 404 })));
    await importing(page, '/curry');
    const pictures = [page.getByRole('img', { name: 'Coconut chickpea curry' }), page.getByRole('img', { name: 'Step 2' })];
    const places = () => Promise.all(pictures.map((p) => p.boundingBox()));
    for (const p of pictures) {
      await p.scrollIntoViewIfNeeded();
      await expect(p).toHaveJSProperty('naturalWidth', 1);
    }
    const before = await places();
    here = true;
    for (const p of pictures) await expect(p).toHaveJSProperty('naturalWidth', 800);
    expect(await places()).toEqual(before);
  });

  test('saves a recipe while its picture is still on its way, and says if that fails @phone', async ({ page }) => {
    await showPictures(page);
    await page.reload();
    const photo = await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#446' } }).png().toBuffer();
    const write = async (title: string) => {
      let answer = (_: boolean) => {};
      const works = new Promise<boolean>((done) => { answer = done; });
      await page.route('**/api/pictures?name=*', async (route) => ((await works) ? route.continue() : route.fulfill({ status: 422, json: { error: 'That file isn’t a picture this app can read.' } })), { times: 1 });
      await page.goto('/recipes/new');
      await page.getByLabel('Name').fill(title);
      await page.locator('.picture-row input[type=file]').setInputFiles({ name: 'tart.png', mimeType: 'image/png', buffer: photo });
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await expect(page.getByRole('img', { name: title })).toHaveJSProperty('naturalWidth', 1000);
      return answer;
    };
    const first = await write('Tart');
    const sent = page.waitForResponse((r) => r.url().includes('/api/pictures?name='));
    first(true);
    expect((await sent).status()).toBe(201);
    await page.reload();
    await expect(page.getByRole('img', { name: 'Tart' })).toHaveJSProperty('naturalWidth', 1000);

    const second = await write('Pie');
    second(false);
    await expect(page.getByText('A picture of Pie wasn’t saved.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Pie' })).toHaveCount(0);
  });

  test('opens, saves and deletes at once without the server, and catches up later @phone', async ({ page, context }) => {
    const made = async (title: string) => (await (await add(page, { title, steps: [{ key: 1, text: `Cook the ${title}.` }], ingredients: [] })).json()) as { id: string };
    const [chili, stew] = [await made('Chili'), await made('Stew')];
    const copies = page.waitForResponse((r) => r.url().endsWith('/api/recipes/some'));
    await page.reload();
    await copies;
    await expect(page.getByRole('link', { name: 'Chili' })).toBeVisible();

    await context.setOffline(true);
    await page.getByRole('link', { name: 'Chili' }).click();
    await expect(page.getByText('Cook the Chili.')).toBeVisible();
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByLabel('Name').fill('Better chili');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Better chili' })).toBeVisible();
    await expect(page.getByText('No connection. Your changes are kept')).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel('Name')).toHaveValue('Better chili');
    await page.goto(`${page.url().split('/recipes')[0]}/`).catch(() => {}); // The browser can't load anything itself.
    await context.setOffline(false);
    // Closed before it was sent, and still sent the next time.
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Better chili' })).toBeVisible();
    await expect.poll(async () => (await library(page.request)).recipes.map((r) => r.title).sort()).toEqual(['Better chili', 'Stew']);

    await context.setOffline(true);
    await page.getByRole('link', { name: 'Stew' }).click();
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await page.getByRole('group', { name: 'Delete this recipe?' }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('link', { name: 'Better chili' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Stew' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Settings' }).click();
    await openSection(page, 'Account');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('Some changes aren’t saved yet')).toBeVisible();
    await context.setOffline(false);
    await expect.poll(async () => (await library(page.request)).recipes.map((r) => r.id)).toEqual([chili.id]);
    expect(stew.id).not.toBe(chili.id);
  });

  test('shows what another device changed, but not over what is being typed', async ({ page }) => {
    const { id } = (await (await add(page, { title: 'Chili', steps: [], ingredients: [] })).json()) as { id: string };
    await page.goto(`/recipes/${id}/edit`);
    const name = page.getByLabel('Name');
    const elsewhere = async (title: string) => {
      await page.request.put(`/api/recipes/${id}`, { data: { title, steps: [], ingredients: [] } });
      const copies = page.waitForResponse((r) => r.url().endsWith('/api/recipes/some'));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await copies;
    };
    await expect(name).toHaveValue('Chili');
    await elsewhere('Chili with beans');
    await expect(name).toHaveValue('Chili with beans');
    await name.fill('Mine');
    await elsewhere('Chili without beans');
    await page.getByLabel('Category').fill('Dinner');
    await expect(name).toHaveValue('Mine');
  });

  test('keeps importing while other pages are open, and says when it is done @phone', async ({ page }) => {
    await add(page, { title: 'Chili', steps: [], ingredients: [] });
    await page.reload();
    const start = async (path: string) => {
      let finish = () => {};
      const held = new Promise<void>((done) => { finish = done; });
      await page.route('**/api/import', async (route) => {
        const response = await route.fetch();
        await held;
        await route.fulfill({ response });
      }, { times: 1 });
      await importing(page, path);
      await expect(page.getByRole('progressbar')).toBeVisible();
      return finish;
    };
    const finish = await start('/curry');
    await page.getByLabel('Search recipes').fill('chi');
    await page.getByRole('link', { name: 'Chili' }).click();
    const working = page.getByRole('link', { name: /^Adding from/ });
    await expect(working).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(working).toBeVisible();
    finish();
    await expect(page.getByText('Added Coconut chickpea curry')).toBeVisible();
    await expect(page.getByLabel('Name')).toHaveValue('Chili'); // Still where they were.
    await expect(working).toHaveCount(0);
    await page.getByRole('status').getByRole('link', { name: 'Open' }).click();
    await expect(page.getByRole('heading', { name: 'Coconut chickpea curry' })).toBeVisible();

    await page.getByRole('link', { name: 'All recipes' }).click();
    const fail = await start('/news');
    await page.getByRole('link', { name: /^Grocery list/ }).click();
    await expect(working).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    fail();
    await page.getByRole('link', { name: 'See why' }).click();
    await expect(page.getByText('Couldn’t find a recipe')).toBeVisible();
  });

  test('goes back to where you were in the list', async ({ page }) => {
    for (let i = 0; i < 40; i += 1) await add(page, { title: `Recipe ${String(i).padStart(2, '0')}`, steps: [], ingredients: [] });
    await page.reload();
    await page.getByRole('link', { name: 'Recipe 39' }).scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(200);
    await page.getByRole('link', { name: 'Recipe 39' }).click();
    await expect(page.getByRole('heading', { name: 'Recipe 39' })).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.goBack();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
  });

  test('adds a recipe from a link in the Add recipe menu @phone', async ({ page }) => {
    await page.getByRole('button', { name: 'Add recipe' }).click();
    const menu = page.getByRole('group', { name: 'Add recipe' });
    await menu.getByRole('button', { name: 'From a link' }).click();
    await menu.getByLabel('Link to the recipe').fill('curry');
    await page.keyboard.press('Enter');
    await expect(menu.getByText('doesn’t look like a web address')).toBeVisible();
    await menu.getByLabel('Link to the recipe').fill(`${SITE}/curry`);
    await menu.getByRole('button', { name: 'Add' }).click();
    await expect(page.getByRole('heading', { name: 'Coconut chickpea curry' })).toBeVisible();
  });

  test('says why an import failed and offers to type it in', async ({ page }) => {
    await add(page, { title: 'Chili', steps: [], ingredients: [] });
    await page.reload();
    await importing(page, '/blocked');
    await expect(page.getByText('doesn’t let apps read its pages')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Chili' })).toBeVisible();
    await importing(page, '/news');
    await expect(page.getByText('Couldn’t find a recipe')).toBeVisible();
    await page.getByRole('link', { name: 'Type it in instead' }).click();
    await expect(page.getByLabel('Link (optional)')).toHaveValue(`${SITE}/news`);
  });

  test('writes, edits and deletes a recipe @phone', async ({ page }) => {
    await page.getByRole('button', { name: 'Add recipe' }).click();
    await page.getByRole('group', { name: 'Add recipe' }).getByRole('link', { name: 'Type it in' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Give it a name first.')).toBeVisible();
    // The form reaches both sides of the window, and scrolls away as one page.
    const form = (await page.locator('.editor').boundingBox())!;
    expect(form.x).toBeLessThanOrEqual(40);
    expect(form.width).toBe((await page.evaluate(() => document.body.clientWidth)) - 2 * form.x);
    await page.getByLabel('Name').fill('Rice and beans');
    await page.getByLabel('Category').fill('Lunch');
    await page.getByLabel('Source').fill('Grandma');
    const ingredients = page.getByLabel('Ingredient', { exact: true });
    await ingredients.fill('2 1/2 cups rice');
    await page.keyboard.press('Enter');
    await expect(ingredients.nth(1)).toBeFocused();
    await ingredients.nth(1).fill('beans');
    // Beans move into the section, so rice stays above it: the heading by keyboard, then by dragging.
    await page.getByRole('button', { name: 'Add section' }).click();
    await page.getByLabel('Section', { exact: true }).fill('Topping');
    const lines = () => page.locator('.ingredient-row input').evaluateAll((all) => all.map((x) => (x as HTMLInputElement).value));
    const heading = page.getByRole('button', { name: /^Move section heading/ });
    await heading.focus();
    await page.keyboard.press('ArrowUp');
    await expect.poll(lines).toEqual(['2 1/2 cups rice', 'Topping', 'beans']);
    await expect(heading).toBeFocused();
    const drag = async (from: Locator, to: Locator, past: number) => {
      await from.scrollIntoViewIfNeeded();
      // The lines may still be gliding to their places after the last move.
      await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.timeline === document.timeline).map((x) => x.finished.catch(() => {}))));
      const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2, b.y + b.height / 2 + past, { steps: 4 });
      await page.mouse.up();
    };
    const handles = page.getByRole('button', { name: /^Move (ingredient|section)/ });
    await drag(handles.nth(0), handles.nth(2), 6);
    await expect.poll(lines).toEqual(['Topping', 'beans', '2 1/2 cups rice']);
    await drag(handles.nth(2), handles.nth(0), -6);
    await expect.poll(lines).toEqual(['2 1/2 cups rice', 'Topping', 'beans']);
    await page.getByLabel('Step 1', { exact: true }).fill('Cook the rice.');
    await page.getByRole('button', { name: 'Add step or note' }).click();
    // Only the open step shows its settings.
    await expect(page.getByRole('group', { name: 'What this line is' })).toHaveCount(1);
    await page.getByLabel('Step 2', { exact: true }).fill('Warm the beans.');
    // Clicking a menu and then away leaves no outline; reaching it by keyboard shows one.
    const starts = page.getByLabel('When step 2 starts');
    await starts.click();
    await page.keyboard.press('Escape');
    await expect(starts).toHaveCSS('outline-style', 'none');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(starts).toBeFocused();
    await expect(starts).toHaveCSS('outline-style', 'solid');
    await page.getByLabel('When step 2 starts').selectOption({ label: 'Same time as step 1' });
    const photo = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#446' } }).png().toBuffer();
    const sent = page.waitForResponse((r) => r.url().includes('/api/pictures?name='));
    await page.locator('.step-fields input[type=file]').setInputFiles({ name: 'beans.png', mimeType: 'image/png', buffer: photo });
    await expect(page.locator('.step-fields img')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Save stays in view.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Rice and beans' })).toBeVisible();
    await expect(page.getByText('At the same time')).toBeVisible();
    await expect(page.getByText('Grandma')).toBeVisible();
    await expect(page.getByText('2½ cups')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Ingredients' })).toHaveText(/rice.*Topping.*beans/s);
    await showPictures(page);
    await sent;
    await page.reload();
    await expect(page.getByRole('img', { name: 'Step 2' })).toHaveJSProperty('naturalWidth', 1200);

    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByLabel('Source').fill('Family');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Family')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Family')).toBeVisible();

    const picture = await page.getByRole('img', { name: 'Step 2' }).getAttribute('src');
    expect((await page.request.get(picture!)).status()).toBe(200);
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    const sure = page.getByRole('group', { name: 'Delete this recipe?' });
    await sure.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await sure.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No recipes yet')).toBeVisible();
    await expect.poll(async () => (await page.request.get(picture!)).status()).toBe(404);
  });

  test('shows tips, make-ahead and storage where they are needed, and changes a line from one to another @phone', async ({ page }) => {
    const step = (key: number, text: string, more: object = {}) => ({ key, text, minutes: 0, handsOff: false, starts: 'after', picture: '', ...more });
    const response = await add(page, {
      title: 'Mini cheesecakes', category: 'Dessert', serves: 12, minutes: 0, source: '', link: '', picture: '', ingredients: [],
      steps: [step(1, 'Bake the crusts.', { minutes: 5, handsOff: true }), step(2, 'They sink a little as they cool.'), step(3, 'Chill the cakes.', { minutes: 120, handsOff: true })],
      notes: [
        { kind: 'ahead', text: 'Pipe the cream up to a day ahead.', after: 3 },
        { kind: 'tip', text: 'A 1M tip makes the swirl.', after: 3 },
        { kind: 'storage', text: 'Keeps 5 days in the fridge.', after: 3 },
      ],
    });
    const { id } = (await response.json()) as { id: string };
    await page.goto(`/recipes/${id}`);
    const steps = page.getByRole('region', { name: 'Steps' });
    const inOrder = async (...texts: string[]) => {
      await expect(steps).toBeVisible();
      const all = await steps.innerText();
      const places = texts.map((t) => all.indexOf(t));
      expect(places, all).not.toContain(-1);
      expect(places).toEqual([...places].sort((a, b) => a - b));
    };
    await inOrder('Pipe the cream', 'Bake the crusts', 'They sink', 'Chill the cakes', '1M tip', 'Keeps 5 days');

    // The line that isn't really a step becomes a tip.
    await page.getByRole('link', { name: 'Edit' }).click();
    const kinds = page.getByRole('group', { name: 'What this line is' });
    await page.getByRole('button', { name: /^Edit step 2: They sink/ }).click();
    await kinds.getByRole('button', { name: 'Tip' }).click();
    await expect(page.getByRole('button', { name: 'Edit step 2: Chill the cakes.' })).toContainText('2 hr · hands-off');
    await page.getByRole('button', { name: 'Add step or note' }).click();
    await kinds.getByRole('button', { name: 'Storage' }).click();
    await page.getByLabel('Storage', { exact: true }).fill('Or freeze them.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(page.getByText('Or freeze them.')).toBeVisible();
    await inOrder('Pipe the cream', 'Bake the crusts', 'Tip They sink', 'Chill the cakes', '1M tip', 'Keeps 5 days', 'Or freeze');
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await expect(page.getByText('0 of 2 done')).toBeVisible();
    await inOrder('Pipe the cream', 'Bake the crusts', 'They sink', 'Chill the cakes', 'Keeps 5 days');
    const place = async () => (await steps.boundingBox())!.height;
    const before = await place();
    await page.getByRole('button', { name: /Bake the crusts/ }).click();
    await expect(page.getByText('1 of 2 done')).toBeVisible();
    expect(await place()).toBe(before);
  });

  test('has the amounts in tips follow the servings', async ({ page }) => {
    const response = await add(page, {
      title: 'Beef and tomatoes', category: '', serves: 1, minutes: 0, source: '', link: '', picture: '',
      ingredients: [{ amount: 1.5, unit: 'tsp', name: 'corn starch' }],
      steps: [{ key: 1, text: 'Pour in the slurry.', minutes: 0, handsOff: false, starts: 'after', picture: '' }],
      notes: [{ kind: 'tip', text: 'Make the slurry with 1½ tsp corn starch.', after: 1 }],
    });
    await page.goto(`/recipes/${((await response.json()) as { id: string }).id}`);
    await expect(page.getByText('Make the slurry with 1½ tsp corn starch.')).toBeVisible();
    await page.getByRole('button', { name: 'More servings' }).click();
    await expect(page.getByText(/Make the slurry with (3 tsp|1 tbsp) corn starch\./)).toBeVisible();
  });

  test('filters, searches, sorts, and keeps the view after opening a recipe', async ({ page }) => {
    const base = { ingredients: [], steps: [] };
    await add(page, { ...base, title: 'Pancakes', category: 'Breakfast', minutes: 25, source: 'Family', ingredients: [{ amount: 1, unit: '', name: 'egg' }] });
    await add(page, { ...base, title: 'Chili', category: 'Dinner', minutes: 60, source: 'Family' });
    await add(page, { ...base, title: 'Shakshuka', category: 'Breakfast', minutes: 35, source: 'Blog', ingredients: [{ amount: 4, unit: '', name: 'eggs, large' }] });
    await page.reload();
    const names = () => page.locator('main .recipe a').allInnerTexts();
    const list = page.locator('main .recipe');
    await expect(list).toHaveCount(3);
    expect(await names()).toEqual(['Chili', 'Pancakes', 'Shakshuka']);
    await page.getByRole('button', { name: 'Sort by time' }).click();
    await page.getByRole('button', { name: 'Sort by time' }).click();
    expect(await names()).toEqual(['Chili', 'Shakshuka', 'Pancakes']);
    const field = page.getByLabel('Search recipes');
    const tag = (name: string) => page.getByRole('button', { name: `Remove filter ${name}` });
    // The field finishes a category, and Enter makes it a tag.
    await field.fill('bre');
    await expect(page.locator('.guess')).toHaveText('akfastCategory');
    await field.press('Enter');
    await expect(tag('Breakfast')).toBeVisible();
    await expect(field).toHaveValue('');
    await expect(list).toHaveCount(2);
    // The start of a time counts while it is typed. Only the filter is taken, not the other words.
    await field.fill('egg 30');
    await expect(list).toHaveCount(1);
    await field.press('Tab');
    await expect(tag('30 min or less')).toBeVisible();
    await expect(field).toHaveValue('egg ');
    await expect(field).toBeFocused();
    await field.fill('');
    await field.press('Backspace');
    await expect(tag('30 min or less')).toHaveCount(0);
    await tag('Breakfast').click();
    await expect(list).toHaveCount(3);

    await field.fill('egg');
    await expect(page.getByText('2 of 3')).toBeVisible();
    await field.fill('egg 30');
    await field.press('Tab');
    await expect(list).toHaveCount(1);
    await field.fill('egg');
    await list.click();
    await expect(page.getByRole('heading', { name: 'Pancakes' })).toBeVisible();
    await page.getByRole('link', { name: 'All recipes' }).click();
    await expect(list).toHaveCount(1);
    await expect(page.getByLabel('Search recipes')).toHaveValue('egg');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(list).toHaveCount(3);
  });

  test('opens a recipe from anywhere on its row @phone', async ({ page }) => {
    await add(page, { title: 'Pancakes', category: 'Breakfast', minutes: 25, source: 'Family', ingredients: [], steps: [] });
    await page.reload();
    for (const column of ['title', 'category', 'source', 'minutes']) {
      const cell = page.locator(`main .recipe .col-${column}`);
      await expect(page.locator('main .recipe')).toBeVisible();
      if (!(await cell.isVisible())) continue; // Phones have no room for the category.
      const box = (await cell.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByRole('heading', { name: 'Pancakes' })).toBeVisible();
      await page.getByRole('link', { name: 'All recipes' }).click();
    }
  });

  test('takes a filter with a tap @phone', async ({ page }) => {
    for (const [title, category] of [['Minestrone', 'Soup'], ['Chili', 'Dinner']]) await add(page, { title, category, minutes: 45, source: 'Family', ingredients: [], steps: [] });
    await page.reload();
    const field = page.getByLabel('Search recipes');
    await field.fill('so');
    await page.locator('.guess').click();
    await expect(page.getByRole('button', { name: 'Remove filter Soup' })).toBeVisible();
    await expect(page.locator('main .recipe')).toHaveCount(1);
    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();
  });

  test('shows American measurements until the setting says otherwise @phone', async ({ page }) => {
    const response = await add(page, { title: 'Stew', serves: 4, steps: [], ingredients: [{ amount: 200, unit: 'g', name: 'flour' }, { amount: 500, unit: 'g', name: 'beef' }] });
    const { id } = (await response.json()) as { id: string };
    await page.goto(`/recipes/${id}`);
    await expect(page.getByText('1⅔ cups')).toBeVisible();
    await expect(page.getByText('1⅛ lb')).toBeVisible();
    await page.getByRole('link', { name: 'All recipes' }).click();
    await page.getByRole('link', { name: 'Settings' }).click();
    await openSection(page, 'Recipes');
    await expect(page.getByLabel('American')).toBeChecked();
    const saved = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await page.getByLabel('International').check();
    await saved;
    await openSection(page, 'Appearance');
    const pictures = page.getByRole('switch', { name: 'Show pictures' });
    await expect(pictures).not.toBeChecked();
    const savedToo = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await pictures.check();
    expect(await (await savedToo).json()).toEqual({ measurements: 'international', pictures: true, theme: 'panels' });
    // Another device, which has nothing kept in its browser, gets the same setting.
    await page.evaluate(() => localStorage.clear());
    await page.goto(`/recipes/${id}`);
    await expect(page.getByText('200 g')).toBeVisible();
    await page.request.put('/api/settings', { data: { measurements: 'american' } });
    // The recipe itself never changed.
    expect((await (await page.request.get(`/api/recipes/${id}`)).json()).ingredients[0]).toEqual({ amount: 200, unit: 'g', name: 'flour' });
  });

  test('changes the whole app to the theme someone picks @phone', async ({ page }) => {
    const { id } = (await (await add(page, { title: 'Rolls', serves: 2, steps: [], ingredients: [{ amount: 3, unit: 'cup', name: 'flour' }, { amount: null, unit: '', name: 'salt' }] })).json()) as { id: string };
    const worn = page.locator('html');
    await page.getByRole('link', { name: 'Settings' }).click();
    await openSection(page, 'Appearance');
    await expect(page.getByLabel('Panels')).toBeChecked();
    const saved = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await page.getByLabel('Sketchbook').check();
    await expect(worn).toHaveAttribute('data-theme', 'sketchbook');
    expect((await (await saved).json()).theme).toBe('sketchbook');
    await page.goto(`/recipes/${id}`);
    await expect(page.locator('.ingredient s')).toHaveCount(0);
    await page.getByRole('button', { name: 'More servings' }).click();
    await expect(page.locator('.ingredient s')).toHaveText(['3 cups']);
    await expect(page.locator('.ingredient ins')).toHaveText(['4 1/2 cups']);
    // It is there before the app itself has started, and on a device that never had it.
    await page.route('**/*.js', (r) => r.abort());
    await page.reload();
    await expect(worn).toHaveAttribute('data-theme', 'sketchbook');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#e2c4c0');
    // A theme that has since been removed gives way to Panels.
    await page.evaluate(() => localStorage.setItem('scrumptious.settings', JSON.stringify({ measurements: 'american', pictures: false, theme: 'notebook' })));
    await page.reload();
    await expect(worn).toHaveAttribute('data-theme', 'panels');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#e9eff7');
    await page.unroute('**/*.js');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await expect(worn).toHaveAttribute('data-theme', 'sketchbook');
  });

  test('turns dark and light with the device in Panels, and never in Sketchbook @phone', async ({ page }) => {
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const around = page.locator('meta[name="theme-color"]').first();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(ground).toBe('rgb(16, 22, 31)');
    await expect(around).toHaveAttribute('content', '#10161f');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(ground).toBe('rgb(233, 239, 247)');
    await expect(around).toHaveAttribute('content', '#e9eff7');
    // The sign-in page too, on a device that has no settings yet.
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await page.goto('/login');
    expect(await ground()).toBe('rgb(16, 22, 31)');
    await expect(around).toHaveAttribute('content', '#10161f');

    await page.request.post('/api/login', { data: { name: 'Ben', password: 'correct horse' } });
    await page.request.put('/api/settings', { data: { theme: 'sketchbook' } });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sketchbook');
    await expect(around).toHaveAttribute('content', '#e2c4c0');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('normal');
  });

  test('works from a home screen: fills the screen, keeps the theme around it, and catches up when reopened @phone', async ({ page }) => {
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ name: 'Scrumptious', display: 'standalone', start_url: '/' });
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest\.webmanifest/);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
    await page.request.put('/api/settings', { data: { theme: 'sketchbook' } });
    await page.reload();
    const around = page.locator('meta[name="theme-color"]');
    await expect(around).toHaveAttribute('content', '#e2c4c0');
    await add(page, { title: 'Added on the computer', steps: [], ingredients: [] });
    await expect(page.getByText('No recipes yet')).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.getByRole('link', { name: 'Added on the computer' }).click();
    await expect(page.getByRole('heading', { name: 'Added on the computer' })).toBeVisible();
    await expect(around).toHaveAttribute('content', '#e2c4c0');
  });

  test('shows the photo in Sketchbook until it is drawn', async ({ page }) => {
    const photo = await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#c43' } }).png().toBuffer();
    const { picture } = (await (await page.request.post('/api/pictures', { data: photo })).json()) as { picture: string };
    const { id } = (await (await add(page, { title: 'Tart', picture, steps: [], ingredients: [] })).json()) as { id: string };
    await page.request.put('/api/settings', { data: { theme: 'sketchbook', pictures: true } });
    await page.goto(`/recipes/${id}`);
    const shown = page.getByRole('img', { name: 'Tart' });
    await expect(shown).toHaveAttribute('src', `/api/pictures/${picture}?sketch=3`);
    await expect(shown).toHaveJSProperty('naturalWidth', 1000);
  });

  test('puts ingredients on the grocery list, adds them up, and checks them off, even without a connection @phone', async ({ page, context }) => {
    const ing = (amount: number, unit: string, name: string, prep = '') => ({ amount, unit, name, prep });
    const { id } = (await (await add(page, { title: 'Curry', serves: 4, ingredients: [ing(1, '', 'onion, diced'), ing(1, 'cup', 'rice'), ing(2, 'cup', 'water')], steps: [{ key: 1, text: 'Fry the onion.' }] })).json()) as { id: string };
    await add(page, { title: 'Chili', serves: 4, ingredients: [ing(2, '', 'onions', 'chopped'), ing(1, 'lb', 'ground beef')], steps: [] });
    await page.goto(`/recipes/${id}`);
    const onion = page.getByRole('button', { name: /onion, on the/ });
    await expect(onion).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText(/diced/)).toHaveCount(0);
    const place = await page.getByRole('region', { name: 'Ingredients' }).getByText('onion').boundingBox();
    await onion.click();
    await expect(onion).toHaveAttribute('aria-pressed', 'true');
    expect((await page.getByRole('region', { name: 'Ingredients' }).getByText('onion').boundingBox())!.width).toBe(place!.width);
    await onion.click();
    await expect(onion).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Add all to list' }).click();
    await expect(page.getByRole('button', { name: /cup rice/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /water/ })).toHaveAttribute('aria-pressed', 'false');
    for (let n = 0; n < 4; n += 1) await page.getByRole('button', { name: 'More servings' }).click();

    // While cooking, ingredients are only for reading.
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await expect(page.getByRole('region', { name: 'Ingredients' }).getByRole('button', { name: /onion|grocery/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Stop cooking' }).click();

    await page.getByRole('link', { name: 'All recipes' }).click();
    await page.getByRole('link', { name: 'Chili' }).click();
    await page.getByRole('button', { name: 'Add all to list' }).click();
    await page.getByRole('link', { name: 'See list' }).click();
    await expect(page).toHaveTitle('Grocery list · Scrumptious');
    await expect(page.getByRole('region', { name: 'Produce' }).getByRole('button')).toHaveText(['onion 4']);
    await expect(page.getByRole('region', { name: 'Pantry' }).getByRole('button')).toHaveText(['rice 2 cups']);
    await page.getByRole('link', { name: 'Chili' }).click();
    await expect(page.getByRole('heading', { name: 'Chili' })).toBeVisible();
    await page.getByRole('link', { name: 'See list' }).click();
    await page.getByLabel('Add something else').fill('paper towels');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Other' }).getByRole('button')).toHaveText(['paper towels ']);
    await expect(page.getByText('4 to buy', { exact: true })).toBeVisible();
    const kept = async () => (await library(page.request)).groceries.map((i) => [i.name, i.done]).sort();
    await expect.poll(kept).toHaveLength(5);

    await context.setOffline(true);
    await page.getByRole('button', { name: /^onion/ }).click();
    await expect(page.getByText('No connection')).toBeVisible();
    await page.getByRole('button', { name: /^ground beef/ }).click();
    await expect(page.getByText('2 to buy', { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect.poll(kept).toEqual([['ground beef', true], ['onion, diced', true], ['onions', true], ['paper towels', false], ['rice', false]]);

    await page.getByRole('button', { name: 'Done shopping' }).click();
    await expect(page.getByRole('region', { name: 'Produce' })).toHaveCount(0);
    await expect.poll(kept).toHaveLength(2);
    await page.reload();
    await expect(page.getByText('2 to buy', { exact: true })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Recipes or grocery list' });
    await tabs.getByRole('link', { name: 'Recipes' }).click();
    await expect(page.getByRole('link', { name: 'Chili' })).toBeVisible();
    await expect(page.getByLabel('Search recipes')).toBeVisible();
    // The switch, the field, the add button and the table are in the same place on both.
    const places = async () => {
      const [bar, table] = [(await tabs.boundingBox())!, (await page.locator('.row.headings').boundingBox())!];
      const add = (await page.getByRole('button', { name: /^Add (recipe|grocery)$/ }).boundingBox())!;
      const field = (await page.locator('.top .field').boundingBox())!;
      return { bar, add, field, table: { x: table.x, y: table.y, width: table.width } };
    };
    const onRecipes = await places();
    await tabs.getByRole('link', { name: /Grocery list/ }).click();
    await expect(page.getByRole('button', { name: /^rice/ })).toBeVisible();
    expect(await places()).toEqual(onRecipes);
    await page.request.put('/api/settings', { data: { theme: 'sketchbook' } });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sketchbook');
    await expect(page.getByRole('button', { name: /^rice/ })).toBeVisible();
    const drawn = await places();
    await tabs.getByRole('link', { name: 'Recipes' }).click();
    await expect(page.getByLabel('Search recipes')).toBeVisible();
    await expect(page.locator('main .recipe').first()).toBeVisible();
    expect(await places()).toEqual(drawn);
  });

  /** Presses rows with a finger on phones, and with the mouse on computers. */
  const holding = async (page: Page, isMobile: boolean) => {
    const finger = isMobile ? await page.context().newCDPSession(page) : null;
    const down = async (row: Locator) => {
      await row.scrollIntoViewIfNeeded();
      const box = (await row.boundingBox())!;
      const at = { x: box.x + 60, y: box.y + box.height / 2 };
      if (finger) await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
      else {
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
      }
      return at;
    };
    const up = () => (finger ? finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up());
    const slide = ({ x, y }: { x: number; y: number }) => (finger ? finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 40 }] }) : page.mouse.move(x, y + 40));
    const saved = async () => {
      const { recipes, groceries } = await library(page.request);
      return [recipes.map((r) => r.title).sort(), groceries.map((i) => i.name).sort()];
    };
    return { down, up, slide, saved };
  };

  test('deletes a recipe by holding its row @phone', async ({ page, isMobile }) => {
    const { down, up, slide, saved } = await holding(page, isMobile);
    for (const title of ['Chili', 'Curry', 'Pancakes']) await add(page, { title, ingredients: [], steps: [{ key: 1, text: 'Cook it.' }] });
    await page.request.patch('/api/groceries', { data: { put: [{ id: 'milk', name: 'milk' }] } });
    await page.goto('/');
    const recipes = page.locator('.row.recipe');
    const curry = recipes.filter({ hasText: 'Curry' });
    await expect(recipes).toHaveCount(3);

    // Letting go early, or sliding away, leaves it alone, and doesn't open it either.
    await down(curry);
    await expect(curry).toHaveAttribute('data-holding', 'Keep holding to delete');
    await up();
    await expect(curry).not.toHaveAttribute('data-holding');
    await slide(await down(curry));
    await page.waitForTimeout(1300);
    await up();
    await expect(recipes).toHaveCount(3);
    await expect(page).toHaveURL('/');

    // Held long enough, it goes before the finger does.
    await down(curry);
    await expect(recipes).toHaveText([/Chili/, /Pancakes/]);
    await up();
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await expect.poll(saved).toEqual([['Chili', 'Pancakes'], ['milk']]);
    // A tap still opens a recipe.
    await recipes.first().getByRole('link').click();
    await expect(page.getByRole('heading', { name: 'Chili' })).toBeVisible();
  });

  test('deletes a grocery, or the whole grocery list, by holding a row @phone', async ({ page, isMobile }) => {
    const { down, up, saved } = await holding(page, isMobile);
    await add(page, { title: 'Chili', ingredients: [], steps: [{ key: 1, text: 'Cook it.' }] });
    await page.request.patch('/api/groceries', { data: { put: ['carrots', 'eggs', 'milk', 'rice'].map((name) => ({ id: name, name })) } });
    await page.goto('/groceries');
    const groceries = page.locator('.row.grocery');
    const eggs = groceries.filter({ hasText: 'eggs' });
    await expect(groceries).toHaveCount(4);
    await down(eggs);
    await expect(eggs).toHaveAttribute('data-holding', 'Let go to remove');
    await expect(page.getByText('Keep holding to empty the whole list')).toBeVisible();
    await up();
    await expect(eggs).toHaveCount(0);
    await expect(page.getByText('3 to buy', { exact: true })).toBeVisible(); // And nothing else was checked off.
    await expect.poll(saved).toEqual([['Chili'], ['carrots', 'milk', 'rice']]);

    await down(groceries.filter({ hasText: 'milk' }));
    await expect(page.getByRole('heading', { name: 'Nothing to buy yet' })).toBeVisible();
    await up();
    await expect.poll(saved).toEqual([['Chili'], []]);
  });

  const removeUsers = async (page: Page) => {
    for (const u of (await (await page.request.get('/api/users')).json()) as { id: string; admin: boolean }[]) {
      if (!u.admin) await page.request.delete(`/api/users/${u.id}`);
    }
  };

  test('gives each user their own recipes and a password that Ben can change @phone', async ({ page, playwright, baseURL }) => {
    await removeUsers(page);
    const bens = (await (await add(page, { title: 'Ben’s chili' })).json()) as { id: string };
    await page.getByRole('link', { name: 'Settings' }).click();
    await openSection(page, 'Account');
    await expect(page.getByText('Signed in as Ben')).toBeVisible();
    await openSection(page, 'Users');
    const addForm = page.getByRole('form', { name: 'Add a user' });
    const make = async (name: string, password: string) => {
      await addForm.getByLabel('Username').fill(name);
      await addForm.getByLabel('Password').fill(password);
      await addForm.getByRole('button', { name: 'Add user' }).click();
    };
    await make('BEN', 'long enough');
    await expect(page.getByText('already a user called BEN')).toBeVisible();
    await make('Anna', 'short');
    await expect(page.getByText('Use at least 8 characters')).toBeVisible();
    await make('Anna', 'first password');
    const anna = page.getByRole('listitem', { name: 'Anna' });
    await expect(anna.getByText('0 recipes')).toBeVisible();

    // Anna, on a device of her own.
    const device = await playwright.request.newContext({ baseURL });
    const enter = async (name: string, password: string) => (await device.post('/api/login', { data: { name, password } })).status();
    expect(await enter('Anna', 'correct horse')).toBe(401);
    expect(await enter('anna', 'first password')).toBe(200);
    expect((await library(device)).recipes).toEqual([]);
    await page.request.patch('/api/groceries', { data: { put: [{ id: 'milk', name: 'milk' }] } });
    expect((await library(device)).groceries).toEqual([]);
    expect((await device.get(`/api/recipes/${bens.id}`)).status()).toBe(404);
    expect((await device.delete(`/api/recipes/${bens.id}`)).status()).toBe(204); // Deletes nothing: it isn't hers.
    expect((await page.request.get(`/api/recipes/${bens.id}`)).status()).toBe(200);
    expect((await device.get('/api/users')).status()).toBe(403);
    expect((await device.post('/api/users', { data: { name: 'Eve', password: 'long enough' } })).status()).toBe(403);
    expect((await library(device)).settings).toMatchObject({ theme: 'panels' }); // Where everyone new starts.
    await device.put('/api/settings', { data: { measurements: 'international' } });
    expect((await library(page.request)).settings).toEqual({ measurements: 'american', pictures: false, theme: 'panels' });

    // A new password from Ben signs her out.
    await anna.getByRole('button', { name: 'Set password' }).click();
    await anna.getByLabel('New password for Anna').fill('second password');
    await anna.getByRole('button', { name: 'Save password' }).click();
    await expect(anna.getByText('Password set')).toBeVisible();
    expect((await askLibrary(device)).status()).toBe(401);
    expect(await enter('Anna', 'second password')).toBe(200);
  });

  test('changes user in the same browser, and deletes a user with their recipes @phone', async ({ page, playwright, baseURL }) => {
    await removeUsers(page);
    const bens = (await (await add(page, { title: 'Ben’s chili' })).json()) as { id: string };
    expect((await page.request.post('/api/users', { data: { name: 'Anna', password: 'second password' } })).ok()).toBe(true);
    const anna = page.getByRole('listitem', { name: 'Anna' });
    const device = await playwright.request.newContext({ baseURL });
    const enter = async (name: string, password: string) => (await device.post('/api/login', { data: { name, password } })).status();
    expect(await enter('Anna', 'second password')).toBe(200);

    // Ben signs out, and Anna uses the same browser.
    await page.getByRole('link', { name: 'Settings' }).click();
    await openSection(page, 'Account');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Username').fill('Anna');
    await page.getByLabel('Password').fill('second password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('No recipes yet')).toBeVisible();
    await page.goto('/settings/users');
    await expect(page).toHaveURL('/settings');
    await page.goto('/');
    await add(page, { title: 'Anna’s soup' });
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await openSection(page, 'Account');
    await page.getByLabel('Current password').fill('wrong one');
    await page.getByLabel('New password').fill('third password');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('not your current password')).toBeVisible();
    await page.getByLabel('Current password').fill('second password');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password changed')).toBeVisible();
    // This browser stays signed in; the other device doesn't.
    expect((await library(page.request)).recipes).toHaveLength(1);
    expect((await askLibrary(device)).status()).toBe(401);
    expect(await enter('Anna', 'third password')).toBe(200);

    await page.request.post('/api/login', { data: { name: 'Ben', password: 'correct horse' } });
    // The app notices that someone else is signed in, and shows only what is theirs.
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Ben’s chili' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Anna’s soup' })).toHaveCount(0);
    await page.goto('/users');
    await anna.getByRole('button', { name: 'Delete' }).click();
    await anna.getByRole('group', { name: 'Delete Anna and their 1 recipe?' }).getByRole('button', { name: 'Delete' }).click();
    await expect(anna).toHaveCount(0);
    expect((await askLibrary(device)).status()).toBe(401);
    expect(await enter('Anna', 'third password')).toBe(401);
    expect((await page.request.get(`/api/recipes/${bens.id}`)).status()).toBe(200);
    await device.dispose();
  });

  test('moves to a new version by itself, without losing anything @phone', async ({ page }) => {
    const steps = Array.from({ length: 12 }, (_, n) => ({ key: n + 1, text: `Stir the pot, part ${n + 1}.`, minutes: 5, handsOff: true, starts: 'after' }));
    const { id } = await (await add(page, { title: 'Slow stew', category: 'Soup', serves: 4, steps, ingredients: [{ amount: 2, unit: 'cups', name: 'stock' }] })).json();
    let live = '';
    await page.route('**/api/version', (route) => (live ? route.fulfill({ body: live }) : route.continue()));
    await page.clock.install();
    let loads = 0;
    page.on('load', () => { loads += 1; });
    // Moves the clock past a check and a quiet moment, and says how often the page loaded meanwhile.
    const loadsIn = async (minutes: number) => {
      const before = loads;
      for (let i = 0; i < minutes * 12; i += 1) {
        await page.clock.runFor(5000);
        await page.waitForLoadState();
      }
      return loads - before;
    };

    // While cooking for more people, a load keeps the servings, the ticked step, the timer and the place.
    await page.goto(`/recipes/${id}`);
    await page.getByRole('button', { name: 'More servings' }).click();
    await page.getByRole('button', { name: 'More servings' }).click();
    await page.getByRole('button', { name: 'Start cooking' }).click();
    // Starting goes to the first step a moment later, which would undo the scrolling below.
    await expect(page.getByRole('button', { name: 'Stir the pot, part 1.', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Stir the pot, part 1.', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Stir the pot, part 2.', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Start 5 min timer' }).nth(1).click();
    await page.evaluate(() => window.scrollTo(0, 200));
    const place = await page.evaluate(() => window.scrollY);
    expect(place).toBeGreaterThan(0);
    expect(await loadsIn(2)).toBe(0);
    live = 'second';
    expect(await loadsIn(2)).toBe(1); // Once, even though this test never really brings the new version.
    await expect(page.getByText('Serves 6')).toBeVisible();
    await expect(page.getByText('1 of 12 done')).toBeVisible();
    await expect(page.locator('.cook-bar .timer')).toHaveText(/Step 3: \d min/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place);

    // Filters come along too.
    await page.goto('/');
    await page.getByLabel('Search recipes').fill('ste');
    await page.getByLabel('Search recipes').blur();
    live = 'third';
    expect(await loadsIn(2)).toBe(1);
    await expect(page.getByLabel('Search recipes')).toHaveValue('ste');

    // Words that aren't sent yet, and an edit that isn't saved, hold it off for as long as they are there.
    await page.goto('/groceries');
    await page.getByLabel('Add something else').fill('paper towels');
    live = 'fourth';
    expect(await loadsIn(3)).toBe(0);
    await page.getByRole('link', { name: 'Recipes', exact: true }).click();
    await page.getByRole('link', { name: 'Slow stew', exact: true }).click();
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Slower stew');
    expect(await loadsIn(3)).toBe(0);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: 'Slower stew' })).toBeVisible();
    // The pretend minutes pass faster than the save is really sent, and until it is, the app waits.
    const before = loads;
    await expect.poll(async () => { await loadsIn(1); return loads - before; }).toBe(1);
    await expect(page.getByRole('heading', { name: 'Slower stew' })).toBeVisible();
  });

  test('moves an app from before that to the live version when it is reopened @phone', async ({ page }) => {
    const steps = [1, 2].map((key) => ({ key, text: `Stir, part ${key}.`, minutes: 0, handsOff: false, starts: 'after' }));
    const { id } = await (await add(page, { title: 'Old stew', steps, ingredients: [{ amount: 2, unit: 'cups', name: 'stock' }] })).json();
    await page.goto(`/recipes/${id}`);
    await page.getByRole('button', { name: /stock, on the grocery list/ }).click();
    await page.getByRole('button', { name: 'Start cooking' }).click();
    await page.getByRole('button', { name: 'Stir, part 1.' }).click();
    let loads = 0;
    page.on('load', () => { loads += 1; });
    // Old apps don't say that they update themselves. After one answer, the live version is there, which does.
    await page.route('**/api/library', async (route) => {
      const { 'x-updates-itself': _, ...headers } = await route.request().allHeaders();
      await route.continue({ headers });
    }, { times: 1 });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => loads).toBeGreaterThan(0);
    await expect(page).toHaveURL(`/recipes/${id}`);
    await expect(page.getByText('1 of 2 done')).toBeVisible();
    await expect.poll(async () => (await library(page.request)).groceries.map((g) => g.name)).toEqual(['stock']);

    // Those from before everything came in one request ask this instead.
    expect((await page.request.get('/api/groceries')).status()).toBe(401);
    // The sign-in page only ever leads to a page of the app.
    for (const [next, to] of [['/groceries', '/groceries'], ['https://example.com/', '/'], ['//example.com', '/']]) {
      await page.goto(`/login?next=${encodeURIComponent(next)}`);
      await expect(page).toHaveURL(to);
    }
  });
});
