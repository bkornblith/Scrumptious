import { Suspense } from 'react';
import { NewRecipe } from '@/components/RecipeEditor';

export default function NewRecipePage() {
  return <Suspense><NewRecipe /></Suspense>;
}
