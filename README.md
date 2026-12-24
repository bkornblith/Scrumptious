# Scrumptious

Keep all your recipes in one place, and import them from any URL. No ads.

Scrumptious is for people who like to cook and are tired of hunting for recipes across a dozen websites.

## What it does

- Stores any number of recipes, each with a name, category, time, source and optional pictures
- Imports a recipe when you paste its link: ingredients, steps, pictures and times
- Shows steps that happen at the same time side by side
- Cooking mode: confirm each step as you finish it, with timers for the hands-off ones
- Scales servings, and shows amounts in American or International measurements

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
| `APP_PASSWORD` | Ben’s password. Ben is the admin |
| `R2_ACCOUNT_ID` | Your Cloudflare account ID |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token with Object Read & Write on the bucket |
| `R2_BUCKET` | The bucket's name |
| `CLOUDFLARE_AI_TOKEN` | Optional. A Cloudflare API token with the Workers AI permission, for better imports |

In production the app stays closed until all but the optional one are set. Preview deployments that use the same bucket share the same recipes and users.

Sign in as Ben with that password, then open Settings > Manage users to add people, set their passwords or delete them. Everyone has their own recipes, pictures and measurements setting.

## How it is built

Next.js and TypeScript, with no database.

- `recipes/<id>.json` in the bucket is one recipe. `index.json` is a summary of all of them, so the list loads in one read. It is updated with conditional writes, and rebuilt from the recipes if it goes missing.
- `pictures/<id>.webp` are the pictures, compressed and shrunk to 1200 pixels at most. They are deleted along with their recipe.
- `users.json` holds everyone but Ben, with scrypt hashes of their passwords. Their files are laid out the same way under `users/<id>/`; Ben’s are at the top of the bucket. Deleting a user deletes their files.
- `lib/plan.ts` turns steps into lanes that run at the same time.
- `lib/server/import/` reads recipe pages: schema.org data first, then headings and lists. The recipe's own steps are kept (`steps.ts`), cut only where one holds two waits that each need a timer; tips, make-ahead and storage are kept as notes, and tips that don't help to make the recipe as written, such as other versions or older amounts, are left out (`lines.ts`). Sentences the rules are unsure of are labelled by Cloudflare's Workers AI (`label.ts`), which only labels and never rewrites, splits or joins steps. Its prompt describes how steps are made, so change the two together. If it doesn't answer within 5 seconds, or the free daily allowance is used up, the rules decide. Pages rarely say which steps overlap, so it only guesses from clear signs such as "meanwhile".
- Cooking progress lives in the browser.

## Test it

```sh
npm run typecheck
npm test
npx playwright install chromium && npm run e2e
```
