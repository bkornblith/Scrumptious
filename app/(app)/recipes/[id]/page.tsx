import { RecipeView } from '@/components/RecipeView';

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  return <RecipeView id={(await params).id} />;
}
