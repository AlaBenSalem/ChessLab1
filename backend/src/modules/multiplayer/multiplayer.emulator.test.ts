import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server as HttpServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { Server as SocketServer } from 'socket.io';
import { io as clientIo, type Socket } from 'socket.io-client';
import { RoomService } from './room.service.js';
import { configureMultiplayerSockets } from './multiplayer.socket.js';

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const emulatorEnabled = Boolean(authEmulator && firestoreEmulator);
const roomSettings = { matchType: 'casual', initialTime: 300, increment: 0, hostColor: 'white' };

describe('multiplayer rooms with Firebase Emulator', { skip: !emulatorEnabled }, () => {
  let adminApp: ReturnType<typeof initializeApp>;
  let db: Firestore;
  let server: HttpServer;
  let sockets: SocketServer;
  let apiBase: string;
  let host: { localId: string; idToken: string };
  let guest: { localId: string; idToken: string };
  let third: { localId: string; idToken: string };
  let now = 1_000_000;
  let service: RoomService;
  const createdRooms: string[] = [];

  async function signUp(label: string) {
    const response = await fetch(`http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${label}-${randomUUID()}@example.test`, password: 'ChessTest123!', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    return await response.json() as { localId: string; idToken: string };
  }

  async function api(path: string, token?: string, body?: unknown, method?: string) {
    return fetch(`${apiBase}${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  async function createDirect(uid = host.localId, rated = false) {
    const room = await service.create(uid, uid === host.localId ? 'Host player' : 'Guest player', {
      ...roomSettings, matchType: rated ? 'rated' : 'casual',
    });
    createdRooms.push(room.roomId);
    return room.roomId;
  }

  async function startRoom(roomId: string) {
    await service.join(roomId, guest.localId, 'Guest player');
    await service.connect(roomId, host.localId, `host-${roomId}`);
    const started = (await service.connect(roomId, guest.localId, `guest-${roomId}`)).room;
    assert.equal(started.status, 'playing');
    return started;
  }

  before(async () => {
    adminApp = initializeApp({ projectId: 'demo-chesslab' }, `multiplayer-test-${randomUUID()}`);
    db = getFirestore(adminApp);
    service = new RoomService(db, () => now);
    const [{ app }] = await Promise.all([import('../../app.js')]);
    server = createServer(app);
    sockets = new SocketServer(server, { cors: { origin: true } });
    configureMultiplayerSockets(sockets);
    await new Promise<void>((resolve, reject) => {
      server.listen(0, '127.0.0.1', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    apiBase = `http://127.0.0.1:${address.port}`;
    [host, guest, third] = await Promise.all([signUp('multiplayer-host'), signUp('multiplayer-guest'), signUp('multiplayer-third')]);
  });

  after(async () => {
    for (const roomId of createdRooms) await db.collection('multiplayerRooms').doc(roomId).delete().catch(() => undefined);
    for (const uid of [host?.localId, guest?.localId, third?.localId]) {
      if (!uid) continue;
      const games = await db.collection('games').where('userId', '==', uid).get().catch(() => null);
      if (games) await Promise.all(games.docs.map(doc => doc.ref.delete().catch(() => undefined)));
      await db.collection('users').doc(uid).delete().catch(() => undefined);
    }
    if (sockets) await new Promise<void>(resolve => sockets.close(() => resolve()));
    if (server?.listening) await new Promise<void>(resolve => server.close(() => resolve()));
    if (adminApp) await deleteApp(adminApp).catch(() => undefined);
  });

  it('requires Firebase auth, creates waiting rooms, rejects host self-join and third players, and assigns opposite colors', async () => {
    assert.equal((await api('/api/multiplayer/rooms', undefined, roomSettings)).status, 401);
    const created = await api('/api/multiplayer/rooms', host.idToken, roomSettings);
    assert.equal(created.status, 201);
    const { room } = await created.json() as { room: { roomId: string; status: string; host: { color: string } } };
    createdRooms.push(room.roomId);
    assert.equal(room.status, 'waiting');
    assert.equal((await api(`/api/multiplayer/rooms/${room.roomId}/join`, host.idToken, {})).status, 409);
    assert.equal((await api('/api/multiplayer/rooms/not-valid/join', guest.idToken, {})).status, 404);
    const joinedResponse = await api(`/api/multiplayer/rooms/${room.roomId}/join`, guest.idToken, {});
    assert.equal(joinedResponse.status, 200);
    const joined = await joinedResponse.json() as { room: { status: string; host: { color: string }; guest: { color: string } } };
    assert.equal(joined.room.status, 'ready');
    assert.equal(joined.room.guest.color, joined.room.host.color === 'white' ? 'black' : 'white');
    assert.equal((await api(`/api/multiplayer/rooms/${room.roomId}/join`, third.idToken, {})).status, 409);
    assert.equal((await api(`/api/multiplayer/rooms/${room.roomId}`, third.idToken)).status, 403);
  });

  it('reads existing auth profiles and creates a missing profile once without replacing rating data', async () => {
    const profileRef = db.collection('users').doc(third.localId);
    const missing = await api('/api/auth/me', third.idToken);
    assert.equal(missing.status, 200);
    const missingBody = await missing.json() as { user: { uid: string }; profilePending: boolean; profileSyncReason: string };
    assert.equal(missingBody.user.uid, third.localId);
    assert.equal(missingBody.profilePending, true);
    assert.equal(missingBody.profileSyncReason, 'missing');
    assert.equal((await profileRef.get()).exists, false);

    const created = await api('/api/auth/profile', third.idToken, { displayName: 'First Profile' });
    assert.equal(created.status, 200);
    const createdBody = await created.json() as { user: { uid: string; displayName: string }; profilePending: boolean };
    assert.equal(createdBody.user.uid, third.localId);
    assert.equal(createdBody.user.displayName, 'First Profile');
    assert.equal(createdBody.profilePending, false);
    const firstSnapshot = await profileRef.get();
    assert.equal(firstSnapshot.exists, true);
    const createdAt = firstSnapshot.get('createdAt').toMillis();

    await profileRef.set({
      ratings: { computer: { rating: 1630 }, multiplayer: { blitz: { rating: 1410 } } },
      settings: { boardTheme: 'wood' },
    }, { merge: true });
    const readExisting = await api('/api/auth/me', third.idToken);
    assert.equal(readExisting.status, 200);
    const readBody = await readExisting.json() as { user: { uid: string; displayName: string }; profilePending: boolean };
    assert.equal(readBody.user.uid, third.localId);
    assert.equal(readBody.user.displayName, 'First Profile');
    assert.equal(readBody.profilePending, false);

    const repeatedCreate = await api('/api/auth/profile', third.idToken, { displayName: 'Updated Profile' });
    assert.equal(repeatedCreate.status, 200);
    const finalSnapshot = await profileRef.get();
    assert.equal(finalSnapshot.get('createdAt').toMillis(), createdAt);
    assert.deepEqual(finalSnapshot.get('ratings'), { computer: { rating: 1630 }, multiplayer: { blitz: { rating: 1410 } } });
    assert.deepEqual(finalSnapshot.get('settings'), { boardTheme: 'wood' });
  });

  it('marks expired invitations and rejects joins after expiry', async () => {
    const roomId = await createDirect();
    await db.collection('multiplayerRooms').doc(roomId).update({ expiresAt: Timestamp.fromMillis(now - 1) });
    await assert.rejects(service.join(roomId, guest.localId, 'Guest player'), /expired/i);
    assert.equal((await db.collection('multiplayerRooms').doc(roomId).get()).get('status'), 'expired');
  });

  it('reconnects only the original seat before 30 seconds, ignores duplicate disconnects, and finishes late returns once', async () => {
    const roomId = await createDirect();
    await startRoom(roomId);
    const disconnected = await service.disconnect(roomId, host.localId, `host-${roomId}`);
    assert.ok(disconnected?.deadline);
    await assert.rejects(service.connect(roomId, third.localId, `seat-theft-${roomId}`), /not a player/i);
    const duplicate = await service.disconnect(roomId, host.localId, `host-${roomId}`);
    assert.equal(duplicate?.deadline, disconnected.deadline);
    now += 29_999;
    const reconnected = await service.connect(roomId, host.localId, `host-reconnect-${roomId}`);
    assert.equal(reconnected.reconnected, true);
    assert.equal(reconnected.room.connections.host.abandonmentDeadline, null);
    await service.disconnect(roomId, host.localId, `host-reconnect-${roomId}`);
    const latest = await service.getForUser(roomId, host.localId);
    now = Date.parse(latest.connections.host.abandonmentDeadline!) + 1;
    await assert.rejects(service.connect(roomId, host.localId, `host-late-${roomId}`), /deadline|reconnect/i);
    const finished = await service.getForUser(roomId, guest.localId);
    assert.equal(finished.status, 'finished');
    assert.equal(finished.result?.winnerUid, guest.localId);
    assert.equal(finished.result?.reason, 'abandonment');
    const before = (await db.collection('games').where('userId', '==', host.localId).get()).size;
    await service.expireAbandonment(roomId, now + 10_000);
    assert.equal((await db.collection('games').where('userId', '==', host.localId).get()).size, before);
  });

  it('waits for both independent deadlines and resolves mutual abandonment as a draw', async () => {
    const roomId = await createDirect();
    await startRoom(roomId);
    await service.disconnect(roomId, host.localId, `host-${roomId}`);
    now += 10_000;
    await service.disconnect(roomId, guest.localId, `guest-${roomId}`);
    const hostDeadline = (await service.getForUser(roomId, host.localId)).connections.host.abandonmentDeadline!;
    now = Date.parse(hostDeadline) + 1;
    assert.equal((await service.expireAbandonment(roomId, now))?.status, 'playing');
    const guestDeadline = (await service.getForUser(roomId, host.localId)).connections.guest.abandonmentDeadline!;
    now = Date.parse(guestDeadline) + 1;
    const result = await service.expireAbandonment(roomId, now);
    assert.equal(result?.status, 'finished');
    assert.equal(result?.result?.reason, 'mutual_abandonment');
    assert.equal(result?.result?.winnerUid, null);
  });

  it('validates every move on the backend and persists the authoritative position and PGN', async () => {
    const roomId = await createDirect();
    await startRoom(roomId);
    await assert.rejects(service.move(roomId, guest.localId, 'e7', 'e5'), /move/i);
    await assert.rejects(service.move(roomId, host.localId, 'e2', 'e5'), /legal/i);
    const afterMove = await service.move(roomId, host.localId, 'e2', 'e4');
    assert.equal(afterMove.game.turn, 'black');
    assert.match(afterMove.game.fen, / b /);
    assert.match(afterMove.game.pgn, /1\. e4/);
  });

  it('applies Fischer increment once and acknowledges a duplicate move request idempotently', async () => {
    const roomId = (await service.create(host.localId, 'Host player', {
      matchType: 'casual', initialTime: 180, increment: 2, hostColor: 'white',
    })).roomId;
    createdRooms.push(roomId);
    await startRoom(roomId);
    now += 1_500;
    const accepted = await service.move(roomId, host.localId, 'e2', 'e4', undefined, 'request-duplicate-001');
    assert.equal(accepted.game.whiteTimeMs, 180_500);
    const duplicate = await service.move(roomId, host.localId, 'e2', 'e4', undefined, 'request-duplicate-001');
    assert.equal(duplicate.game.pgn, accepted.game.pgn);
    assert.equal(duplicate.game.whiteTimeMs, accepted.game.whiteTimeMs);
  });

  it('supports turn-aware reconnect grace without pausing the active clock', async () => {
    const previousPolicy = process.env.MULTIPLAYER_DISCONNECT_POLICY;
    process.env.MULTIPLAYER_DISCONNECT_POLICY = 'turn-aware-grace';
    try {
      const roomId = await createDirect();
      const started = await startRoom(roomId);
      const activeSince = started.game.activeSince;
      const disconnected = await service.disconnect(roomId, host.localId, `host-${roomId}`);
      assert.equal(Date.parse(disconnected!.deadline!), now + 30_000);
      now += 1_000;
      const ticking = await service.getForUser(roomId, host.localId);
      assert.equal(ticking.game.whiteTimeMs, 299_000);
      const reconnected = await service.connect(roomId, host.localId, `host-return-${roomId}`);
      assert.equal(reconnected.room.game.activeSince, activeSince);

      await service.move(roomId, host.localId, 'e2', 'e4');
      const disconnectedDuringOpponentTurn = await service.disconnect(roomId, host.localId, `host-return-${roomId}`);
      assert.equal(disconnectedDuringOpponentTurn?.deadline, null);
      now += 1_000;
      const reply = await service.move(roomId, guest.localId, 'e7', 'e5');
      assert.equal(Date.parse(reply.connections.host.abandonmentDeadline!), now + 30_000);
      assert.equal(reply.game.activeSince, new Date(now).toISOString());
    } finally {
      if (previousPolicy === undefined) delete process.env.MULTIPLAYER_DISCONNECT_POLICY;
      else process.env.MULTIPLAYER_DISCONNECT_POLICY = previousPolicy;
    }
  });

  it('resolves both turn-aware seats disconnecting as a draw after the mutual grace', async () => {
    const previousPolicy = process.env.MULTIPLAYER_DISCONNECT_POLICY;
    process.env.MULTIPLAYER_DISCONNECT_POLICY = 'turn-aware-grace';
    try {
      const roomId = await createDirect();
      await startRoom(roomId);
      await service.disconnect(roomId, host.localId, `host-${roomId}`);
      now += 1_000;
      const secondDisconnect = await service.disconnect(roomId, guest.localId, `guest-${roomId}`);
      assert.equal(Date.parse(secondDisconnect!.room.connections.host.abandonmentDeadline!), now + 15_000);
      assert.equal(secondDisconnect!.room.connections.guest.abandonmentDeadline, secondDisconnect!.room.connections.host.abandonmentDeadline);
      now += 15_000;
      const final = await service.expireAbandonment(roomId, now);
      assert.equal(final?.status, 'finished');
      assert.equal(final?.result?.reason, 'mutual_abandonment');
      assert.equal(final?.result?.winnerUid, null);
    } finally {
      if (previousPolicy === undefined) delete process.env.MULTIPLAYER_DISCONNECT_POLICY;
      else process.env.MULTIPLAYER_DISCONNECT_POLICY = previousPolicy;
    }
  });

  it('accepts a move just before flag fall and gives timeout priority at and after the boundary', async () => {
    const createFastRoom = async () => {
      const room = await service.create(host.localId, 'Host player', {
        matchType: 'casual', initialTime: 60, increment: 0, hostColor: 'white',
      });
      createdRooms.push(room.roomId);
      return room.roomId;
    };
    const beforeId = await createFastRoom();
    await startRoom(beforeId);
    now += 59_999;
    assert.equal((await service.move(beforeId, host.localId, 'e2', 'e4')).status, 'playing');

    const exactId = await createFastRoom();
    await startRoom(exactId);
    now += 60_000;
    const exact = await service.move(exactId, host.localId, 'e2', 'e4');
    assert.equal(exact.status, 'finished');
    assert.equal(exact.result?.reason, 'timeout');
    assert.doesNotMatch(exact.game.pgn, /1\. e4/);

    const afterId = await createFastRoom();
    await startRoom(afterId);
    now += 60_001;
    const after = await service.move(afterId, host.localId, 'e2', 'e4');
    assert.equal(after.result?.reason, 'timeout');
    assert.doesNotMatch(after.game.pgn, /1\. e4/);
  });

  it('recovers connected seats as persisted deadlines after a backend restart', async () => {
    const roomId = await createDirect();
    await startRoom(roomId);
    const pending = await service.disconnect(roomId, host.localId, `host-${roomId}`);
    now += 2_000;
    await service.recoverAfterRestart();
    const room = await service.getForUser(roomId, host.localId);
    assert.equal(room.connections.host.connected, false);
    assert.equal(room.connections.guest.connected, false);
    assert.equal(room.connections.host.abandonmentDeadline, pending?.deadline);
    assert.equal(Date.parse(room.connections.guest.abandonmentDeadline!), now + 30_000);
  });

  it('saves casual multiplayer history and updates a separate rated category exactly once', async () => {
    const roomId = await createDirect(host.localId, true);
    await db.collection('users').doc(host.localId).set({ ratings: { computer: { rating: 1500 } } }, { merge: true });
    await db.collection('users').doc(guest.localId).set({ ratings: { computer: { rating: 1500 } } }, { merge: true });
    await startRoom(roomId);
    const result = await service.resign(roomId, guest.localId);
    assert.equal(result.result?.winnerUid, host.localId);
    assert.equal(result.status, 'finished');
    const hostGames = await db.collection('games').where('userId', '==', host.localId).get();
    const rated = hostGames.docs.find(doc => doc.get('clientGameId') === `multiplayer-${roomId}`);
    assert.ok(rated);
    assert.equal(rated.get('gameMode'), 'multiplayer');
    assert.equal(rated.get('result'), 'win');
    assert.equal(rated.get('ratingSnapshot.ratingType'), 'multiplayer');
    const hostProfile = (await db.collection('users').doc(host.localId).get()).data()!;
    assert.equal(hostProfile.ratings.computer.rating, 1500);
    assert.equal(hostProfile.ratings.multiplayer.blitz.gamesPlayed, 1);
    await assert.rejects(service.resign(roomId, guest.localId), /active/i);
    assert.equal((await db.collection('users').doc(host.localId).collection('ratingHistory').get()).size, 1);

    const ratingBeforeCasual = hostProfile.ratings.multiplayer.blitz.gamesPlayed;
    const casualRoomId = await createDirect(host.localId, false);
    await startRoom(casualRoomId);
    await service.resign(casualRoomId, guest.localId);
    const afterCasual = (await db.collection('users').doc(host.localId).get()).data()!;
    assert.equal(afterCasual.ratings.multiplayer.blitz.gamesPlayed, ratingBeforeCasual);
    const casual = (await db.collection('games').where('userId', '==', host.localId).get()).docs
      .find(doc => doc.get('clientGameId') === `multiplayer-${casualRoomId}`);
    assert.equal(casual?.get('rated'), false);
    assert.equal(casual?.get('ratingSnapshot'), undefined);
  });

  it('authenticates Socket.IO handshakes and requires room membership for socket events', async () => {
    const roomResponse = await api('/api/multiplayer/rooms', host.idToken, roomSettings);
    assert.equal(roomResponse.status, 201);
    const created = await roomResponse.json() as { room: { roomId: string } };
    const roomId = created.room.roomId;
    createdRooms.push(roomId);
    const bad = clientIo(apiBase, { auth: { token: 'invalid' }, reconnection: false, transports: ['websocket'] });
    await new Promise<void>(resolve => { bad.once('connect_error', () => resolve()); setTimeout(resolve, 3000); });
    assert.equal(bad.connected, false);
    bad.disconnect();

    const socket: Socket = clientIo(apiBase, { auth: { token: host.idToken }, reconnection: false, transports: ['websocket'] });
    let guestSocket: Socket | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Socket.IO connection timed out.')), 8_000);
        socket.once('connect', () => { clearTimeout(timeout); resolve(); });
        socket.once('connect_error', error => { clearTimeout(timeout); reject(error); });
      });
      const state = new Promise<{ roomId: string }>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('The authenticated socket did not receive room state.')), 5_000);
        socket.once('room:state', value => { clearTimeout(timeout); resolve(value); });
        socket.once('room:error', (value: { message?: string }) => {
          clearTimeout(timeout);
          reject(new Error(`Socket room join failed: ${value.message ?? 'unknown error'}`));
        });
      });
      socket.emit('room:join', { roomId });
      assert.equal((await state).roomId, roomId);
      assert.equal((await db.collection('multiplayerRooms').doc(roomId).get()).get('connections.host.connected'), true);

      assert.equal((await api(`/api/multiplayer/rooms/${roomId}/join`, guest.idToken, {})).status, 200);
      guestSocket = clientIo(apiBase, { auth: { token: guest.idToken }, reconnection: false, transports: ['websocket'] });
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Guest Socket.IO connection timed out.')), 8_000);
        guestSocket!.once('connect', () => { clearTimeout(timeout); resolve(); });
        guestSocket!.once('connect_error', error => { clearTimeout(timeout); reject(error); });
      });
      const started = new Promise<{ status: string }>(resolve => socket.once('room:state', resolve));
      const disconnected = new Promise<{ seat: string; deadline: string }>(resolve => guestSocket!.once('player:disconnected', resolve));
      guestSocket.emit('room:join', { roomId });
      assert.equal((await started).status, 'playing');
      const notification = disconnected;
      socket.disconnect();
      const event = await notification;
      assert.equal(event.seat, 'host');
      const stored = (await db.collection('multiplayerRooms').doc(roomId).get()).data()!;
      assert.equal(stored.connections.host.connected, false);
      assert.equal(stored.connections.host.abandonmentDeadline.toMillis(), Date.parse(event.deadline));
    } finally { socket.disconnect(); }
    guestSocket?.disconnect();
  });
});
