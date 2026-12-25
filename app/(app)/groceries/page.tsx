import { Suspense } from 'react';
import { GroceryList } from '@/components/GroceryList';

export default function Groceries() {
  return <Suspense><GroceryList /></Suspense>;
}
