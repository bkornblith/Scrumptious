import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPrivateAddress } from '@/lib/server/import/fetch';
import { guessCategory, guessStarts } from '@/lib/server/import/guess';
import { askLabels } from '@/lib/server/import/label';
import { isRelevant, isUnsure, linesOf, minutesIn, noteKind, onlyServes, settle, type Label } from '@/lib/server/import/lines';
import { splitIngredient } from '@/lib/ingredient';
import { isoMinutes, parseRecipe } from '@/lib/server/import/parse';
import { readSteps, type Question } from '@/lib/server/import/steps';
import { aroundTime } from '@/lib/times';
import type { Ingredient } from '@/lib/types';

const URL_ = 'https://food.example/salmon';
const ld = (data: unknown) => `<html><head><meta property="og:site_name" content="Food &amp; Co"><script type="application/ld+json">${typeof data === 'string' ? data : JSON.stringify(data)}</script></head><body><h1>Page</h1></body></html>`;

describe('parseRecipe', () => {
  it('reads JSON-LD inside a graph, with sections and pictures', () => {
    const found = parseRecipe(ld({
      '@graph': [{ '@type': 'WebPage' }, {
        '@type': ['Recipe', 'NewsArticle'], name: 'Mac &amp;amp; Cheese', recipeYield: ['6', '6 servings'], totalTime: 'PT1H5M', recipeCategory: 'Main Course, Pasta',
        image: [{ '@type': 'ImageObject', url: '/hero.jpg' }], recipeIngredient: ['1 &frac12; cups milk', '<b>8 ounces</b> cheddar, grated'],
        recipeInstructions: [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ '@type': 'HowToStep', text: '<p>Warm the milk.</p>', image: 'https://cdn.example/1.jpg' }, { '@type': 'HowToStep', text: 'Add cheese.' }] }],
      }],
    }), URL_);
    expect(found).toMatchObject({
      title: 'Mac & Cheese', serves: 6, minutes: 65, siteName: 'Food & Co', picture: 'https://food.example/hero.jpg', categories: ['Main Course', 'Pasta'],
      ingredients: [{ amount: 1.5, unit: 'cup', name: 'milk' }, { amount: 8, unit: 'oz', name: 'cheddar, grated' }],
      steps: [{ text: 'Warm the milk.', picture: 'https://cdn.example/1.jpg' }, { text: 'Add cheese.', picture: '' }],
    });
  });
  it('splits instructions given as one block of text, and survives raw line breaks', () => {
    const found = parseRecipe(ld('{"@type":"Recipe","name":"Soup","recipeIngredient":["water"],"recipeInstructions":"1. Boil.\n2. Serve."}'), URL_);
    expect(found?.steps.map((s) => s.text)).toEqual(['Boil.', 'Serve.']);
    const block = parseRecipe(ld({ '@type': 'Recipe', name: 'Soup', recipeInstructions: '1. Boil.\n2. Serve.' }), URL_);
    expect(block?.steps.map((s) => s.text)).toEqual(['Boil.', 'Serve.']);
  });
  it('reads microdata', () => {
    const found = parseRecipe(`<div itemscope itemtype="http://schema.org/Recipe"><h2 itemprop="name">Toast</h2><time itemprop="totalTime" datetime="PT5M">5</time>
      <li itemprop="recipeIngredient">2 slices bread</li><div itemprop="recipeInstructions"><ol><li>Toast it.</li><li>Butter it.</li></ol></div></div>`, URL_);
    expect(found).toMatchObject({ title: 'Toast', minutes: 5, ingredients: [{ amount: 2, unit: 'slice', name: 'bread' }], steps: [{ text: 'Toast it.' }, { text: 'Butter it.' }] });
  });
  it('reads RDFa and recipe classes', () => {
    const rdfa = parseRecipe('<div vocab="https://schema.org/" typeof="Recipe"><h2 property="name">Toast</h2><li property="recipeIngredient">2 slices bread</li><p property="schema:recipeInstructions">Toast it.</p></div>', URL_);
    expect(rdfa).toMatchObject({ title: 'Toast', ingredients: [{ amount: 2, unit: 'slice', name: 'bread' }], steps: [{ text: 'Toast it.' }] });
    const classes = parseRecipe('<div class="h-recipe card"><h2 class="p-name">Tea</h2><li class="p-ingredient">1 cup water</li><div class="e-instructions"><p>Boil.</p><p>Pour.</p></div></div>', URL_);
    expect(classes).toMatchObject({ title: 'Tea', ingredients: [{ amount: 1, unit: 'cup', name: 'water' }], steps: [{ text: 'Boil.' }, { text: 'Pour.' }] });
  });
  it('takes what the hidden copy leaves out from the page', () => {
    const page = (data: object, body: string) => parseRecipe(ld(data).replace('</body>', `${body}</body>`), URL_);
    const lists = '<h2>Ingredients</h2><ul><li>1 onion</li></ul><h2>Method</h2><ol><li>Cook it.</li></ol>';
    expect(page({ '@type': 'Recipe', name: 'Stew' }, lists)).toMatchObject({ title: 'Stew', ingredients: [{ name: 'onion' }], steps: [{ text: 'Cook it.' }] });
    expect(page({ '@type': 'Recipe', name: 'Stew', recipeIngredient: ['2 leeks'] }, lists)).toMatchObject({ ingredients: [{ name: 'leeks' }], steps: [{ text: 'Cook it.' }] });
    expect(page({ '@type': 'Article', name: 'News' }, '<h2>Ingredients</h2><ul><li>1 onion</li></ul>')).toBeNull();
  });
  it('reads ingredients given as objects, and data with a comma too many', () => {
    const found = parseRecipe(ld('{"@type":"Recipe","name":"Cake","recipeIngredient":[{"@type":"HowToSupply","name":"flour","requiredQuantity":{"value":200,"unitText":"g"}},{"name":"2 eggs"},],}'), URL_);
    expect(found?.ingredients).toEqual([{ amount: 200, unit: 'g', name: 'flour' }, { amount: 2, unit: '', name: 'eggs' }]);
  });
  it('falls back to headings and lists', () => {
    const found = parseRecipe('<h1>Gran’s stew</h1><h2>Ingredients</h2><h3>Base</h3><ul><li>1 onion</li></ul><h2>Method</h2><ol><li>Cook it.</li></ol><h2>Comments</h2><ul><li>Yum</li></ul>', URL_);
    expect(found).toMatchObject({ title: 'Gran’s stew', ingredients: [{ amount: 1, unit: '', name: 'onion' }], steps: [{ text: 'Cook it.' }] });
    expect(found?.steps).toHaveLength(1);
  });
  it('finds nothing on other pages, and copes with very deep ones', () => {
    expect(parseRecipe('<h1>News</h1><p>Hello</p>', URL_)).toBeNull();
    expect(parseRecipe('<div>'.repeat(20000), URL_)).toBeNull();
  });
});

it.each<[string, Ingredient]>([
  ['1½ cups (190g) all-purpose flour, sifted', { amount: 1.5, unit: 'cup', name: 'all-purpose flour (190g), sifted' }],
  ['1 (14-ounce) can chickpeas', { amount: 1, unit: 'can', name: 'chickpeas (14-ounce)' }],
  ['2 x 400g tins tomatoes', { amount: 2, unit: 'tin', name: 'tomatoes (400g)' }],
  ['28-ounce can crushed tomatoes', { amount: 1, unit: 'can', name: 'crushed tomatoes (28-ounce)' }],
  ['400 g can chopped tomatoes', { amount: 1, unit: 'can', name: 'chopped tomatoes (400 g)' }],
  ['2 to 3 tablespoons of olive oil', { amount: 2, max: 3, unit: 'tbsp', name: 'olive oil' }],
  ['2 large eggs', { amount: 2, unit: '', name: 'large eggs' }],
  ['500g/1lb 2oz plain flour', { amount: 500, unit: 'g', name: 'plain flour (1lb 2oz)' }],
  ['1 cup/240ml milk', { amount: 1, unit: 'cup', name: 'milk (240ml)' }],
  ['1 cup plus 2 tablespoons sugar', { amount: 1, unit: 'cup', name: 'sugar (plus 2 tablespoons)' }],
  ['1 tsp. salt', { amount: 1, unit: 'tsp', name: 'salt' }],
  ['2 T butter', { amount: 2, unit: 'tbsp', name: 'butter' }],
  ['A pinch of saffron', { amount: null, unit: 'pinch', name: 'saffron' }],
  ['Salt and pepper', { amount: null, unit: '', name: 'Salt and pepper' }],
  ['3 garlic cloves, minced', { amount: 3, unit: '', name: 'garlic cloves, minced' }],
  ['4 cloves garlic', { amount: 4, unit: 'clove', name: 'garlic' }],
  ['1 cup (packed) basil', { amount: 1, unit: 'cup', name: '(packed) basil' }],
  ['2% milk', { amount: null, unit: '', name: '2% milk' }],
  ['1,5 dl milk', { amount: null, unit: '', name: '1,5 dl milk' }],
])('splits %s', (line, expected) => {
  expect(splitIngredient(line)).toEqual(expected);
});

it('reads times', () => {
  expect([isoMinutes('PT1H30M'), isoMinutes('P0DT45M'), isoMinutes('PT90M'), isoMinutes('soon')]).toEqual([90, 45, 90, 0]);
  expect(['Bake for 15 to 20 minutes.', 'Rest 1 hour 30 minutes', 'Chill 1½ hours', 'a 10-minute rest', 'Stir.', 'Keeps up to 5 days'].map(minutesIn)).toEqual([15, 90, 90, 10, 0, 0]);
});

it('finds the time a step takes in its sentence', () => {
  expect(aroundTime('Bake the crusts for 6 minutes.', 6)).toEqual(['Bake the crusts for ', '6 minutes', '.']);
  expect(aroundTime('Beat until creamy, about 2 minutes.', 2)).toEqual(['Beat until creamy, about ', '2 minutes', '.']);
  expect(aroundTime('Chill 1½ to 2 hours', 90)).toEqual(['Chill ', '1½ to 2 hours', '']);
  expect(aroundTime('Rest ½ hour, then bake 1 hour and 10 minutes.', 70)).toEqual(['Rest ½ hour, then bake ', '1 hour and 10 minutes', '.']);
  expect(aroundTime('Chill overnight.', 480)).toEqual(['Chill ', 'overnight', '.']);
  expect(aroundTime('Bake until golden.', 20)).toBeNull();
  expect(aroundTime('Bake for 25 minutes.', 20)).toBeNull();
});

it('guesses categories, preferring ones already in use', () => {
  expect(guessCategory(['main course'], 'Curry', [])).toBe('Dinner');
  expect(guessCategory(['Weeknight'], 'Curry', ['Weeknight'])).toBe('Weeknight');
  expect(guessCategory([], 'Banana Bread', [])).toBe('Bread');
  expect(guessCategory([], 'Thing', [])).toBe('Uncategorized');
});

it('guesses which steps overlap', () => {
  const starts = (...texts: [string, number][]) => guessStarts(texts.map(([text, from]) => ({ text, from })));
  expect(starts(['Preheat the oven to 350°F.', 0], ['Mix the batter.', 1], ['Fold in the nuts.', 2], ['Bake for 30 minutes.', 3], ['Meanwhile, whisk the glaze.', 4], ['Drizzle and serve.', 5]))
    .toEqual(['after', 'with', 2, 'after', 'with', 'after']);
  // The rest of a "meanwhile" paragraph carries on from it.
  expect(starts(['Simmer the rice.', 0], ['Meanwhile, fry the onion.', 1], ['Add the garlic.', 1], ['Combine.', 2])).toEqual(['after', 'with', 2, 'after']);
});

it('splits a paragraph into one action or remark a line', () => {
  expect(linesOf('Heat to 350°F. Bake for 1.5 hours, then chill (or freeze). (Mine took 2 hours.) Cool on a rack; let it rest 5 min. Slice.')).toEqual([
    'Heat to 350°F.', 'Bake for 1.5 hours', 'Chill (or freeze).', '(Mine took 2 hours.)', 'Cool on a rack', 'Let it rest 5 min.', 'Slice.',
  ]);
});

describe('settle', () => {
  const one = (line: string, answer?: Label) => settle([line], [answer])[0];
  it.each<[string, Label, number]>([
    ['Bake for 25 to 30 minutes, rotating halfway.', 'wait', 25],
    ['Stir in the cream and simmer for 20 minutes.', 'wait', 20],
    ['Cover and let rise 1 hour 30 minutes.', 'wait', 90],
    ['Cover and refrigerate overnight.', 'wait', 480],
    ['Let cool for 10 minutes before slicing.', 'wait', 10],
    ['Let stand for about 10 minutes before serving.', 'wait', 10],
    ['Take it out of the fridge 30 minutes before baking.', 'do', 30],
    ['Cook the onion for 8 minutes, until soft.', 'do', 8],
    ['Simmer, whisking constantly, 3 minutes.', 'do', 3],
    ['Sear about 2 minutes per side.', 'do', 2],
    ['Keep leftovers in the fridge for up to 5 days.', 'storage', 0],
    ['Whipped cream can be made up to 24 hours in advance.', 'ahead', 0],
    ['Setting can take 4 to 5 hours.', 'tip', 0],
    ['Set on a lined sheet (this will keep drips off your oven).', 'do', 0],
    ['Serve with lime wedges.', 'tip', 0],
    ['Serve over rice, and garnish with cilantro.', 'do', 0],
  ])('%s', (line, label, minutes) => {
    expect(one(line)).toEqual({ label, minutes });
  });
  it('lets the AI move remarks, but not instructions, and never invents a time', () => {
    expect(one('The cakes sink a little as they cool.', 'tip').label).toBe('tip');
    expect(one('Add the onion.', 'tip').label).toBe('do');
    expect(one('If the pan starts smoking, lower the heat.', 'skip').label).toBe('tip');
    expect(one('Wait until cool.', 'wait')).toEqual({ label: 'do', minutes: 0 });
    expect(one('Lock the lid and set 60 minutes.', 'wait')).toEqual({ label: 'wait', minutes: 60 });
    expect(one('Enjoy!', 'do').label).toBe('tip');
  });
  it('keeps an instruction the dish needs as a step when only part of it is optional', () => {
    for (const line of [
      'Prepare slurry with 1½ tsp corn starch and 4 tbsp (60ml) water this amount of water will make it thick, but if you like it saucier, you can use 1 tbsp corn starch with 120ml water for your slurry',
      'Make a slurry with the corn starch and water, or use flour instead.',
      'Make the sauce.',
      'In a small bowl, mix the corn starch and water.',
      'Spread the cream over the top, using an offset spatula if you have one.',
    ]) for (const answer of ['tip', 'skip', 'ahead', 'storage'] as const) {
      expect(one(line, answer).label, line).toBe('do');
      expect(isUnsure(line), line).toBe(false);
    }
    for (const line of ['Garnish with parsley, if you like.', 'Add chili flakes (optional).']) expect(one(line, 'tip').label, line).toBe('tip');
  });
  it('knows a serving line from a step', () => {
    expect(['Serve', 'Serve hot.', 'Enjoy!', 'Then serve with rice.'].every(onlyServes)).toBe(true);
    expect(['Garnish and serve.', 'Serving 4 people', 'Serve in bowls and top with scallions.'].some(onlyServes)).toBe(false);
  });
  it('sorts a page’s own notes, which are never steps', () => {
    expect(['Make ahead: Chill the dough overnight.', 'Storage: Fridge, 3 days.', 'Freeze for up to 3 months.', 'Bake for 10 minutes in a convection oven.'].map(noteKind)).toEqual(['ahead', 'storage', 'storage', 'tip']);
  });
});

it('reads paragraphs into steps and notes, keeping the page’s words', async () => {
  const p = (text: string, picture = '') => ({ text, picture });
  const none = async (lines: Question[]) => lines.map(() => undefined);
  const { steps, notes, pictureOf } = await readSteps(
    [p('Mix the crumbs. Press into the pan.'), p('Bake for 20 minutes. (Use a water bath if you like.)', 'a'), p('Chill for 2 hours, as in step 2. Leftovers keep 5 days.'), p('Serve.', 'b')],
    ['Storage: Freeze for 3 months.', 'Take care in steps 1-2.'],
    'Pie',
    none,
  );
  expect(steps.map((s) => [s.key, s.text, s.minutes, s.handsOff])).toEqual([
    [1, 'Mix the crumbs. Press into the pan.', 0, false], [2, 'Bake for 20 minutes.', 20, true], [3, 'Chill for 2 hours, as in step 2.', 120, true],
  ]);
  expect(notes).toEqual([
    { kind: 'tip', text: '(Use a water bath if you like.)', after: 2 },
    { kind: 'storage', text: 'Leftovers keep 5 days.', after: 3 },
    { kind: 'storage', text: 'Storage: Freeze for 3 months.', after: null },
    { kind: 'tip', text: 'Take care in steps 1-2.', after: null },
  ]);
  expect([...pictureOf]).toEqual([[2, 1], [3, 3]]);
  // A page with nothing but a serving line still gives a recipe with a step.
  expect((await readSteps([p('Serve.')], [], 'Pie', none)).steps).toHaveLength(1);
});

describe('the steps of a page', () => {
  const none = async (lines: Question[]) => lines.map(() => undefined);
  const read = async (...texts: string[]) => (await readSteps(texts.map((text) => ({ text, picture: '' })), [], 'Pie', none)).steps;

  it('stay whole, with their names and their remarks', async () => {
    const page = parseRecipe(ld({ '@type': 'Recipe', name: 'Mini cheesecakes', recipeInstructions: [
      { '@type': 'HowToStep', name: 'Preheat oven to 350°F', text: 'Preheat oven to 350°F (177°C). Line a muffin pan.' },
      { '@type': 'HowToStep', name: 'Make the crust:', text: 'Combine all of the crust ingredients. The mixture will be sandy. Press into each liner. Bake the crusts for 6 minutes.' },
      { '@type': 'HowToStep', name: 'Make the filling:', text: 'Beat the cream cheese until smooth, about 2 minutes. Add the eggs 1 at a time. (It’s OK if the crust is warm.)' },
    ] }), URL_)!;
    const { steps, notes } = await readSteps(page.steps, [], page.title, none);
    expect(steps.map((s) => [s.text, s.minutes, s.handsOff, s.starts])).toEqual([
      ['Preheat oven to 350°F (177°C). Line a muffin pan.', 0, false, 'after'],
      ['Make the crust: Combine all of the crust ingredients. The mixture will be sandy. Press into each liner. Bake the crusts for 6 minutes.', 6, true, 'after'],
      ['Make the filling: Beat the cream cheese until smooth, about 2 minutes. Add the eggs 1 at a time.', 2, false, 'after'],
    ]);
    expect(notes).toEqual([{ kind: 'tip', text: '(It’s OK if the crust is warm.)', after: 3 }]);
  });
  it('are only cut between two waits, so each has its timer', async () => {
    expect((await read('Mix the dough. Let it rest for 30 minutes. Shape it. Bake for 20 minutes. Brush with butter.', 'Slice it.')).map((s) => [s.text, s.minutes])).toEqual([
      ['Mix the dough. Let it rest for 30 minutes.', 30], ['Shape it. Bake for 20 minutes. Brush with butter.', 20], ['Slice it.', 0],
    ]);
  });
  it('are the same whatever the AI answers', async () => {
    const texts = ['Mix the dough. It gets sticky. Knead it for 10 minutes. The dough is ready when smooth.', 'Bake for 20 minutes. Turn the pan. Bake a little more.', 'Slice it.'];
    for (const label of ['do', 'wait', 'tip', 'ahead', 'storage', 'skip'] as const) {
      const { steps } = await readSteps(texts.map((text) => ({ text, picture: '' })), [], 'Pie', async (lines) => lines.map((l) => (l.unsure ? label : undefined)));
      expect(steps.map((s) => s.text.replace(' The dough is ready when smooth.', ''))).toEqual([texts[0].replace(' The dough is ready when smooth.', ''), ...texts.slice(1)]);
      expect(steps[1]).toMatchObject({ minutes: 20, handsOff: true });
    }
  });
  it('are made from a few sentences each when the page has it all in one block', async () => {
    expect((await read('Chop the onion. Fry it. Add the rice. Pour in the stock. Simmer for 20 minutes. Stir in the butter. Season it.')).map((s) => s.text)).toEqual([
      'Chop the onion. Fry it. Add the rice.', 'Pour in the stock. Simmer for 20 minutes.', 'Stir in the butter. Season it.',
    ]);
  });
});

describe('tips', () => {
  const recipe = { title: 'Mini Cheesecakes', steps: 'Beat the filling. Bake for 20 minutes. Top the cheesecakes: see Note for other topping ideas.' };
  it('are kept when they help to make the recipe as written', () => {
    for (const tip of ['Topping Suggestions: Salted caramel, or berries instead of jam.', 'Room temperature cheese gives a smooth filling.', 'The centers will still wobble.']) {
      expect(isRelevant(tip, recipe), tip).toBe(true);
    }
  });
  it('are left out when they are for something else', () => {
    for (const tip of [
      'Super Mini Cheesecakes: Line a 24-count pan and bake for 10 minutes.', 'Non-US Readers: Use these amounts for a biscuit crust.', 'Updated in 2025: To make the old version, use 1 egg.',
      'Special Tools: Muffin pan, mixer.', 'For a gluten-free crust, use other crackers.', 'Slow cooker version: Cook on low.', 'Greek yogurt also works.',
    ]) expect(isRelevant(tip, recipe), tip).toBe(false);
  });
  it('don’t depend on the AI when a step points to them, and otherwise can be dropped by it', async () => {
    const paragraphs = [{ text: 'Bake for 20 minutes. Rest for 1 hour.', picture: '' }, { text: 'Top them: see Notes for toppings.', picture: '' }];
    const pageNotes = ['Make Ahead: Prepare through step 1 a day ahead. Continue with step 2.', 'Toppings: Berries.', 'Cheese: Full fat is best.'];
    const { notes } = await readSteps(paragraphs, pageNotes, 'Cakes', async (lines) => lines.map(() => 'skip'));
    expect(notes.map((n) => n.text)).toEqual(['Make Ahead: Prepare through step 2 a day ahead. Continue with step 3.', 'Toppings: Berries.']);
  });
});

describe('askLabels', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const lines: Question[] = [
    { text: 'Add the onion.', step: 0, unsure: false }, { text: 'Onions brown quickly.', step: 0, unsure: true },
    { text: 'It smells sweet.', step: 1, unsure: true }, { text: 'Use any onion.', step: null, unsure: true },
  ];
  const setUp = (answer: () => Response) => {
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'token');
    vi.stubEnv('R2_ACCOUNT_ID', 'account');
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => answer());
    vi.stubGlobal('fetch', fetched);
    return fetched;
  };
  it('asks only about lines the rules can’t settle, and takes nothing but labels', async () => {
    const fetched = setUp(() => Response.json({ choices: [{ message: { content: '1 tip\n2 delete everything\n3 skip' } }] }));
    expect(await askLabels(lines)).toEqual([undefined, 'tip', undefined, 'skip']);
    const { messages } = JSON.parse(String(fetched.mock.calls[0][1].body));
    expect(messages[1].content).toBe('Step 1:\n1. [After: Add the onion.] Onions brown quickly.\nStep 2:\n2. It smells sweet.\nNotes:\n3. Use any onion.\n\nAnswer with exactly 3 lines, numbered 1 to 3.');
  });
  it('uses none of an answer that lost count, as its labels may belong to other lines', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setUp(() => Response.json({ choices: [{ message: { content: '1 skip\n2 tip\n3 tip\n4 skip' } }] }));
    expect(await askLabels(lines)).toEqual([undefined, undefined, undefined, undefined]);
    expect(warn).toHaveBeenCalledOnce();
  });
  it('leaves it to the rules without a key, or when the allowance is used up', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setUp(() => new Response('', { status: 429 }));
    expect(await askLabels(lines)).toEqual([undefined, undefined, undefined, undefined]);
    expect(warn).toHaveBeenCalledOnce();
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    const unused = vi.fn();
    vi.stubGlobal('fetch', unused);
    expect(await askLabels(lines)).toEqual([undefined, undefined, undefined, undefined]);
    expect(unused).not.toHaveBeenCalled();
  });
});

it('reads the notes box under a recipe', () => {
  const html = ld({ '@type': 'Recipe', name: 'Soup', recipeInstructions: [{ '@type': 'HowToStep', text: 'Boil.' }, { '@type': 'HowToSection', name: 'Garnish', itemListElement: [{ '@type': 'HowToStep', text: 'Chop.' }] }] })
    .replace('</body>', '<div class="wprm-recipe-notes-container"><h3>Notes</h3><p><b>Storage</b></p><p>Three days in the fridge.</p><ul><li>Use good stock.</li></ul><p>This post has affiliate links.</p></div></body>');
  const found = parseRecipe(html, URL_);
  expect(found?.steps.map((s) => s.text)).toEqual(['Boil.', 'Chop.']);
  expect(found?.notes).toEqual(['Storage: Three days in the fridge.', 'Use good stock.']);
});

describe('ingredient sections', () => {
  const CRUST = ['1 cup (120g) graham cracker crumbs (about 8 sheets)', '2 Tablespoons granulated sugar', '0.25 cup butter, melted'];
  const FILLING = ['16 ounces cream cheese', '0.5 cup granulated sugar', '2 large eggs'];
  const listed = (items: string[]) => `<ul>${items.map((i) => `<li><span class="box"></span><strong>${i.replace('0.5', '½').replace('0.25', '¼')}</strong></li>`).join('')}</ul>`;
  const sections = (body: string, ingredients = [...CRUST, ...FILLING]) =>
    parseRecipe(ld({ '@type': 'Recipe', name: 'Mini cheesecakes', recipeIngredient: ingredients, recipeInstructions: ['Bake.'] }).replace('</body>', `${body}</body>`), URL_)
      ?.ingredients.map((i) => i.section ?? '');
  const both = ['Crust', 'Crust', 'Crust', 'Filling', 'Filling', 'Filling'];

  it('reads them from the headings on the page', () => {
    // First the ingredients as the article talks about them, then the recipe itself.
    const article = '<h2>What you need</h2><ol><li><strong>Cream cheese:</strong> Use full fat blocks and nothing else, please.</li><li>Eggs</li></ol>';
    expect(sections(`${article}<h3>Ingredients</h3><div><h4>Crust</h4>${listed(CRUST)}<h4>Filling</h4>${listed(FILLING)}</div><h3>Instructions</h3>`)).toEqual(both);
    expect(sections(`<h3>Ingredients</h3><p><strong>CRUST:</strong></p>${listed(CRUST)}<div class="ad">Advertisement</div><p><strong>FILLING:</strong></p>${listed(FILLING)}`)).toEqual(both);
    expect(sections(`<div>${CRUST.map((i) => `<p>${i}</p>`).join('')}<h3>Filling</h3>${FILLING.map((i) => `<p>${i}</p>`).join('')}</div>`)).toEqual(['', '', '', 'Filling', 'Filling', 'Filling']);
  });
  it('reads them from headings in the list itself', () => {
    expect(sections('', ['For the crust:', ...CRUST, 'For the filling:', ...FILLING])).toEqual(both.map((s) => `For the ${s.toLowerCase()}`));
  });
  it('makes one plain list when there are none, or when it can’t tell', () => {
    const none = both.map(() => '');
    expect(sections(`<h3>Ingredients</h3><h4>US customary</h4>${listed([...CRUST, ...FILLING])}<h4>Method</h4>`)).toEqual(none);
    expect(sections(`<h3>Ingredients</h3>${[...CRUST, ...FILLING].map((i, n) => `<h5>Aisle ${n}</h5>${listed([i])}`).join('')}`)).toEqual(none);
    expect(sections('<h4>Crust</h4><ul><li>Something else</li></ul>')).toEqual(none);
  });
});

it('refuses private addresses', () => {
  expect(['127.0.0.1', '10.1.2.3', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1'].every(isPrivateAddress)).toBe(true);
  expect(['8.8.8.8', '2606:4700::1111'].some(isPrivateAddress)).toBe(false);
});
