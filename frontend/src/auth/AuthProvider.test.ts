import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { ensureProfile } from './AuthProvider';

afterEach(() => vi.unstubAllGlobals());

const user = {
  displayName: 'Chess player',
  getIdToken: vi.fn().mockResolvedValue('test-token'),
} as unknown as User;

describe('auth profile synchronization', () => {
  it('does not write an existing profile during sign-in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await ensureProfile(user);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/api/auth/me');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
  });

  it('creates a profile only when the authenticated user has none', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 404 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await ensureProfile(user);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/api/auth/profile');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST');
  });

  it('uses an Auth-backed fallback when Firestore is unavailable and does not retry writes automatically', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      profilePending: true,
      profileSyncReason: 'unavailable',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await ensureProfile(user);

    expect(result.profilePending).toBe(true);
    expect(result.profileSyncReason).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
  });

  it('creates the profile when /me reports a missing Firestore document', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
      user: { uid: 'firebase-user-123', displayName: 'Chess player', role: 'user' },
      profilePending: true,
      profileSyncReason: 'missing',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        user: { uid: 'firebase-user-123', displayName: 'Chess player', role: 'user' },
        profilePending: false,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await ensureProfile(user);

    expect(result.profilePending).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/api/auth/profile');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST');
  });

  it('uses the stored profile without attempting a profile write', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      user: { uid: 'firebase-user-123', role: 'user' },
      profilePending: false,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await ensureProfile(user);

    expect(result.profilePending).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
  });

  it('refreshes a rejected ID token and retries profile sync once without signing out', async () => {
    const getIdToken = vi.fn()
      .mockResolvedValueOnce('cached-token')
      .mockResolvedValueOnce('fresh-token');
    const currentUser = { ...user, getIdToken } as unknown as User;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'The session is invalid or expired.' } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ profilePending: false }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await ensureProfile(currentUser);

    expect(result.profilePending).toBe(false);
    expect(getIdToken.mock.calls).toEqual([[false], [true]]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer cached-token');
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Authorization')).toBe('Bearer fresh-token');
  });

  it('does not loop if the explicitly refreshed token is also rejected', async () => {
    const getIdToken = vi.fn().mockResolvedValue('rejected-token');
    const currentUser = { ...user, getIdToken } as unknown as User;
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'The session is invalid or expired.' } }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(ensureProfile(currentUser)).rejects.toThrow('The session is invalid or expired.');
    expect(getIdToken.mock.calls).toEqual([[false], [true]]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not automatically retry a quota or backend failure', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'profile_setup_failed', message: 'Profile unavailable.' },
    }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(ensureProfile(user)).rejects.toThrow('Profile unavailable.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
