import { EditRecipe } from '@/components/RecipeEditor';

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  return <EditRecipe id={(await params).id} />;
}
