import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_INITIAL_ADMIN_EMAIL,
  getInitialAdminEmails,
  isVerifiedInitialAdmin,
  resolveSyncedRole,
} from './authRole.ts';

test('getInitialAdminEmails trims quotes, whitespace, casing, and falls back when empty', () => {
  assert.deepEqual(getInitialAdminEmails(undefined), [DEFAULT_INITIAL_ADMIN_EMAIL]);
  assert.deepEqual(getInitialAdminEmails('   '), [DEFAULT_INITIAL_ADMIN_EMAIL]);
  assert.deepEqual(getInitialAdminEmails('""'), [DEFAULT_INITIAL_ADMIN_EMAIL]);
  assert.deepEqual(getInitialAdminEmails(' "AdityaNandan034@Gmail.com" '), [
    'adityanandan034@gmail.com',
  ]);
  assert.deepEqual(getInitialAdminEmails('AdminOne@Example.com, admin2@example.com'), [
    'adminone@example.com',
    'admin2@example.com',
  ]);
});

test('resolveSyncedRole always upgrades existing user matching INITIAL_ADMIN_EMAIL to admin', () => {
  assert.equal(
    resolveSyncedRole(
      'user',
      { email: 'AdityaNandan034@GMAIL.com', email_verified: true },
      'adityanandan034@gmail.com',
    ),
    'admin',
  );
  assert.equal(
    resolveSyncedRole(
      'scout',
      { email: 'adityanandan034@gmail.com', signInProvider: 'google.com' },
      undefined,
    ),
    'admin',
  );
  assert.equal(
    resolveSyncedRole(
      null,
      { email: 'ADITYANANDAN034@gmail.com', email_verified: true },
      '"adityanandan034@gmail.com"',
    ),
    'admin',
  );
});

test('isVerifiedInitialAdmin blocks unverified non-Google emails and preserves other users roles', () => {
  assert.equal(
    isVerifiedInitialAdmin(
      { email: 'adityanandan034@gmail.com', email_verified: false, signInProvider: 'password' },
      'adityanandan034@gmail.com',
    ),
    false,
  );
  assert.equal(
    resolveSyncedRole(
      'user',
      { email: 'adityanandan034@gmail.com', email_verified: false },
      'adityanandan034@gmail.com',
    ),
    'user',
  );
  assert.equal(
    resolveSyncedRole(
      'moderator',
      { email: 'someoneelse@srmist.edu.in', email_verified: true },
      'adityanandan034@gmail.com',
    ),
    'moderator',
  );
  assert.equal(
    resolveSyncedRole(
      null,
      { email: 'student@srmist.edu.in', email_verified: true },
      'adityanandan034@gmail.com',
    ),
    'user',
  );
});
