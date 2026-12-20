import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNameSimilarity,
  findPotentialDuplicates,
  normalizeSpotName,
} from './duplicates.ts';

const EXISTING = [
  {
    id: '1',
    name: 'Hidden Lake – Tirusulam',
    slug: 'hidden-lake-tirusulam',
    lat: 12.9688,
    lng: 80.165,
    regionId: '1',
  },
  {
    id: '2',
    name: 'Kondangi Hills',
    slug: 'kondangi-hills',
    lat: 12.712,
    lng: 79.998,
    regionId: '1',
  },
  {
    id: '3',
    name: 'Patna Marine Drive',
    slug: 'patna-marine-drive',
    lat: 25.62,
    lng: 85.14,
    regionId: '2',
  },
];

describe('duplicate spot detection (300m + fuzzy name)', () => {
  it('ignores generic suffixes like Lake, Hills, Viewpoint when normalizing', () => {
    assert.equal(normalizeSpotName('Kondangi Hills Viewpoint'), 'kondangi');
    assert.equal(normalizeSpotName('Kondangi Hill'), 'kondangi');
    assert.ok(computeNameSimilarity('Kondangi Hills Viewpoint', 'Kondangi Hill') >= 0.99);
  });

  it('flags spots within 300 m even when names differ', () => {
    // ~220 m east of Hidden Lake – Tirusulam
    const matches = findPotentialDuplicates(
      { name: 'Secret Quarry Pool', lat: 12.9688, lng: 80.167, regionId: '1' },
      EXISTING,
    );
    assert.equal(matches.length, 1);
    assert.equal(matches[0].spot.slug, 'hidden-lake-tirusulam');
    assert.equal(matches[0].reason, 'distance');
    assert.ok(matches[0].distanceMeters <= 300);
  });

  it('flags strong fuzzy name matches inside the same region even beyond 300 m', () => {
    const matches = findPotentialDuplicates(
      { name: 'Kondangi Hill Viewpoint', lat: 12.725, lng: 80.01, regionId: '1' },
      EXISTING,
    );
    assert.equal(matches.length, 1);
    assert.equal(matches[0].spot.slug, 'kondangi-hills');
    assert.equal(matches[0].reason, 'name');
  });

  it('does not cross-flag similar names in a different region', () => {
    const matches = findPotentialDuplicates(
      { name: 'Kondangi Hill Point', lat: 25.6, lng: 85.1, regionId: '2' },
      EXISTING,
    );
    assert.equal(matches.length, 0);
  });

  it('flags both when both proximity and name match and excludes self ID', () => {
    const matches = findPotentialDuplicates(
      { name: 'Hidden Tirusulam Lake', lat: 12.969, lng: 80.1652, regionId: '1' },
      EXISTING,
    );
    assert.equal(matches[0].reason, 'both');

    const excluded = findPotentialDuplicates(
      { name: 'Hidden Tirusulam Lake', lat: 12.969, lng: 80.1652, regionId: '1', excludeSpotId: '1' },
      EXISTING,
    );
    assert.equal(excluded.length, 0);
  });
});
