export type Ingredient = {
  /** Null when the recipe gives no number, as in "a pinch of salt". */
  amount: number | null;
  /** The upper end of a range such as "2 to 3". */
  max?: number;
  /** As the recipe gives it, in one spelling: "cup", "g", "clove". Empty for things simply counted. */
  unit: string;
  name: string;
  /** Whatever else its line said, such as "minced". Only shown when editing. */
  prep?: string;
  /** The part of the recipe it is for, such as "Crust", when the recipe groups its ingredients. */
  section?: string;
};

export type Measurements = 'american' | 'international';
/** How the app looks. Panels unless someone picks another. */
export type Theme = 'panels' | 'sketchbook';
export type Settings = {
  measurements: Measurements;
  /** Whether recipes show their pictures. They are kept either way. */
  pictures: boolean;
  theme: Theme;
};

/**
 * When a step can begin:
 * - 'after': once everything above it is done
 * - 'with': at the same time as the group of steps above it
 * - a step key: straight after that one step, without waiting for the rest
 */
export type Starts = 'after' | 'with' | number;

export type Step = {
  key: number;
  text: string;
  minutes: number;
  /** Runs by itself (simmering, baking), so it gets a timer. */
  handsOff: boolean;
  starts: Starts;
  picture: string;
};

/** Something on the grocery list: an ingredient as its recipe has it, or something typed in. */
export type GroceryItem = Omit<Ingredient, 'section' | 'prep'> & {
  id: string;
  /** The recipe it is for. Missing for something typed in. */
  recipe?: string;
  /** How much of the recipe is being made: 2 is twice as much. */
  scale: number;
  done: boolean;
};

/** A change to the list and not the whole of it, so two phones can use one list at the same time. */
export type GroceryChange = {
  /** Adds these, or replaces those already there. */
  put?: GroceryItem[];
  remove?: string[];
  /** Checks things off, or back on, by id. */
  done?: Record<string, boolean>;
};

export type NoteKind = 'tip' | 'ahead' | 'storage';

/** Something worth knowing that isn't a step: a tip, how far ahead it can be made, or how to keep it. */
export type Note = {
  kind: NoteKind;
  text: string;
  /** Key of the step this comes after in the recipe. Null when it comes before all of them. */
  after: number | null;
};

export type RecipeInput = {
  title: string;
  category: string;
  serves: number;
  minutes: number;
  source: string;
  link: string;
  /** File name of a stored picture, or empty. */
  picture: string;
  ingredients: Ingredient[];
  steps: Step[];
  notes: Note[];
  /** The instructions as the page had them, when it was imported, after the ingredients that were shortened. */
  original?: string[];
};

export type Recipe = RecipeInput & {
  id: string;
  /** New every time it is saved, so a device can tell whether its copy is the latest. Missing until it is next saved for recipes from before there were versions. */
  version?: string;
};

export type Me = { id: string; name: string; admin: boolean };

/** Sent when asking for the library, by every app that moves to new versions by itself. */
export const UPDATES_ITSELF = 'x-updates-itself';

/** Everything the app opens with. The recipes themselves follow, as far as the device doesn't have them yet. */
export type LibraryAnswer = { me: Me; recipes: RecipeSummary[]; groceries: GroceryItem[]; settings: Settings };

/** What the admin sees of someone's account. */
export type UserSummary = { id: string; name: string; admin: boolean; recipes: number };

/** One line of the import's answer: how far it is, then how it ended. The recipe comes again if some of its pictures couldn't be copied. */
export type ImportUpdate =
  | { stage: string; fraction: number }
  | { recipe: Recipe; existed: boolean }
  | { error: string };

/** What the list needs to show, filter and search, without the full recipe. */
export type RecipeSummary = {
  id: string;
  title: string;
  category: string;
  minutes: number;
  source: string;
  link: string;
  ingredients: string[];
  stepCount: number;
  version?: string;
};
