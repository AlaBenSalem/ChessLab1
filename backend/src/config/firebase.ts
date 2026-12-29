import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type AppOptions,
  type App,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

type FirebaseServices = {
  app: App;
  auth: Auth;
  firestore: Firestore;
  projectId: string | undefined;
};

let services: FirebaseServices | undefined;

type FirebaseCredential = NonNullable<AppOptions['credential']>;

interface FirebaseCredentialDependencies {
  applicationDefault: () => FirebaseCredential;
  cert: (serviceAccount: Record<string, unknown>) => FirebaseCredential;
  readFile: (path: string) => string;
}

const defaultCredentialDependencies: FirebaseCredentialDependencies = {
  applicationDefault,
  cert: serviceAccount => cert(serviceAccount as Parameters<typeof cert>[0]),
  readFile: path => readFileSync(path, 'utf8'),
};

/**
 * Resolve credentials without logging credential data. On Render, configure
 * FIREBASE_SERVICE_ACCOUNT_PATH with the mounted path of a Render Secret File.
 * Cloud Run can omit it and continue using its attached identity through ADC.
 */
export function resolveFirebaseAdminOptions(
  env: NodeJS.ProcessEnv = process.env,
  dependencies: FirebaseCredentialDependencies = defaultCredentialDependencies,
): AppOptions | undefined {
  const serviceAccountPath = env.FIREBASE_SERVICE_ACCOUNT_PATH;
  const projectId = env.FIREBASE_PROJECT_ID;
  const clientEmail = env.FIREBASE_CLIENT_EMAIL;
  const privateKey = env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const hasInlineCredentials = Boolean(projectId || clientEmail || privateKey);
  const authEmulatorHost = env.FIREBASE_AUTH_EMULATOR_HOST;
  const firestoreEmulatorHost = env.FIRESTORE_EMULATOR_HOST;
  const emulatorTest =
    env.NODE_ENV === 'test' &&
    projectId === 'demo-chesslab' &&
    Boolean(authEmulatorHost && firestoreEmulatorHost);

  if ((authEmulatorHost || firestoreEmulatorHost) && !emulatorTest) {
    throw new Error('Firebase emulator host variables must be unset for Production local development.');
  }

  if (emulatorTest) return { projectId };

  if (serviceAccountPath) {
    let serviceAccount: Record<string, unknown>;
    try {
      const path = resolve(process.cwd(), serviceAccountPath);
      serviceAccount = JSON.parse(dependencies.readFile(path)) as Record<string, unknown>;
      if (
        typeof serviceAccount.project_id !== 'string' ||
        typeof serviceAccount.client_email !== 'string' ||
        typeof serviceAccount.private_key !== 'string'
      ) {
        throw new Error('Invalid service account fields.');
      }
    } catch {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT_PATH must point to a readable, valid Firebase Admin service account JSON file.',
      );
    }

    if (projectId && serviceAccount.project_id !== projectId) {
      throw new Error('FIREBASE_PROJECT_ID does not match the service account project.');
    }

    try {
      return {
        credential: dependencies.cert({
          projectId: serviceAccount.project_id as string,
          clientEmail: serviceAccount.client_email as string,
          privateKey: serviceAccount.private_key as string,
        }),
        projectId: projectId ?? (serviceAccount.project_id as string),
      };
    } catch {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT_PATH contains an invalid Firebase Admin service account file.',
      );
    }
  }

  // Cloud Run supplies ADC through its attached service identity when no file
  // path is configured.
  if (env.NODE_ENV === 'production') {
    return {
      credential: dependencies.applicationDefault(),
      ...(projectId ? { projectId } : {}),
    };
  }

  if (hasInlineCredentials) {
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        'Firebase inline credentials require FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.',
      );
    }

    return {
      credential: dependencies.cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
    };
  }

  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    return { credential: dependencies.applicationDefault() };
  }

  return undefined;
}

function createFirebaseApp(): App | undefined {
  const options = resolveFirebaseAdminOptions();
  return options ? initializeApp(options) : undefined;
}

export function getFirebaseServices(): FirebaseServices | undefined {
  if (services) return services;

  const app = getApps().find((candidate) => candidate.name === '[DEFAULT]') ?? createFirebaseApp();
  if (!app) return undefined;

  const configuredProjectId = process.env.FIREBASE_PROJECT_ID;
  if (configuredProjectId && app.options.projectId && configuredProjectId !== app.options.projectId) {
    throw new Error('Firebase Admin app project does not match FIREBASE_PROJECT_ID.');
  }

  services = {
    app,
    auth: getAuth(app),
    firestore: getFirestore(app),
    projectId:
      app.options.projectId ??
      process.env.FIREBASE_PROJECT_ID ??
      process.env.GOOGLE_CLOUD_PROJECT ??
      process.env.GCLOUD_PROJECT,
  };
  return services;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NODE_ENV === 'production' ||
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      (process.env.FIREBASE_PROJECT_ID &&
        process.env.FIREBASE_CLIENT_EMAIL &&
        process.env.FIREBASE_PRIVATE_KEY),
  );
}

// Validate an explicitly configured file before server startup continues.
// Recovery code may handle transient Firestore failures, but must not hide a
// missing or invalid credential file by proceeding with ADC or serving traffic.
if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
  getFirebaseServices();
}
