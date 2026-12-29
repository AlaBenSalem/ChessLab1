import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Server } from 'node:http';

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const emulatorEnabled = Boolean(authEmulator && firestoreEmulator);

describe('completed game profile statistics with Firebase Emulator', { skip: !emulatorEnabled }, () => {
  let adminApp: ReturnType<typeof initializeApp>;
  let db: Firestore;
  let server: Server;
  let apiBase: string;
  let ownerUid: string;
  let otherUid: string;
  let ownerToken: string;
  let otherToken: string;

  async function signUp(label: string) {
    const response = await fetch(`http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${label}-${randomUUID()}@example.test`, password: 'ChessTest123!', returnSecureToken: true }),
    });
    assert.equal(response.status, 200, 'Auth emulator should create a test user.');
    return await response.json() as { localId: string; idToken: string };
  }

  async function api(path: string, token?: string, body?: unknown, method?: string) {
    return fetch(`${apiBase}${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  function game(result: 'win' | 'loss' | 'draw', userColor: 'white' | 'black', clientGameId = `game-${randomUUID()}`) {
    const pgnResult = result === 'draw'
      ? '1/2-1/2'
      : (result === 'win') === (userColor === 'white') ? '1-0' : '0-1';
    return {
      clientGameId,
      whitePlayer: 'Test White',
      blackPlayer: 'Test Black',
      userColor,
      gameMode: 'computer',
      result,
      termination: 'checkmate',
      pgn: `[Result "${pgnResult}"]\n\n1. e4 e5 ${pgnResult}`,
    };
  }

  async function save(token: string, payload: unknown) {
    return api('/api/games', token, payload);
  }

  async function stats(uid: string) {
    const snapshot = await db.collection('users').doc(uid).get();
    assert.ok(snapshot.exists, 'the authenticated profile should exist');
    const data = snapshot.data()!;
    return {
      gamesPlayed: data.gamesPlayed,
      wins: data.wins,
      losses: data.losses,
      draws: data.draws,
    };
  }

  before(async () => {
    adminApp = initializeApp({ projectId: 'demo-chesslab' }, `games-test-${randomUUID()}`);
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

    const [owner, other] = await Promise.all([signUp('game-owner'), signUp('game-other')]);
    ownerUid = owner.localId;
    otherUid = other.localId;
    ownerToken = owner.idToken;
    otherToken = other.idToken;
    await Promise.all([ownerUid, otherUid].map(uid => db.collection('users').doc(uid).set({
      uid,
      displayName: 'Emulator user',
      rating: 1200,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    })));
  });

  after(async () => {
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
    for (const uid of [ownerUid, otherUid]) {
      if (!uid) continue;
      const games = await db.collection('games').where('userId', '==', uid).get().catch(() => null);
      if (games) await Promise.all(games.docs.map(doc => doc.ref.delete().catch(() => undefined)));
      await db.collection('users').doc(uid).delete().catch(() => undefined);
    }
    if (adminApp) await deleteApp(adminApp).catch(() => undefined);
  });

  it('updates each authenticated profile for white wins, black wins, losses, and draws', async () => {
    const whiteWin = await save(ownerToken, game('win', 'white'));
    const blackWin = await save(otherToken, game('win', 'black'));
    const loss = await save(ownerToken, game('loss', 'white'));
    const draw = await save(ownerToken, game('draw', 'black'));
    for (const response of [whiteWin, blackWin, loss, draw]) assert.equal(response.status, 201);

    assert.deepEqual(await stats(ownerUid), { gamesPlayed: 3, wins: 1, losses: 1, draws: 1 });
    assert.deepEqual(await stats(otherUid), { gamesPlayed: 1, wins: 1, losses: 0, draws: 0 });
    assert.equal((await db.collection('games').where('userId', '==', ownerUid).get()).size, 3, 'game history remains present');
    assert.equal((await db.collection('games').where('userId', '==', otherUid).get()).size, 1);
    const historyResponse = await api('/api/games?limit=20', ownerToken);
    assert.equal(historyResponse.status, 200);
    assert.equal(((await historyResponse.json()) as { games: unknown[] }).games.length, 3);
  });

  it('does not count guest or unfinished games', async () => {
    const guest = await api('/api/games', undefined, game('win', 'white'));
    assert.equal(guest.status, 401);

    const unfinished = game('win', 'white');
    Object.assign(unfinished, { result: 'unfinished', pgn: '[Result "*"]\n\n*' });
    const rejected = await save(ownerToken, unfinished);
    assert.equal(rejected.status, 400);
    assert.deepEqual(await stats(ownerUid), { gamesPlayed: 3, wins: 1, losses: 1, draws: 1 });
    assert.equal((await db.collection('games').where('userId', '==', ownerUid).get()).size, 3);
  });

  it('counts a committed game once when the client retries after losing the response', async () => {
    const simultaneousGame = game('win', 'white');
    const simultaneousSaves = await Promise.all([
      save(ownerToken, simultaneousGame),
      save(ownerToken, simultaneousGame),
    ]);
    assert.deepEqual(simultaneousSaves.map(response => response.status), [201, 201]);
    assert.deepEqual(await stats(ownerUid), { gamesPlayed: 4, wins: 2, losses: 1, draws: 1 });

    const retryGame = game('draw', 'white');
    const committed = await save(ownerToken, retryGame);
    assert.equal(committed.status, 201);
    // Treat the first successful response as lost, then retry the identical session.
    const retries = await Promise.all([save(ownerToken, retryGame), save(ownerToken, retryGame)]);
    assert.deepEqual(retries.map(response => response.status), [201, 201]);

    assert.deepEqual(await stats(ownerUid), { gamesPlayed: 5, wins: 2, losses: 1, draws: 2 });
    const history = await db.collection('games').where('userId', '==', ownerUid).get();
    assert.equal(history.size, 5);
  });

  it('awards computer Elo once, preserves profile fields, and writes a linked history snapshot', async () => {
    const profile = db.collection('users').doc(ownerUid);
    await profile.set({ keepMe: 'unchanged', settings: { board: 'wood' } }, { merge: true });
    const payload = { ...game('win', 'white'), rated: true, opponentProfileId: 'medium' };
    const first = await save(ownerToken, payload);
    const retry = await save(ownerToken, payload);
    assert.equal(first.status, 201);
    assert.equal(retry.status, 201);
    const saved = (await first.json() as { game: { id: string; ratingSnapshot: { rated: boolean; playerRatingBefore: number; playerRatingAfter: number; ratingChange: number; opponentRating: number } } }).game;
    assert.equal(saved.ratingSnapshot.rated, true);
    assert.equal(saved.ratingSnapshot.playerRatingBefore, 1200);
    assert.equal(saved.ratingSnapshot.opponentRating, 1200);
    assert.equal(saved.ratingSnapshot.playerRatingAfter, 1220);
    const data = (await profile.get()).data()!;
    assert.equal(data.keepMe, 'unchanged');
    assert.deepEqual(data.settings, { board: 'wood' });
    assert.deepEqual(data.ratings.computer, {
      rating: 1220, highestRating: 1220, gamesPlayed: 1, wins: 1, losses: 0, draws: 0,
      provisional: true, lastUpdated: data.ratings.computer.lastUpdated,
    });
    assert.equal((await profile.collection('ratingHistory').doc(saved.id).get()).exists, true);
    assert.equal((await profile.collection('ratingHistory').get()).size, 1);
    const ratingsResponse = await api('/api/games/ratings', ownerToken);
    assert.equal(ratingsResponse.status, 200);
    const ratings = (await ratingsResponse.json() as { ratings: { computer: { rating: number }; multiplayer: { rapid: { rating: number } } } }).ratings;
    assert.equal(ratings.computer.rating, 1220);
    assert.equal(ratings.multiplayer.rapid.rating, 1200);
    assert.equal((await api('/api/games/ratings')).status, 401);
    const historyResponse = await api('/api/games/ratings/history?limit=5', ownerToken);
    assert.equal(historyResponse.status, 200);
    const entries = (await historyResponse.json() as { entries: Array<{ gameId: string }> }).entries;
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.gameId, saved.id);
    assert.equal((await api('/api/games/ratings/history?limit=5', otherToken)).status, 200);
    assert.deepEqual((await (await api('/api/games/ratings/history?limit=5', otherToken)).json() as { entries: unknown[] }).entries, []);
  });

  it('stores analysis separately and enforces saved-game ownership', async () => {
    const payload = game('win', 'white');
    const savedResponse = await save(ownerToken, payload);
    assert.equal(savedResponse.status, 201);
    const savedGame = (await savedResponse.json() as { game: { id: string; pgn: string } }).game;
    const analysis = {
      analysisVersion: 'chesslab-analysis-v2',
      configuration: 'quick-v1',
      stage: 'quick',
      gameKey: 'initial|e2e4',
      analyzedPlies: 1,
      totalPlies: 1,
      isPartial: false,
      whiteAccuracy: 90,
      blackAccuracy: 100,
      whiteReport: { accuracy: 90, totalMoves: 1, counts: { best: 1 } },
      blackReport: { accuracy: 100, totalMoves: 0, counts: {} },
      bookMoves: 0,
      gameResult: '1-0',
      openingName: null,
      criticalMoments: [],
      moves: [{ ply: 0, san: 'e4', fenBefore: 'fen-before', fenAfter: 'fen-after', classification: 'best' }],
    };
    const put = await api(`/api/games/${savedGame.id}/analysis/quick`, ownerToken, analysis, 'PUT');
    assert.equal(put.status, 204);
    const retrieved = await api(`/api/games/${savedGame.id}/analysis`, ownerToken);
    assert.equal(retrieved.status, 200);
    assert.equal(((await retrieved.json()) as { quick: { gameResult: string } }).quick.gameResult, '1-0');
    assert.equal((await api(`/api/games/${savedGame.id}/analysis`, otherToken)).status, 404);
    assert.equal((await api(`/api/games/${savedGame.id}/analysis`)).status, 401);
    assert.equal((await db.collection('games').doc(savedGame.id).get()).data()?.pgn, savedGame.pgn, 'analysis writes do not replace the original PGN');
  });
});
