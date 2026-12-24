<img src="public/icon-192.png" alt="" width="72">

# Scrumptious

**All your recipes in one place, imported from any website. No ads.**

Scrumptious is a recipe app for people who like to cook. Paste a link and it saves the recipe without the rest of the page: just the ingredients, the steps and the pictures. When you're ready to cook, it walks you through the steps and runs the timers.

![The recipe list, with search and filters for category, time and source](docs/recipes.png)

## What you can do

### Save recipes

- **Import from a link.** Paste a recipe's address and Scrumptious saves its ingredients, steps, times and pictures, with a link back to the original.
- **Write your own.** Add a family recipe by hand, with a picture for the dish and for each step if you like.
- **Change anything.** Edit or delete any recipe, including imported ones. The original wording of an imported recipe's instructions is kept, so you can always check it.

### Find them again

- **Search** by name or ingredient.
- **Filter** by category, time or source, and sort the list by any of them.

### Cook from them

- **Tick off steps as you go.** Each step shows the amounts it needs, and your place is kept if you close the page.
- **Start a timer from a step.** Several can run at once, and the recipe list tells you when one is up.
- **See what to do at the same time.** Steps that overlap, such as simmering rice while you fry onions, sit side by side.
- **Cook for more or fewer people.** Change the servings and the amounts follow.
- **Use the measurements you know.** Choose American (cups, spoons and pounds) or International (grams and milliliters). Converted amounts that are estimates are marked with ~.
- **Get tips where they help.** Tips sit under the step they belong to, make-ahead notes come before the first step, and storage notes come after the last.

![Cooking a curry: one step ticked off, a timer running, and two steps side by side](docs/cooking.png)

### Share the app

- **Give everyone their own account.** Each person has their own recipes, pictures and settings. An admin adds and removes people.
- **Use it on any device.** It works in the browser on phones and computers, and you can add it to your home screen.

## Good to know about importing

- Some websites block apps from reading their pages. When that happens, Scrumptious says so and lets you type the recipe in instead.
- Recipe pages rarely say which steps overlap, so Scrumptious only puts steps side by side when the wording is clear, such as "meanwhile". You can set this yourself when you edit a recipe.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/bkornblith/scrumptious.git
cd scrumptious
npm install
npm run dev
```

Then open http://localhost:3000. There is nothing to set up: recipes are saved in a `.data` folder, and you don't need a password.

## Put your own copy online

Scrumptious runs on [Vercel](https://vercel.com) and keeps recipes and pictures in a private [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket.

1. Fork this repository and import it into Vercel.
2. In Cloudflare, create an R2 bucket and an API token with Object Read & Write access to it.
3. Add these environment variables to the Vercel project, then redeploy:

   | Variable | Value |
   | --- | --- |
   | `APP_PASSWORD` | The admin's password. Pick a long one |
   | `R2_ACCOUNT_ID` | Your Cloudflare account ID |
   | `R2_ACCESS_KEY_ID` | From the R2 API token |
   | `R2_SECRET_ACCESS_KEY` | From the R2 API token |
   | `R2_BUCKET` | The bucket's name |
   | `CLOUDFLARE_AI_TOKEN` | Optional. A Cloudflare API token with the Workers AI permission, which helps imports tell steps from tips |

4. Sign in as the admin. The admin's username is set by `ADMIN` in `lib/server/users.ts`, so change it there to your own.
5. Open Settings > Manage users to add other people.

The app stays closed until every variable except the optional one is set. Preview deployments that use the same bucket share its recipes and users.

## For developers

Scrumptious is built with Next.js and TypeScript. There is no database: everything is a file in the bucket.

| Where | What |
| --- | --- |
| `recipes/<id>.json` | One recipe. `index.json` summarizes them all, so the list loads in one read, and is rebuilt if it goes missing |
| `pictures/<id>.webp` | Pictures, shrunk to 1200 pixels at most. They are deleted along with their recipe |
| `users.json` | Everyone but the admin, with scrypt hashes of their passwords |
| `users/<id>/` | Each user's own recipes, pictures and settings. The admin's are at the top of the bucket |

Cooking progress is kept in the browser.

The code that does the most work:

- `lib/server/import/` reads recipe pages: schema.org data first, then headings and lists. Rules sort the text into steps and notes. If `CLOUDFLARE_AI_TOKEN` is set, Workers AI labels the sentences the rules are unsure of. It never rewrites them, and the rules decide if it doesn't answer within 5 seconds.
- The AI prompt in `label.ts` describes how `steps.ts` makes steps, so change the two together.
- `lib/plan.ts` works out which steps run at the same time.
- `lib/amounts.ts` scales and converts amounts.

Run the checks:

```sh
npm run typecheck
npm test
npx playwright install chromium && npm run e2e
```

When a change affects what the app does or how it is set up, update this README in the same pull request.
