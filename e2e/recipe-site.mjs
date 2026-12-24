// A pretend recipe website for import tests to read.
import { createServer } from 'node:http';
import sharp from 'sharp';

const photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#c98b2f' } }).jpeg().toBuffer();
const recipe = {
  '@context': 'https://schema.org', '@type': 'Recipe', name: 'Coconut chickpea curry', recipeYield: '4 servings', totalTime: 'PT30M', recipeCategory: 'Dinner', image: '/photo.jpg',
  recipeIngredient: ['1 1/2 cups basmati rice', '1 tbsp coconut oil', '1 onion, diced', '2 tbsp curry powder', '400 ml coconut milk', '1 lime'],
  recipeInstructions: ['Cover the rice with water and simmer for 18 minutes.', 'Meanwhile, fry the onion in the coconut oil for 8 minutes.', 'Stir in the curry powder and coconut milk.', 'Squeeze in the lime and serve over the rice. Leftovers keep for 3 days in the fridge.', 'Enjoy!'].map((text, i) => ({ '@type': 'HowToStep', text, ...(i === 1 && { image: '/photo.jpg' }) })),
};

createServer((req, res) => {
  // Slow enough for a test to see the import's progress.
  if (req.url === '/photo.jpg') return setTimeout(() => res.writeHead(200, { 'content-type': 'image/jpeg' }).end(photo), 700);
  if (req.url === '/blocked') return res.writeHead(403).end();
  if (req.url === '/moved') return res.writeHead(302, { location: '/curry' }).end();
  // The data has one list of ingredients; only the page says what each part is for.
  const [rice, ...curry] = recipe.recipeIngredient.map((i) => `<li>${i}</li>`);
  const data = req.url === '/curry' ? `<script type="application/ld+json">${JSON.stringify(recipe)}</script><h3>Ingredients</h3><h4>For the rice</h4><ul>${rice}</ul><h4>For the curry</h4><ul>${curry.join('')}</ul>` : '';
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<title>Site</title><meta property="og:site_name" content="One Pan Plenty">${data}<h1>Page</h1>`);
}).listen(3101);
