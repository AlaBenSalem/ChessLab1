import { FieldValue, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getFirebaseServices } from '../config/firebase.js';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string | null;
  photoURL: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastLoginAt: string | null;
  role: 'user' | 'admin';
  rating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  settings?: Record<string, unknown>;
}

/** Auth claims are a safe read-only fallback; they never grant elevated roles. */
export function profileFromAuth(decodedToken: DecodedIdToken): UserProfile {
  const email = typeof decodedToken.email === 'string' ? decodedToken.email : null;
  const name = typeof decodedToken.name === 'string' ? decodedToken.name.trim() : '';
  return {
    uid: decodedToken.uid,
    displayName: name || email?.split('@')[0] || 'ChessLab player',
    email,
    photoURL: typeof decodedToken.picture === 'string' ? decodedToken.picture : null,
    createdAt: null,
    updatedAt: null,
    lastLoginAt: typeof decodedToken.auth_time === 'number'
      ? new Date(decodedToken.auth_time * 1000).toISOString()
      : null,
    role: 'user',
    rating: 1200,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
  };
}

function asIsoDate(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return null;
}

function publicProfile(uid: string, data: DocumentData): UserProfile {
  const numberOr = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;

  return {
    uid,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'ChessLab player',
    email: typeof data.email === 'string' ? data.email : null,
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
    createdAt: asIsoDate(data.createdAt),
    updatedAt: asIsoDate(data.updatedAt),
    lastLoginAt: asIsoDate(data.lastLoginAt),
    role: data.role === 'admin' ? 'admin' : 'user',
    rating: numberOr(data.rating, 1200),
    gamesPlayed: numberOr(data.gamesPlayed, 0),
    wins: numberOr(data.wins, 0),
    losses: numberOr(data.losses, 0),
    draws: numberOr(data.draws, 0),
    ...(data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
      ? { settings: data.settings as Record<string, unknown> }
      : {}),
  };
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Firebase is not configured.');

  const snapshot = await firebase.firestore.collection('users').doc(uid).get();
  return snapshot.exists ? publicProfile(uid, snapshot.data()!) : null;
}

export async function syncUserProfile(
  decodedToken: DecodedIdToken,
  requestedDisplayName?: string,
): Promise<UserProfile> {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Firebase is not configured.');

  const authUser = await firebase.auth.getUser(decodedToken.uid);
  const displayName =
    requestedDisplayName?.trim() ||
    authUser.displayName?.trim() ||
    authUser.email?.split('@')[0] ||
    'ChessLab player';

  if (requestedDisplayName && authUser.displayName !== displayName) {
    await firebase.auth.updateUser(decodedToken.uid, { displayName });
  }

  const profileRef = firebase.firestore.collection('users').doc(decodedToken.uid);
  await firebase.firestore.runTransaction(async (transaction) => {
    const existing = await transaction.get(profileRef);
    const now = FieldValue.serverTimestamp();
    const accountFields = {
      uid: decodedToken.uid,
      displayName,
      ...((authUser.email ?? decodedToken.email)
        ? { email: authUser.email ?? decodedToken.email }
        : {}),
      ...(authUser.photoURL ? { photoURL: authUser.photoURL } : {}),
      updatedAt: now,
      lastLoginAt: now,
    };

    if (existing.exists) {
      // Merge only account-owned fields; preserve role, rating, and statistics.
      transaction.set(profileRef, accountFields, { merge: true });
      return;
    }

    transaction.create(profileRef, {
      ...accountFields,
      createdAt: now,
      email: authUser.email ?? decodedToken.email ?? null,
      photoURL: authUser.photoURL ?? null,
      role: 'user',
      rating: 1200,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    });
  });

  const saved = await profileRef.get();
  if (!saved.exists) throw new Error('Profile was not available after save.');
  return publicProfile(decodedToken.uid, saved.data()!);
}
