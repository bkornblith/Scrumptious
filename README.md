# Scrumptious

Keep all your recipes in one place, and import them from any URL. No ads.

Scrumptious is for people who like to cook and are tired of hunting for recipes across a dozen websites.

## What it does

- Stores any number of recipes, each with a name, category, time, source and optional pictures
- Imports a recipe when you paste its link: ingredients, steps, pictures and times
- Shows steps that happen at the same time side by side
- Cooking mode: confirm each step as you finish it, with timers for the hands-off ones
- Scales servings and switches between cups and grams

## Run it

```sh
npm install
npm run dev
```

Without any settings, development keeps recipes in `./.data` and doesn't ask for a password.

## Deploy it

The app runs on Vercel and keeps everything in a private Cloudflare R2 bucket. Set these in the Vercel project (see `.env.example`), then redeploy:

| Setting | What it is |
| --- | --- |
| `APP_PASSWORD` | The password that opens the app |
| `R2_ACCOUNT_ID` | Your Cloudflare account ID |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token with Object Read & Write on the bucket |
| `R2_BUCKET` | The bucket's name |

In production the app stays closed until all of these are set. Preview deployments that use the same bucket share the same recipes.

## How it is built

Next.js and TypeScript, with no database.

- `recipes/<id>.json` in the bucket is one recipe. `index.json` is a summary of all of them, so the list loads in one read. It is updated with conditional writes, and rebuilt from the recipes if it goes missing.
- `pictures/<id>.webp` are the pictures, compressed and shrunk to 1200 pixels at most. Deleting a recipe leaves its pictures in the bucket, so that undo works.
- `lib/plan.ts` turns steps into lanes that run at the same time.
- `lib/server/import/` reads recipe pages: schema.org data first, then headings and lists. Pages rarely say which steps overlap, so it only guesses from clear signs such as "meanwhile".
- Cooking progress lives in the browser.

## Test it

```sh
npm run typecheck
npm test
npx playwright install chromium && npm run e2e
```
