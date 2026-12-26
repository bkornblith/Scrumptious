import { Screens } from '@/components/Screens';
import { ANY_RECIPE, FIXED_PAGES } from '@/lib/pages';

type Params = { path?: string[] };

/** Every address there is gets its page when the app is built (see next.config.ts for recipes), so none takes work from the server. */
export const dynamicParams = false;
export const generateStaticParams = (): Params[] => [...FIXED_PAGES, ...ANY_RECIPE].map((page) => ({ path: page.split('/').filter(Boolean) }));

/** One page for every address, which holds nothing private. The app shows the right screen, and changes it without coming back here. */
export default async function Page({ params }: { params: Promise<Params> }) {
  return <Screens first={`/${((await params).path ?? []).join('/')}`} />;
}
