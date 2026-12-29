import 'dotenv/config';
import { getFirebaseServices, isFirebaseConfigured } from '../config/firebase.js';

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }

  const code = error.code;
  return typeof code === 'string' || typeof code === 'number'
    ? String(code)
    : undefined;
}

async function verifyFirebase(): Promise<void> {
  if (!isFirebaseConfigured()) {
    console.error('Firebase is not configured.');
    process.exitCode = 1;
    return;
  }

  let firebase;
  try {
    firebase = getFirebaseServices();
    if (!firebase) {
      console.error('Firebase is not configured.');
      process.exitCode = 1;
      return;
    }
    console.info('Firebase credentials loaded and Admin initialized.');
  } catch {
    console.error(
      'Firebase credentials could not be loaded or Admin could not be initialized. Check the configured credential path and project settings.',
    );
    process.exitCode = 1;
    return;
  }

  if (!firebase.projectId) {
    console.error(
      'Firebase Admin initialized, but the project ID could not be determined.',
    );
    process.exitCode = 1;
    return;
  }

  console.info(`Firebase project ID: ${firebase.projectId}`);

  try {
    await firebase.app.options.credential?.getAccessToken();
    console.info('Firebase Admin authenticated successfully.');
  } catch (error) {
    const code = errorCode(error);
    console.error(
      `Firebase Admin authentication failed${code ? ` (code: ${code})` : ''}. Check the service account status and credentials.`,
    );
    process.exitCode = 1;
    return;
  }

  try {
    await firebase.firestore.listCollections();
    console.info('Firestore connected successfully (read-only check passed).');
    const candidates = await firebase.firestore.collection('puzzles')
      .where('rating', '>=', 0)
      .where('rating', '<=', 4000)
      .orderBy('rating')
      .limit(1)
      .get();
    console.info(`Production puzzle query succeeded; documents returned: ${candidates.size}.`);
    if (candidates.docs[0]) {
      console.info(`Puzzle fields available: ${Object.keys(candidates.docs[0].data()).sort().join(', ')}.`);
    }
    const themedCandidates = await firebase.firestore.collection('puzzles')
      .where('rating', '>=', 0)
      .where('rating', '<=', 4000)
      .where('themes', 'array-contains', 'fork')
      .orderBy('rating')
      .limit(1)
      .get();
    console.info(`Production themed puzzle query succeeded; documents returned: ${themedCandidates.size}.`);
  } catch (error) {
    const code = errorCode(error);
    if (code === '7' || code === 'permission-denied') {
      console.error(
        'Firebase Admin authenticated, but Firestore denied the read (permission denied). Check that Firestore is provisioned and the service account has permission to list collections.',
      );
    } else {
      console.error(
        `Firebase Admin authenticated, but the Firestore read failed${code ? ` (code: ${code})` : ''}. Check Firestore availability and service account permissions.`,
      );
    }
    process.exitCode = 1;
  }
}

await verifyFirebase();
