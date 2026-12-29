import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
const authDomain =
  import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
  (projectId ? `${projectId}.firebaseapp.com` : '');

export const isFirebaseClientConfigured = Boolean(projectId && apiKey && appId);

const existingApp = getApps().find((app) => app.name === '[DEFAULT]');
if (existingApp?.options.projectId && projectId && existingApp.options.projectId !== projectId) {
  throw new Error('Firebase client app project does not match VITE_FIREBASE_PROJECT_ID.');
}

const firebaseApp = isFirebaseClientConfigured
  ? existingApp ?? initializeApp({ apiKey, authDomain, projectId, appId })
  : null;

export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null;
