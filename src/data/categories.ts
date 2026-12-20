import type { SpotCategory } from '../types/spot';

/**
 * Configurable category taxonomy.
 * UI tabs and filters render from this list rather than hardcoded labels.
 */
export const SPOT_CATEGORIES: SpotCategory[] = [
  { id: 'cat-viewpoints', slug: 'viewpoints', name: 'Viewpoints', sortOrder: 1, isActive: true },
  { id: 'cat-cafes', slug: 'cafes', name: 'Cafes', sortOrder: 2, isActive: true },
  { id: 'cat-lakes', slug: 'lakes', name: 'Lakes', sortOrder: 3, isActive: true },
  { id: 'cat-waterfalls', slug: 'waterfalls', name: 'Waterfalls', sortOrder: 4, isActive: true },
  { id: 'cat-photography', slug: 'photography', name: 'Photography', sortOrder: 5, isActive: true },
  { id: 'cat-heritage', slug: 'heritage', name: 'Heritage', sortOrder: 6, isActive: true },
  { id: 'cat-nature', slug: 'nature-trails', name: 'Nature Trails', sortOrder: 7, isActive: true },
  { id: 'cat-weekend', slug: 'weekend', name: 'Weekend', sortOrder: 8, isActive: true },
];

export function getCategoryName(slug: string): string {
  const match = SPOT_CATEGORIES.find((cat) => cat.slug === slug);
  return match ? match.name : slug;
}
