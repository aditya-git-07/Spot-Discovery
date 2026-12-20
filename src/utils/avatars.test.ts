import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_CATALOG,
  AVATAR_IDS,
  ensureAssignedAvatarId,
  isValidAvatarId,
  pickRandomAvatarId,
  resolveAvatarId,
} from './avatars.ts';
import { profileUpdateSchema } from './validation.ts';

describe('avatars catalog and assignment', () => {
  it('defines exactly 12 unique dark-aesthetic avatars', () => {
    assert.equal(AVATAR_IDS.length, 12);
    assert.equal(AVATAR_CATALOG.length, 12);
    assert.equal(new Set(AVATAR_IDS).size, 12);
  });

  it('assigns random avatars across the 12-item range and preserves existing valid IDs', () => {
    assert.equal(pickRandomAvatarId(() => 0), AVATAR_IDS[0]);
    assert.equal(pickRandomAvatarId(() => 0.5), AVATAR_IDS[6]);
    assert.equal(pickRandomAvatarId(() => 0.999), AVATAR_IDS[11]);

    // First sign-in with null/invalid avatar assigns one
    assert.equal(ensureAssignedAvatarId(null, () => 0.25), AVATAR_IDS[3]);
    assert.equal(ensureAssignedAvatarId('unknown_id', () => 0.999), AVATAR_IDS[11]);

    // Subsequent sign-in preserves already assigned valid avatar
    assert.equal(ensureAssignedAvatarId('sunset_compass', () => 0), 'sunset_compass');
  });

  it('resolves invalid or missing avatars deterministically for UI rendering', () => {
    assert.equal(isValidAvatarId('night_rider'), true);
    assert.equal(isValidAvatarId('not_real'), false);
    assert.equal(resolveAvatarId('prism_lens', 'user-1'), 'prism_lens');
    const a = resolveAvatarId(null, 'user-42');
    const b = resolveAvatarId(null, 'user-42');
    assert.equal(a, b);
    assert.equal(isValidAvatarId(a), true);
  });

  it('validates PATCH /api/me/profile payloads strictly', () => {
    const valid = profileUpdateSchema.safeParse({
      displayName: 'Aditya N.',
      avatarId: 'neon_owl',
    });
    assert.equal(valid.success, true);

    assert.equal(
      profileUpdateSchema.safeParse({ displayName: 'A', avatarId: 'neon_owl' }).success,
      false,
    );
    assert.equal(
      profileUpdateSchema.safeParse({ displayName: 'Aditya', avatarId: 'bad_avatar' }).success,
      false,
    );
    assert.equal(
      profileUpdateSchema.safeParse({
        displayName: 'Aditya',
        avatarId: 'neon_owl',
        role: 'admin',
      }).success,
      false,
    );
  });
});
