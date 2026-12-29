import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Server } from 'node:http';

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const emulatorEnabled = Boolean(authEmulator && firestoreEmulator);

describe('ChessLab authenticated Firestore data reads with Firebase Emulator', { skip: !emulatorEnabled }, () => {
  let adminApp: ReturnType<typeof initializeApp>;
  let db: Firestore;
  let server: Server;
  let apiBase: string;
  let uid: string;
  let token: string;
  let gameId: string;
  let puzzleId: string;
  let puzzleAttemptId: string;

  async function api(path: string) {
    return fetch(`${apiBase}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  }

  before(async () => {
    adminApp = initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID ?? 'demo-chesslab' }, `data-reads-${randomUUID()}`);
    db = getFirestore(adminApp);
    const [{ app: chesslabApp }] = await Promise.all([import('../app.js')]);
    server = chesslabApp.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    apiBase = `http://127.0.0.1:${address.port}`;

    const authResponse = await fetch(`http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `reads-${randomUUID()}@example.test`, password: 'ChessRead123!', returnSecureToken: true }),
    });
    assert.equal(authResponse.status, 200);
    const auth = await authResponse.json() as { localId: string; idToken: string };
    uid = auth.localId;
    token = auth.idToken;

    gameId = 'a'.repeat(64);
    puzzleId = `read-check-${randomUUID()}`;
    puzzleAttemptId = `read-attempt-${randomUUID()}`;
    const profile = db.collection('users').doc(uid);
    await profile.set({
      uid,
      displayName: 'Emulator Read User',
      email: `reads-${uid}@example.test`,
      rating: 1200,
      gamesPlayed: 9,
      wins: 5,
      losses: 2,
      draws: 2,
      ratings: {
        computer: { rating: 1677, highestRating: 1700, gamesPlayed: 9, wins: 5, losses: 2, draws: 2, provisional: true },
        multiplayer: { blitz: { rating: 1450, highestRating: 1460, gamesPlayed: 3, wins: 2, losses: 1, draws: 0 } },
      },
      settings: { boardTheme: 'wood', sound: false },
    });
    await db.collection('games').doc(gameId).set({
      userId: uid,
      whitePlayer: 'Emulator Read User',
      blackPlayer: 'ChessLab Bot',
      userColor: 'white',
      gameMode: 'computer',
      result: 'win',
      pgn: '[Result "1-0"]\n\n1. e4 e5 1-0',
      playedAt: Timestamp.now(),
    });
    await profile.collection('ratingHistory').doc(gameId).set({
      gameId,
      ratingBefore: 1657,
      ratingAfter: 1677,
      ratingChange: 20,
      createdAt: Timestamp.now(),
    });
    await db.collection('puzzles').doc(puzzleId).set({
      puzzleId,
      initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      setupMove: 'e2e4',
      solutionMoves: ['e7e5'],
      rating: 1500,
      ratingDeviation: 50,
      popularity: 90,
      nbPlays: 10,
      themes: ['fork'],
      openingTags: [],
    });
    await db.collection('puzzleProgress').doc(uid).set({ puzzleRating: 1588, puzzlesSolved: 7, puzzlesAttempted: 10, accuracy: 0.7 });
    await db.collection('puzzleProgress').doc(uid).collection('ratingHistory').doc('latest').set({ puzzleId, ratingBefore: 1580, ratingAfter: 1588, createdAt: Timestamp.now() });
    await db.collection('puzzleProgress').doc(uid).collection('themes').doc('fork').set({ mistakes: 2, attempts: 4, solves: 2, failures: 2 });
    await db.collection('puzzleAttempts').doc(puzzleAttemptId).set({ userId: uid, puzzleId, isSolved: true, isAbandoned: false, mistakes: 0, hintCount: 0, timeSpent: 12, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
  });

  after(async () => {
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
    if (uid) {
      await Promise.all([
        db.recursiveDelete(db.collection('users').doc(uid)),
        db.recursiveDelete(db.collection('puzzleProgress').doc(uid)),
        db.collection('games').doc(gameId).delete(),
        db.collection('puzzleAttempts').doc(puzzleAttemptId).delete(),
        db.collection('puzzles').doc(puzzleId).delete(),
      ].map(operation => operation.catch(() => undefined)));
    }
    if (token) {
      await fetch(`http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:delete?key=fake-api-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      }).catch(() => undefined);
    }
    if (adminApp) await deleteApp(adminApp).catch(() => undefined);
  });

  it('reads the profile, distinct ratings, game history, puzzle and progress for the verified UID', async () => {
    const profileResponse = await api('/api/auth/me');
    const profileBody = await profileResponse.json() as { user: { uid: string; displayName: string; gamesPlayed: number; rating: number; settings?: Record<string, unknown> } };
    assert.equal(profileResponse.status, 200);
    assert.equal(profileBody.user.uid, uid);
    assert.equal(profileBody.user.displayName, 'Emulator Read User');
    assert.deepEqual(profileBody.user.settings, { boardTheme: 'wood', sound: false });

    const ratingsResponse = await api('/api/games/ratings');
    const ratingsBody = await ratingsResponse.json() as { ratings: { computer: { rating: number }; multiplayer: { blitz: { rating: number } } } };
    assert.equal(ratingsResponse.status, 200);
    assert.equal(ratingsBody.ratings.computer.rating, 1677);
    assert.equal(ratingsBody.ratings.multiplayer.blitz.rating, 1450);

    const ratingHistoryResponse = await api('/api/games/ratings/history?limit=5');
    const ratingHistoryBody = await ratingHistoryResponse.json() as { entries: Array<{ gameId: string; ratingAfter: number }> };
    assert.equal(ratingHistoryResponse.status, 200);
    assert.equal(ratingHistoryBody.entries.length, 1);
    assert.equal(ratingHistoryBody.entries[0]?.ratingAfter, 1677);

    const gamesResponse = await api('/api/games?limit=5');
    const gamesBody = await gamesResponse.json() as { games: Array<{ id: string; userId: string }> };
    assert.equal(gamesResponse.status, 200);
    assert.equal(gamesBody.games.length, 1);
    assert.equal(gamesBody.games[0]?.id, gameId);
    assert.equal(gamesBody.games[0]?.userId, uid);

    const puzzleResponse = await api('/api/puzzles/random?rating=1500-1500');
    const puzzleBody = await puzzleResponse.json() as { puzzle: { puzzleId: string } };
    assert.equal(puzzleResponse.status, 200);
    assert.equal(puzzleBody.puzzle.puzzleId, puzzleId);

    const progressResponse = await api('/api/puzzles/progress');
    const progressBody = await progressResponse.json() as { progress: { puzzleRating: number; puzzlesSolved: number; ratingHistory: unknown[]; themeStats: unknown[] } };
    assert.equal(progressResponse.status, 200);
    assert.equal(progressBody.progress.puzzleRating, 1588);
    assert.equal(progressBody.progress.puzzlesSolved, 7);
    assert.equal(progressBody.progress.ratingHistory.length, 1);
    assert.equal(progressBody.progress.themeStats.length, 1);

    const puzzleHistoryResponse = await api('/api/puzzles/history?limit=5');
    const puzzleHistoryBody = await puzzleHistoryResponse.json() as { attempts: Array<{ userId: string; puzzleId: string }> };
    assert.equal(puzzleHistoryResponse.status, 200);
    assert.equal(puzzleHistoryBody.attempts.length, 1);
    assert.equal(puzzleHistoryBody.attempts[0]?.userId, uid);
    assert.equal(puzzleHistoryBody.attempts[0]?.puzzleId, puzzleId);

    const storedProfile = (await db.collection('users').doc(uid).get()).data();
    assert.deepEqual(storedProfile?.settings, { boardTheme: 'wood', sound: false });
    assert.equal(storedProfile?.ratings.computer.rating, 1677);
    assert.equal(storedProfile?.ratings.multiplayer.blitz.rating, 1450);

    console.info(JSON.stringify({
      event: 'data_reads.emulator_result',
      projectId: adminApp.options.projectId,
      authUidMatched: profileBody.user.uid === uid && gamesBody.games[0]?.userId === uid && puzzleHistoryBody.attempts[0]?.userId === uid,
      endpoints: {
        profile: { status: profileResponse.status, firestoreDocuments: 1, displayName: profileBody.user.displayName },
        ratings: { status: ratingsResponse.status, firestoreDocuments: 1, computer: ratingsBody.ratings.computer.rating, multiplayerBlitz: ratingsBody.ratings.multiplayer.blitz.rating },
        ratingHistory: { status: ratingHistoryResponse.status, firestoreDocuments: ratingHistoryBody.entries.length },
        games: { status: gamesResponse.status, firestoreDocuments: gamesBody.games.length },
        puzzle: { status: puzzleResponse.status, firestoreDocuments: 1 },
        progress: { status: progressResponse.status, firestoreDocuments: 3 },
        puzzleHistory: { status: puzzleHistoryResponse.status, firestoreDocuments: puzzleHistoryBody.attempts.length },
      },
    }));
  });
});
