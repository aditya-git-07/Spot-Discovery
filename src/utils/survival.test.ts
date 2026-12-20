import test from 'node:test';
import assert from 'node:assert/strict';
import type { SpotWithDistance } from '../types/spot.ts';
import {
  formatVerifiedMonthYear,
  getQuickTagTone,
  hasSurvivalDetails,
  normalizeQuickTags,
  parseOptionalDate,
  toDateInputValue,
} from './survival.ts';
import { buildSpotShareText } from './share.ts';
import {
  DEFAULT_FILTERS,
  buildFilterSearchParams,
  countActiveFilters,
  filterAndSortSpots,
  matchesTripIntent,
  parseFiltersFromSearchParams,
} from './filters.ts';

const baseSpot: SpotWithDistance = {
  id: '1',
  slug: 'aappur-hill',
  regionId: '1',
  name: 'Oushadhagiri Hill Temple',
  summary: 'Peaceful hilltop view near SRM KTR.',
  description: 'Nice short ride from campus with panoramic hill views.',
  categorySlugs: ['viewpoints'],
  vibeTags: ['peaceful'],
  lat: 12.8024,
  lng: 79.9831,
  locality: 'Aappur',
  googlePlaceId: null,
  budgetTier: 'under_200',
  estimatedSpendText: 'Under ₹200',
  entryFeeText: null,
  openingHoursText: null,
  bestTimeToVisit: '6:00 AM – 9:00 AM or 4:30 PM – 6:00 PM',
  recommendedModes: ['bike', 'bus'],
  transitNote: 'Direct bus from Potheri',
  accessibilityNote: 'Stepped climb',
  safetyWarning: null,
  isTrending: true,
  isGoldenHour: true,
  verificationStatus: 'scout_verified',
  publishStatus: 'published',
  source: 'campus_scout',
  isPlaceholder: false,
  lastConfirmedOpenAt: '2026-12-10T00:00:00.000Z',
  lastVerifiedAt: '2026-12-15T00:00:00.000Z',
  returnDeadline: 'Leave by 5:45 PM for hostel curfew',
  roundTripBudgetPp: 'Under ₹160/person',
  mobileSignal: 'Patchy',
  shadeSeating: 'Limited',
  waterWashroom: 'None',
  sunsetSafety: 'Leave by sunset',
  seasonStatusNote: 'Breezy right now; rocky path after rain.',
  quickTags: ['Worth the Commute', 'Dry Season Warning'],
  createdAt: '2026-12-01T00:00:00.000Z',
  photos: [],
  reviews: [],
  googleRatingLive: null,
  googleReviewCountLive: null,
  distanceKm: 7.0,
};

test('formatVerifiedMonthYear, toDateInputValue, and parseOptionalDate handle valid and empty dates', () => {
  assert.equal(formatVerifiedMonthYear('2026-12-15T00:00:00.000Z'), 'Dec 2026');
  assert.equal(formatVerifiedMonthYear(null), null);
  assert.equal(formatVerifiedMonthYear('not-a-date'), null);
  assert.equal(toDateInputValue('2026-12-15T00:00:00.000Z'), '2026-12-15');
  assert.equal(toDateInputValue(''), '');
  assert.equal(parseOptionalDate('2026-12-15')?.toISOString(), '2026-12-15T00:00:00.000Z');
  assert.equal(parseOptionalDate(''), null);
});

test('hasSurvivalDetails, getQuickTagTone, and normalizeQuickTags behave cleanly', () => {
  assert.equal(hasSurvivalDetails(baseSpot), true);
  assert.equal(
    hasSurvivalDetails({
      returnDeadline: null,
      roundTripBudgetPp: '',
      mobileSignal: null,
      shadeSeating: null,
      waterWashroom: null,
      sunsetSafety: null,
    }),
    false,
  );
  assert.equal(getQuickTagTone('Worth the Commute'), 'lime');
  assert.equal(getQuickTagTone('Dry Season Warning'), 'coral');
  assert.equal(getQuickTagTone('Crowded on weekends'), 'amber');
  assert.deepEqual(
    normalizeQuickTags(' Worth the Commute , low crowd , worth the commute , '),
    ['Worth the Commute', 'low crowd'],
  );
});

test('buildSpotShareText produces WhatsApp weekend plan with verified date, budget, return deadline, URL, and Maps link', () => {
  const msg = buildSpotShareText({
    spot: baseSpot,
    regionLabel: 'SRM KTR',
    url: 'https://spotdiscovery.app/spots/aappur-hill',
  });
  assert.match(msg, /Oushadhagiri Hill Temple · Verified Dec 2026/);
  assert.match(msg, /SRM KTR/);
  assert.match(msg, /Under ₹160\/person/);
  assert.match(msg, /Leave by 5:45 PM for hostel curfew/);
  assert.match(msg, /Direct bus from Potheri/);
  assert.match(msg, /https:\/\/spotdiscovery\.app\/spots\/aappur-hill/);
  assert.match(msg, /https:\/\/www\.google\.com\/maps\/dir\//);
});

test('matchesTripIntent and filter URL sync work across all 4 trip intents', () => {
  const priceyCarSpot: SpotWithDistance = {
    ...baseSpot,
    id: '2',
    budgetTier: '500_1500',
    roundTripBudgetPp: '₹600–₹800/person',
    recommendedModes: ['car'],
    isGoldenHour: false,
    bestTimeToVisit: '12:00 PM – 3:00 PM',
    name: 'Mall Spot',
    vibeTags: [],
    quickTags: [],
  };

  assert.equal(matchesTripIntent(baseSpot, 'under_200'), true);
  assert.equal(matchesTripIntent(priceyCarSpot, 'under_200'), false);

  assert.equal(matchesTripIntent(baseSpot, 'easy_transit'), true);
  assert.equal(matchesTripIntent(priceyCarSpot, 'easy_transit'), false);

  assert.equal(matchesTripIntent(baseSpot, 'sunset'), true);
  assert.equal(matchesTripIntent(priceyCarSpot, 'sunset'), false);

  assert.equal(matchesTripIntent(baseSpot, 'sunrise'), true);
  assert.equal(matchesTripIntent(priceyCarSpot, 'sunrise'), false);

  const filtered = filterAndSortSpots([baseSpot, priceyCarSpot], {
    ...DEFAULT_FILTERS,
    intent: 'under_200',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '1');

  assert.equal(countActiveFilters({ ...DEFAULT_FILTERS, intent: 'sunset' }), 1);
  const params = buildFilterSearchParams({ ...DEFAULT_FILTERS, intent: 'sunrise' });
  assert.equal(params.get('intent'), 'sunrise');
  assert.equal(parseFiltersFromSearchParams(params.toString()).intent, 'sunrise');
  assert.equal(parseFiltersFromSearchParams('?intent=invalid').intent, null);
});
