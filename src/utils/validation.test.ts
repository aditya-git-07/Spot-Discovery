import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adminSpotStatusSchema,
  adminUpdateSpotSchema,
  isSafePhotoUrl,
  reviewSubmissionSchema,
  spotSubmissionSchema,
} from './validation.ts';

test('isSafePhotoUrl accepts safe local, https, and bounded webp data URLs', () => {
  assert.equal(isSafePhotoUrl('/src/assets/images/sample.jpg'), true);
  assert.equal(isSafePhotoUrl('https://example.com/photo.webp'), true);
  assert.equal(isSafePhotoUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);
  assert.equal(isSafePhotoUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
});

test('isSafePhotoUrl rejects javascript, http, svg, and oversized data URLs', () => {
  assert.equal(isSafePhotoUrl('javascript:alert(1)'), false);
  assert.equal(isSafePhotoUrl('http://insecure.example/a.jpg'), false);
  assert.equal(isSafePhotoUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafePhotoUrl(`data:image/webp;base64,${'A'.repeat(760_000)}`), false);
});

test('reviewSubmissionSchema defaults stillOpenVote to true and validates rating range', () => {
  const ok = reviewSubmissionSchema.safeParse({
    rating: 5,
    body: 'Great sunset spot with calm wind.',
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.data.stillOpenVote, true);
  }

  const badRating = reviewSubmissionSchema.safeParse({
    rating: 6,
    body: 'Great sunset spot with calm wind.',
  });
  assert.equal(badRating.success, false);
});

test('spotSubmissionSchema requires explicit trespassing confirmation', () => {
  const missingConfirm = spotSubmissionSchema.safeParse({
    name: 'Test Lake Overlook',
    summary: 'Calm sunset spot near campus.',
    description: 'Wide open embankment with easy evening breeze and space to park bikes.',
    locality: 'Potheri',
    categorySlug: 'lakes',
    lat: 12.823,
    lng: 80.0444,
    budgetTier: 'free',
    bestTimeToVisit: '5:30 PM',
    transitNote: '10 min bike ride from main gate.',
    confirmedNotTrespassing: false,
  });
  assert.equal(missingConfirm.success, false);
});

test('adminUpdateSpotSchema validates manual googleRating and googleReviewCount', () => {
  const base = {
    name: 'Hidden Lake',
    summary: 'Quiet quarry lake near Tirusulam.',
    description: 'Calm reflections around golden hour with uneven rocky banks.',
    locality: 'Tirusulam',
    categorySlugs: ['lakes'],
    vibeTags: ['sunset'],
    budgetTier: 'free' as const,
    estimatedSpendText: 'Free',
    bestTimeToVisit: '5:00 PM',
    transitNote: 'Walk from Tirusulam station.',
    verificationStatus: 'unverified' as const,
    lat: 12.97188,
    lng: 80.17497,
  };

  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleRating: 4.5, googleReviewCount: 230 })
      .success,
    true,
  );
  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleRating: 5, googleReviewCount: 0 }).success,
    true,
  );
  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleRating: null, googleReviewCount: null })
      .success,
    true,
  );
  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleRating: 0.9 }).success,
    false,
  );
  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleRating: 5.1 }).success,
    false,
  );
  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleReviewCount: -1 }).success,
    false,
  );
  assert.equal(
    adminUpdateSpotSchema.safeParse({ ...base, googleReviewCount: 12.5 }).success,
    false,
  );
});

test('adminSpotStatusSchema allows published, closed, and archived only', () => {
  assert.equal(adminSpotStatusSchema.safeParse({ publishStatus: 'closed' }).success, true);
  assert.equal(adminSpotStatusSchema.safeParse({ publishStatus: 'archived' }).success, true);
  assert.equal(adminSpotStatusSchema.safeParse({ publishStatus: 'published' }).success, true);
  assert.equal(adminSpotStatusSchema.safeParse({ publishStatus: 'deleted' }).success, false);
  assert.equal(adminSpotStatusSchema.safeParse({ publishStatus: 'pending' }).success, false);
});
