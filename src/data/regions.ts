import type { RegionAnchor } from '../types/spot';

/**
 * Configurable campus/city anchors.
 * Expanding beyond SRM KTR only requires adding a new active entry here
 * (or in the `regions` PostgreSQL table in Phase 4).
 */
export const REGION_ANCHORS: RegionAnchor[] = [
  {
    id: 'reg-srm-ktr',
    slug: 'srm-ktr',
    name: 'SRM University, Kattankulathur',
    shortLabel: 'SRM KTR',
    city: 'Chennai',
    lat: 12.823,
    lng: 80.0444,
    isDefault: true,
    isActive: true,
  },
  {
    id: 'reg-tambaram',
    slug: 'tambaram',
    name: 'Tambaram Station Hub',
    shortLabel: 'Tambaram',
    city: 'Chennai',
    lat: 12.9249,
    lng: 80.1,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'reg-ecr',
    slug: 'ecr-mahabalipuram',
    name: 'ECR & Mahabalipuram Coast',
    shortLabel: 'ECR Coast',
    city: 'Chengalpattu',
    lat: 12.6208,
    lng: 80.1945,
    isDefault: false,
    isActive: true,
  },
];

export function getDefaultRegion(): RegionAnchor {
  return REGION_ANCHORS.find((region) => region.isDefault) ?? REGION_ANCHORS[0];
}
