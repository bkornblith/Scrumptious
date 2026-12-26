import { notFound } from 'next/navigation';
import { Screens } from '@/components/Screens';
import { FIXED_PAGES, isPage } from '@/lib/pages';

type Params = { path?: string[] };

export const generateStaticParams = (): Params[] => FIXED_PAGES.map((page) => ({ path: page.split('/').filter(Boolean) }));

/** One page for every address, which holds nothing private. The app shows the right screen, and changes it without coming back here. */
export default async function Page({ params }: { params: Promise<Params> }) {
  const path = `/${((await params).path ?? []).join('/')}`;
  if (!isPage(path)) notFound();
  return <Screens first={path} />;
}
