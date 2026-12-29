import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Server } from 'node:http';
import type { PuzzleRecord } from '../models/puzzle.js';
import { PuzzleService } from './puzzleService.js';

const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const emulatorEnabled = Boolean(firestoreEmulator && authEmulator);

describe('puzzle API and Firestore emulator integration', { skip: !emulatorEnabled }, () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;
  let server: Server;
  let apiBase: string;
  let ownerUid: string;
  let otherUid: string;
  let ownerToken: string;
  let otherToken: string;
  let basePuzzleId: string;
  let additionalPuzzleId: string;
  const createdPuzzleIds: string[] = [];
  let dailyDate: string;

  async function signUp(label: string) {
    const response = await fetch(`http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${label}-${randomUUID()}@example.test`, password: 'PuzzleTest123!', returnSecureToken: true }),
    });
    assert.equal(response.status, 200, 'Auth emulator should create a test user.');
    return await response.json() as { localId: string; idToken: string };
  }

  async function api(path: string, token?: string, init: RequestInit = {}) {
    return fetch(`${apiBase}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  }

  function puzzle(id: string, rating: number): PuzzleRecord {
    return {
      puzzleId: id,
      initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      setupMove: 'e2e4',
      solutionMoves: ['e7e5', 'g1f3', 'b8c6', 'f1b5'],
      rating,
      ratingDeviation: 50,
      popularity: 90,
      nbPlays: 100,
      themes: ['fork'],
      openingTags: [],
    };
  }

  async function storePuzzle(record: PuzzleRecord) {
    createdPuzzleIds.push(record.puzzleId);
    await db.collection('puzzles').doc(record.puzzleId).set(record);
  }

  before(async () => {
    app = initializeApp({ projectId: 'demo-chesslab' }, `puzzle-test-${randomUUID()}`);
    db = getFirestore(app);
    const [{ app: chesslabApp }] = await Promise.all([import('../app.js')]);
    server = chesslabApp.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    apiBase = `http://127.0.0.1:${address.port}`;
    const owner = await signUp('owner');
    const other = await signUp('other');
    ownerUid = owner.localId;
    otherUid = other.localId;
    ownerToken = owner.idToken;
    otherToken = other.idToken;
    basePuzzleId = `emulator-base-${randomUUID()}`;
    additionalPuzzleId = `emulator-additional-${randomUUID()}`;
    dailyDate = new Date().toISOString().slice(0, 10);
    await storePuzzle(puzzle(basePuzzleId, 1500));
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const uid of [ownerUid, otherUid]) {
      if (!uid) continue;
      await db.recursiveDelete(db.collection('puzzleProgress').doc(uid)).catch(() => undefined);
      const attempts = await db.collection('puzzleAttempts').where('userId', '==', uid).get().catch(() => null);
      if (attempts) await Promise.all(attempts.docs.map(doc => db.recursiveDelete(doc.ref)));
    }
    if (dailyDate) await db.recursiveDelete(db.collection('dailyPuzzles').doc(dailyDate)).catch(() => undefined);
    await Promise.all(createdPuzzleIds.map(id => db.recursiveDelete(db.collection('puzzles').doc(id)).catch(() => undefined)));
    if (app) await deleteApp(app).catch(() => undefined);
  });

  it('enforces token-scoped progress and attempts, handles retries, hides solutions, tracks daily completion, and excludes solved puzzles', async () => {
    const unauthenticated = await api('/api/puzzles/progress');
    assert.equal(unauthenticated.status, 401);
    const invalidToken = await api('/api/puzzles/progress', 'not-a-valid-firebase-token');
    assert.equal(invalidToken.status, 401);

    const publicResponse = await api(`/api/puzzles/${basePuzzleId}`);
    assert.equal(publicResponse.status, 200);
    const publicData = await publicResponse.json() as { puzzle: Record<string, unknown> };
    assert.equal('solutionMoves' in publicData.puzzle, false);
    const directFirestoreRead = await fetch(`http://${firestoreEmulator}/v1/projects/demo-chesslab/databases/(default)/documents/puzzles/${basePuzzleId}`);
    assert.notEqual(directFirestoreRead.status, 200, 'Unauthenticated clients must not read puzzle documents or solutions directly.');

    const [dailyOwnerResponse, dailyOtherResponse] = await Promise.all([
      api('/api/puzzles/daily', ownerToken),
      api('/api/puzzles/daily', otherToken),
    ]);
    const dailyOwner = await dailyOwnerResponse.json() as { puzzle: PuzzleRecord & { dailySolved: boolean } };
    const dailyOther = await dailyOtherResponse.json() as { puzzle: PuzzleRecord & { dailySolved: boolean } };
    assert.equal(dailyOwner.puzzle.puzzleId, basePuzzleId);
    assert.equal(dailyOther.puzzle.puzzleId, basePuzzleId);

    const attemptId = `attempt-${randomUUID()}`;
    const firstRequest = `request-${randomUUID()}`;
    const first = await api(`/api/puzzles/${basePuzzleId}/attempt`, ownerToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'e7e5', attemptId, requestId: firstRequest, timeSpent: 3 }),
    });
    const firstResult = await first.json() as { correct: boolean; opponentMove: string | null; solved: boolean };
    assert.deepEqual(firstResult, { correct: true, opponentMove: 'g1f3', solved: false, attemptedMoves: ['e7e5', 'g1f3'] });

    const duplicate = await api(`/api/puzzles/${basePuzzleId}/attempt`, ownerToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'e7e5', attemptId, requestId: firstRequest, timeSpent: 3 }),
    });
    assert.deepEqual(await duplicate.json(), firstResult);

    const otherUserAttempt = await api(`/api/puzzles/${basePuzzleId}/attempt`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'b8c6', attemptId, requestId: `request-${randomUUID()}`, timeSpent: 4 }),
    });
    const otherResult = await otherUserAttempt.json() as { correct: boolean; attemptedMoves: string[] };
    assert.equal(otherResult.correct, false);
    assert.deepEqual(otherResult.attemptedMoves, []);

    const hint = await api(`/api/puzzles/${basePuzzleId}/hint`, ownerToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptId }),
    });
    assert.match((await hint.json() as { hint: string }).hint, /^b8 /);

    const wrong = await api(`/api/puzzles/${basePuzzleId}/attempt`, ownerToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'b7b6', attemptId, requestId: `request-${randomUUID()}`, timeSpent: 7 }),
    });
    assert.equal((await wrong.json() as { correct: boolean }).correct, false);

    const finish = await api(`/api/puzzles/${basePuzzleId}/attempt`, ownerToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'b8c6', attemptId, requestId: `request-${randomUUID()}`, timeSpent: 12 }),
    });
    const finishResult = await finish.json() as { solved: boolean; opponentMove: string | null };
    assert.deepEqual(finishResult, { correct: true, opponentMove: 'f1b5', solved: true, attemptedMoves: ['e7e5', 'g1f3', 'b8c6', 'f1b5'] });

    const resetAttemptId = `attempt-${randomUUID()}`;
    const resetStart = await api(`/api/puzzles/${basePuzzleId}/attempt`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'e7e5', attemptId: resetAttemptId, requestId: `request-${randomUUID()}`, timeSpent: 2 }),
    });
    assert.equal((await resetStart.json() as { correct: boolean }).correct, true);
    const reset = await api(`/api/puzzles/${basePuzzleId}/reset`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptId: resetAttemptId }),
    });
    assert.deepEqual(await reset.json(), { reset: true });
    const repeatedReset = await api(`/api/puzzles/${basePuzzleId}/reset`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptId: resetAttemptId }),
    });
    assert.deepEqual(await repeatedReset.json(), { reset: false });
    const afterResetMove = await api(`/api/puzzles/${basePuzzleId}/attempt`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'b8c6', attemptId: resetAttemptId, requestId: `request-${randomUUID()}`, timeSpent: 3 }),
    });
    assert.equal((await afterResetMove.json() as { correct: boolean }).correct, false);

    const [ownerProgressResponse, otherProgressResponse, dailyAfterSolve] = await Promise.all([
      api('/api/puzzles/progress', ownerToken),
      api('/api/puzzles/progress', otherToken),
      api('/api/puzzles/daily', ownerToken),
    ]);
    const ownerProgress = (await ownerProgressResponse.json() as { progress: { puzzlesAttempted: number; puzzlesSolved: number; accuracy: number; averageSolveTimeSeconds: number; hintsUsed: number; dailyPuzzlesCompleted: number; ratingHistory: unknown[]; themeStats: Array<{ theme: string; mistakes: number; solves: number }> } }).progress;
    const otherProgress = (await otherProgressResponse.json() as { progress: { puzzlesAttempted: number; puzzlesSolved: number; puzzlesFailed: number } }).progress;
    const dailyAfter = await dailyAfterSolve.json() as { puzzle: { dailySolved: boolean } };
    assert.equal(ownerProgress.puzzlesAttempted, 1);
    assert.equal(ownerProgress.puzzlesSolved, 1);
    assert.equal(ownerProgress.accuracy, 1);
    assert.equal(otherProgress.puzzlesAttempted, 2);
    assert.equal(otherProgress.puzzlesSolved, 0);
    assert.equal(dailyAfter.puzzle.dailySolved, true);
    assert.equal(ownerProgress.averageSolveTimeSeconds, 12);
    assert.equal(ownerProgress.hintsUsed, 1);
    assert.equal(ownerProgress.dailyPuzzlesCompleted, 1);
    assert.equal((ownerProgress.ratingHistory ?? []).length, 1);
    assert.deepEqual(ownerProgress.themeStats.map(({ theme, mistakes, solves }) => ({ theme, mistakes, solves })), [{ theme: 'fork', mistakes: 1, solves: 1 }]);
    assert.equal(otherProgress.puzzlesFailed, 1);

    await storePuzzle(puzzle(additionalPuzzleId, 1500));
    const stableDaily = await api('/api/puzzles/daily', otherToken);
    assert.equal(((await stableDaily.json()) as { puzzle: { puzzleId: string } }).puzzle.puzzleId, basePuzzleId);
    const random = await api('/api/puzzles/random?rating=1500-1500&theme=fork', ownerToken);
    assert.equal(random.status, 200);
    assert.equal(((await random.json()) as { puzzle: { puzzleId: string } }).puzzle.puzzleId, additionalPuzzleId);

    const ownerHistory = await api('/api/puzzles/history?limit=10', ownerToken);
    const otherHistory = await api('/api/puzzles/history?limit=10', otherToken);
    const ownerAttempts = (await ownerHistory.json() as { attempts: Array<{ id: string }> }).attempts;
    const otherAttempts = (await otherHistory.json() as { attempts: Array<{ id: string }> }).attempts;
    assert.equal(ownerAttempts.length, 1);
    assert.equal(otherAttempts.length, 2);
    assert.notEqual(ownerAttempts[0]!.id, otherAttempts[0]!.id);

    const resetBeforeSubmitId = `attempt-${randomUUID()}`;
    const resetBeforeSubmit = await api(`/api/puzzles/${additionalPuzzleId}/reset`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptId: resetBeforeSubmitId }),
    });
    assert.deepEqual(await resetBeforeSubmit.json(), { reset: true });
    const lateSubmission = await api(`/api/puzzles/${additionalPuzzleId}/attempt`, otherToken, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: 'e7e5', attemptId: resetBeforeSubmitId, requestId: `request-${randomUUID()}`, timeSpent: 1 }),
    });
    assert.equal((await lateSubmission.json() as { correct: boolean }).correct, false);
  });

  it('continues past solved pages and returns no puzzle only when every eligible candidate is solved', async () => {
    const service = new PuzzleService(db);
    const uid = `page-user-${randomUUID()}`;
    const records = Array.from({ length: 101 }, (_, index) => puzzle(`page-${String(index).padStart(3, '0')}-${randomUUID()}`, 1700));
    const writeBatch = db.batch();
    for (const record of records) {
      createdPuzzleIds.push(record.puzzleId);
      writeBatch.set(db.collection('puzzles').doc(record.puzzleId), record);
    }
    for (const record of records.slice(0, 100)) {
      writeBatch.set(db.collection('puzzleProgress').doc(uid).collection('solved').doc(record.puzzleId), { puzzleId: record.puzzleId });
    }
    await writeBatch.commit();
    const final = await service.random({ minRating: 1700, maxRating: 1700, theme: 'fork', userId: uid });
    assert.equal(final?.puzzleId, records[100]!.puzzleId);
    await db.collection('puzzleProgress').doc(uid).collection('solved').doc(records[100]!.puzzleId).set({ puzzleId: records[100]!.puzzleId });
    assert.equal(await service.random({ minRating: 1700, maxRating: 1700, theme: 'fork', userId: uid }), null);
    await db.recursiveDelete(db.collection('puzzleProgress').doc(uid));
  });

  it('uses deterministic Firestore puzzle IDs so a repeated import is idempotent', async () => {
    const record = puzzle(`import-idempotency-${randomUUID()}`, 1900);
    createdPuzzleIds.push(record.puzzleId);
    const ref = db.collection('puzzles').doc(record.puzzleId);
    await ref.set(record, { merge: true });
    await ref.set(record, { merge: true });
    const stored = await db.collection('puzzles').where('puzzleId', '==', record.puzzleId).get();
    assert.equal(stored.size, 1);
    assert.equal(stored.docs[0]?.id, record.puzzleId);
  });
});
