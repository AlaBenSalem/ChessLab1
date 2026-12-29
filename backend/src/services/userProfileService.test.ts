import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { profileFromAuth } from './userProfileService.js';

describe('Auth-backed profile fallback', () => {
  it('uses verified identity claims and never grants an elevated role', () => {
    const token = {
      uid: 'firebase-user-123',
      email: 'player@example.com',
      name: 'Player',
      picture: 'https://example.test/avatar.png',
      auth_time: 1_767_000_000,
    } as unknown as DecodedIdToken;

    assert.deepEqual(profileFromAuth(token), {
      uid: 'firebase-user-123',
      displayName: 'Player',
      email: 'player@example.com',
      photoURL: 'https://example.test/avatar.png',
      createdAt: null,
      updatedAt: null,
      lastLoginAt: new Date(1_767_000_000_000).toISOString(),
      role: 'user',
      rating: 1200,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    });
  });

  it('falls back safely when optional claims are absent', () => {
    const profile = profileFromAuth({ uid: 'bare-user' } as DecodedIdToken);
    assert.equal(profile.displayName, 'ChessLab player');
    assert.equal(profile.email, null);
    assert.equal(profile.role, 'user');
  });
});
