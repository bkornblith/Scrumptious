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
- **Keep the page simple, or add pictures.** Recipes show only ingredients and steps until you turn pictures on in Settings. Pictures are saved either way.
- **See the whole recipe as a table.** Choose the table layout in Settings to get a row for each ingredient, with boxes that join up where things are combined. Tap a box to read the full step, start its timer or tick it off. Recipes are laid out the traditional way until you change this.
- **Get tips where they help.** Tips sit under the step they belong to, make-ahead notes come before the first step, and storage notes come after the last. Imports leave out tips for other versions of the recipe.

![Cooking a curry: one step ticked off, a timer running, and two steps side by side](docs/cooking.png)

![Brownies as a table: butter is melted, sugar, vanilla and espresso are mixed in, then the eggs, then the dry ingredients, and it all goes in the oven](docs/table.png)

### Share the app

- **Give everyone their own account.** Each person has their own recipes, pictures and settings. An admin adds and removes people.
- **Use it on any device.** It works in the browser on phones and computers, and you can add it to your home screen.

## Good to know about importing

- Some websites block apps from reading their pages. When that happens, Scrumptious says so and lets you type the recipe in instead.
- Recipe pages rarely say which steps overlap, so Scrumptious only puts steps side by side when the wording is clear, such as "meanwhile". You can set this yourself when you edit a recipe.
- The table is worked out from the wording of the steps. When the wording leaves too much open, that recipe is shown the traditional way instead.

## For developers

Scrumptious is built with Next.js and TypeScript, and runs on Vercel. There is no database: everything is a file in a private Cloudflare R2 bucket. `.env.example` lists the settings.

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
- `lib/table.ts` works out the table layout from the steps, with rules only. It returns nothing when it can't trust the result.
- `lib/amounts.ts` scales and converts amounts.

Run the checks:

```sh
npm run typecheck
npm test
npx playwright install chromium && npm run e2e
```

When a change affects what the app does or how it is set up, update this README in the same pull request.

## License

Scrumptious doesn't have a license. You're welcome to read the code, but please ask before you reuse it.
