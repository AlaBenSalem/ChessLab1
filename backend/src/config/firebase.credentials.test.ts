import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppOptions } from 'firebase-admin/app';
import { resolveFirebaseAdminOptions } from './firebase.js';

type FirebaseCredential = NonNullable<AppOptions['credential']>;

const fakeCredential = {} as FirebaseCredential;
const serviceAccountJson = JSON.stringify({
  project_id: 'chesslab-test-project',
  client_email: 'test-only@example.invalid',
  private_key: 'test-only-placeholder-not-a-key',
});

function dependencies(readFile: (path: string) => string) {
  const calls = { adc: 0, cert: 0, path: '', account: undefined as Record<string, unknown> | undefined };
  return {
    calls,
    mocks: {
      applicationDefault: () => {
        calls.adc += 1;
        return fakeCredential;
      },
      cert: (account: Record<string, unknown>) => {
        calls.cert += 1;
        calls.account = account;
        return fakeCredential;
      },
      readFile: (path: string) => {
        calls.path = path;
        return readFile(path);
      },
    },
  };
}

test('production uses an explicitly configured service account file', () => {
  const deps = dependencies(() => serviceAccountJson);
  const options = resolveFirebaseAdminOptions({
    NODE_ENV: 'production',
    FIREBASE_PROJECT_ID: 'chesslab-test-project',
    FIREBASE_SERVICE_ACCOUNT_PATH: 'render-secret-file.json',
  }, deps.mocks);

  assert.equal(options?.credential, fakeCredential);
  assert.equal(options?.projectId, 'chesslab-test-project');
  assert.equal(deps.calls.cert, 1);
  assert.equal(deps.calls.adc, 0);
  assert.match(deps.calls.path, /render-secret-file\.json$/);
  assert.equal(deps.calls.account?.projectId, 'chesslab-test-project');
});

test('production without a file path uses ADC', () => {
  const deps = dependencies(() => {
    throw new Error('file reader should not run');
  });
  const options = resolveFirebaseAdminOptions({
    NODE_ENV: 'production',
    FIREBASE_PROJECT_ID: 'chesslab-test-project',
  }, deps.mocks);

  assert.equal(options?.credential, fakeCredential);
  assert.equal(options?.projectId, 'chesslab-test-project');
  assert.equal(deps.calls.adc, 1);
  assert.equal(deps.calls.cert, 0);
});

test('a missing explicitly configured file fails with a safe message and does not use ADC', () => {
  const deps = dependencies(() => {
    throw new Error('private test sentinel');
  });

  assert.throws(
    () => resolveFirebaseAdminOptions({
      NODE_ENV: 'production',
      FIREBASE_SERVICE_ACCOUNT_PATH: 'missing-secret-file.json',
    }, deps.mocks),
    error => {
      assert.match((error as Error).message, /FIREBASE_SERVICE_ACCOUNT_PATH/);
      assert.doesNotMatch((error as Error).message, /private test sentinel/);
      return true;
    },
  );
  assert.equal(deps.calls.adc, 0);
});

test('an invalid explicitly configured file fails safely without using ADC', () => {
  const deps = dependencies(() => '{invalid json');

  assert.throws(
    () => resolveFirebaseAdminOptions({
      NODE_ENV: 'production',
      FIREBASE_SERVICE_ACCOUNT_PATH: 'invalid-secret-file.json',
    }, deps.mocks),
    /FIREBASE_SERVICE_ACCOUNT_PATH must point to a readable, valid Firebase Admin service account JSON file\./,
  );
  assert.equal(deps.calls.adc, 0);
});

test('local development still supports a service account file and local ADC', () => {
  const fileDeps = dependencies(() => serviceAccountJson);
  const fileOptions = resolveFirebaseAdminOptions({
    NODE_ENV: 'development',
    FIREBASE_SERVICE_ACCOUNT_PATH: 'local-test-file.json',
  }, fileDeps.mocks);
  assert.equal(fileOptions?.projectId, 'chesslab-test-project');
  assert.equal(fileDeps.calls.cert, 1);
  assert.equal(fileDeps.calls.adc, 0);

  const adcDeps = dependencies(() => {
    throw new Error('file reader should not run');
  });
  const adcOptions = resolveFirebaseAdminOptions({
    NODE_ENV: 'development',
    GOOGLE_APPLICATION_CREDENTIALS: 'local-adc-config.json',
  }, adcDeps.mocks);
  assert.equal(adcOptions?.credential, fakeCredential);
  assert.equal(adcDeps.calls.adc, 1);
});

test('local development still supports inline credentials', () => {
  const deps = dependencies(() => {
    throw new Error('file reader should not run');
  });
  const options = resolveFirebaseAdminOptions({
    NODE_ENV: 'development',
    FIREBASE_PROJECT_ID: 'chesslab-test-project',
    FIREBASE_CLIENT_EMAIL: 'test-only@example.invalid',
    FIREBASE_PRIVATE_KEY: 'test-only-placeholder-not-a-key',
  }, deps.mocks);

  assert.equal(options?.credential, fakeCredential);
  assert.equal(options?.projectId, 'chesslab-test-project');
  assert.equal(deps.calls.cert, 1);
  assert.equal(deps.calls.adc, 0);
});
