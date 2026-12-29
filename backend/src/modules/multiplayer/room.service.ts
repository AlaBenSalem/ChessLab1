import { createHash, randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Chess } from 'chess.js';
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { getFirebaseServices } from '../../config/firebase.js';
import { calculateElo, defaultRatingRecord, type RatingRecord } from '../../services/eloRating.js';
import { MultiplayerError, type MultiplayerRoom, type PlayerColor, type RatingCategory, type RoomSnapshot, type Seat } from './multiplayer.types.js';
import { oppositeColor, parseCreateRoom, ratingCategory, type CreateRoomSettings } from './multiplayer.validation.js';
import { ABANDONMENT_DURATION_MS, MUTUAL_DISCONNECT_DURATION_MS, addSocket, configuredDisconnectPolicy, isTurnAware, reconnectGraceMs, removeSocket, resolveAbandonment } from './abandonment.policy.js';

const ROOM_COLLECTION = 'multiplayerRooms';
const ROOM_ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** Epoch-compatible time that cannot jump when the host wall clock is adjusted mid-process. */
export const serverNowMs = () => Math.floor(performance.timeOrigin + performance.now());

function makeRoomId(): string {
  const bytes = randomBytes(12);
  let result = '';
  for (const byte of bytes) result += ROOM_ID_ALPHABET[byte % ROOM_ID_ALPHABET.length];
  return result;
}

function roomTtlMs(): number {
  const configured = Number(process.env.MULTIPLAYER_ROOM_TTL_MINUTES ?? 30);
  const minutes = Number.isFinite(configured) ? Math.min(1440, Math.max(5, configured)) : 30;
  return minutes * 60_000;
}

function seatFor(room: MultiplayerRoom, uid: string): Seat | null {
  if (room.host.uid === uid) return 'host';
  if (room.guest?.uid === uid) return 'guest';
  return null;
}

function roomName(room: MultiplayerRoom, uid: string): string {
  return (room.host.uid === uid ? room.host : room.guest)?.displayName ?? 'ChessLab player';
}

const iso = (stamp: Timestamp | null | undefined) => stamp?.toDate().toISOString() ?? null;

export function toRoomSnapshot(room: MultiplayerRoom, snapshotMs = serverNowMs()): RoomSnapshot {
  const elapsed = room.status === 'playing' && room.game.activeSince
    ? Math.max(0, snapshotMs - room.game.activeSince.toMillis())
    : 0;
  const activeKey = room.game.turn === 'white' ? 'whiteTimeMs' : 'blackTimeMs';
  const activeValue = room.game[activeKey];
  return {
    ...room,
    createdAt: room.createdAt.toDate().toISOString(),
    expiresAt: room.expiresAt.toDate().toISOString(),
    finishedAt: iso(room.finishedAt),
    clockSnapshotAt: new Date(snapshotMs).toISOString(),
    game: {
      ...room.game,
      ...(activeValue !== null && elapsed > 0 ? { [activeKey]: Math.max(0, activeValue - elapsed) } : {}),
      activeSince: iso(room.game.activeSince),
    },
    connections: {
      host: {
        connected: room.connections.host.connected,
        disconnectedAt: iso(room.connections.host.disconnectedAt),
        abandonmentDeadline: iso(room.connections.host.abandonmentDeadline),
      },
      guest: {
        connected: room.connections.guest.connected,
        disconnectedAt: iso(room.connections.guest.disconnectedAt),
        abandonmentDeadline: iso(room.connections.guest.abandonmentDeadline),
      },
    },
  };
}

function timestamp(value: unknown): number | null {
  return value instanceof Timestamp ? value.toMillis() : null;
}

function abandonmentDeadlineAt(room: MultiplayerRoom): number {
  const hostDeadline = timestamp(room.connections.host.abandonmentDeadline);
  const guestDeadline = timestamp(room.connections.guest.abandonmentDeadline);
  if (!room.connections.host.connected && !room.connections.guest.connected) {
    return hostDeadline !== null && guestDeadline !== null ? Math.max(hostDeadline, guestDeadline) : Number.POSITIVE_INFINITY;
  }
  if (!room.connections.host.connected) return hostDeadline ?? Number.POSITIVE_INFINITY;
  if (!room.connections.guest.connected) return guestDeadline ?? Number.POSITIVE_INFINITY;
  return Number.POSITIVE_INFINITY;
}

function clockDeadlineAt(room: MultiplayerRoom): number {
  const key = room.game.turn === 'white' ? 'whiteTimeMs' : 'blackTimeMs';
  const remaining = room.game[key];
  return remaining !== null && room.game.activeSince
    ? room.game.activeSince.toMillis() + remaining
    : Number.POSITIVE_INFINITY;
}

function plainRoom(value: DocumentData): MultiplayerRoom {
  return value as MultiplayerRoom;
}

function defaultRecord(value: unknown): RatingRecord {
  if (!value || typeof value !== 'object') return defaultRatingRecord();
  const stored = value as Partial<RatingRecord>;
  const base = defaultRatingRecord();
  const rating = Number.isFinite(stored.rating) && (stored.rating ?? -1) >= 0 ? stored.rating! : base.rating;
  const gamesPlayed = Number.isFinite(stored.gamesPlayed) && (stored.gamesPlayed ?? -1) >= 0 ? stored.gamesPlayed! : 0;
  return {
    rating,
    highestRating: Math.max(rating, Number.isFinite(stored.highestRating) ? stored.highestRating! : rating),
    gamesPlayed,
    wins: stored.wins ?? 0,
    losses: stored.losses ?? 0,
    draws: stored.draws ?? 0,
    provisional: gamesPlayed < 20,
  };
}

function gameDocumentId(uid: string, roomId: string): string {
  return createHash('sha256').update(`${uid}\0multiplayer-${roomId}`).digest('hex');
}

function pgnWithResult(room: MultiplayerRoom, pgnResult: string): string {
  const chess = new Chess();
  try {
    if (room.game.pgn.trim()) chess.loadPgn(room.game.pgn);
  } catch {
    // A valid initial position is still enough to save a no-move abandonment.
  }
  chess.header('White', room.host.color === 'white' ? room.host.displayName : room.guest?.displayName ?? 'Guest');
  chess.header('Black', room.host.color === 'black' ? room.host.displayName : room.guest?.displayName ?? 'Guest');
  chess.header('Result', pgnResult);
  return chess.pgn({ maxWidth: 80, newline: '\n' });
}

async function finishInTransaction(
  transaction: Transaction,
  ref: DocumentReference,
  room: MultiplayerRoom,
  winnerUid: string | null,
  reason: string,
  now: Timestamp,
): Promise<MultiplayerRoom> {
  const guest = room.guest;
  if (!guest) throw new MultiplayerError('room_not_ready', 'Both players must join before the game can finish.', 409);
  const whiteUid = room.host.color === 'white' ? room.host.uid : guest.uid;
  const blackUid = room.host.color === 'black' ? room.host.uid : guest.uid;
  const white = room.host.color === 'white' ? room.host : guest;
  const black = room.host.color === 'black' ? room.host : guest;
  const pgnResult = winnerUid === null ? '1/2-1/2' : winnerUid === whiteUid ? '1-0' : '0-1';
  const finalPgn = pgnWithResult(room, pgnResult);
  const activeClockKey = room.game.turn === 'white' ? 'whiteTimeMs' : 'blackTimeMs';
  const activeClock = room.game[activeClockKey];
  const settledClock = activeClock === null
    ? null
    : reason === 'timeout'
      ? 0
      : Math.max(0, activeClock - (room.game.activeSince ? Math.max(0, now.toMillis() - room.game.activeSince.toMillis()) : 0));
  const finalRoom: MultiplayerRoom = {
    ...room,
    status: 'finished',
    game: {
      ...room.game,
      [activeClockKey]: settledClock,
      activeSince: null,
      clockRevision: (room.game.clockRevision ?? 0) + 1,
      pgn: finalPgn,
      drawOfferUid: null,
    },
    result: {
      winnerUid,
      loserUid: winnerUid === null ? null : winnerUid === room.host.uid ? guest.uid : room.host.uid,
      reason,
    },
    finishedAt: now,
  };

  const players = [room.host, guest] as const;
  const profiles = players.map(player => ref.firestore.collection('users').doc(player.uid));
  const gameRefs = players.map(player => ref.firestore.collection('games').doc(gameDocumentId(player.uid, room.roomId)));
  const [hostProfile, guestProfile, hostGame, guestGame] = await Promise.all([
    transaction.get(profiles[0]!), transaction.get(profiles[1]!),
    transaction.get(gameRefs[0]!), transaction.get(gameRefs[1]!),
  ]);
  const profileSnapshots = [hostProfile, guestProfile];
  const gameSnapshots = [hostGame, guestGame];
  const elapsed = Math.max(0, Math.floor((now.toMillis() - room.createdAt.toMillis()) / 1000));
  const category = room.settings.ratingCategory;

  for (let index = 0; index < players.length; index += 1) {
    if (gameSnapshots[index]!.exists) continue;
    const player = players[index]!;
    const profileRef = profiles[index]!;
    const playerResult = winnerUid === null ? 'draw' : winnerUid === player.uid ? 'win' : 'loss';
    const profile = profileSnapshots[index]!.data() ?? {};
    const ratingContainer = profile.ratings && typeof profile.ratings === 'object' ? profile.ratings as DocumentData : {};
    const multiplayer = ratingContainer.multiplayer && typeof ratingContainer.multiplayer === 'object' ? ratingContainer.multiplayer as DocumentData : {};
    let ratingSnapshot: Record<string, unknown> | undefined;
    let ratingUpdate: Record<string, unknown> | undefined;
    if (room.matchType === 'rated') {
      const prior = defaultRecord(multiplayer[category]);
      const opponentProfile = profileSnapshots[index === 0 ? 1 : 0]!.data() ?? {};
      const opponentRatings = opponentProfile.ratings && typeof opponentProfile.ratings === 'object'
        ? (opponentProfile.ratings as DocumentData).multiplayer as DocumentData | undefined
        : undefined;
      const opponentRecord = defaultRecord(opponentRatings?.[category]);
      const elo = calculateElo(prior.rating, opponentRecord.rating, playerResult, prior.gamesPlayed);
      // Multiplayer uses the same ELO formula but an independent category and rating history.
      ratingSnapshot = {
        rated: true,
        ratingType: 'multiplayer',
        category,
        playerRatingBefore: elo.ratingBefore,
        playerRatingAfter: elo.ratingAfter,
        ratingChange: elo.ratingChange,
        ratingSystemVersion: 'chesslab-multiplayer-elo-v1',
        provisional: elo.provisional,
      };
      ratingUpdate = {
        rating: elo.ratingAfter,
        highestRating: Math.max(prior.highestRating, elo.ratingAfter),
        gamesPlayed: prior.gamesPlayed + 1,
        wins: prior.wins + (playerResult === 'win' ? 1 : 0),
        losses: prior.losses + (playerResult === 'loss' ? 1 : 0),
        draws: prior.draws + (playerResult === 'draw' ? 1 : 0),
        provisional: elo.provisional && prior.gamesPlayed + 1 < 20,
        lastUpdated: now,
      };
    }
    const recordRef = gameRefs[index]!;
    transaction.create(recordRef, {
      userId: player.uid,
      clientGameId: `multiplayer-${room.roomId}`,
      whitePlayer: white.displayName,
      blackPlayer: black.displayName,
      userColor: player.color,
      gameMode: 'multiplayer',
      result: playerResult,
      termination: reason,
      pgn: finalPgn,
      duration: elapsed,
      startingFen: new Chess().fen(),
      rated: room.matchType === 'rated',
      ...(ratingSnapshot ? { ratingSnapshot } : {}),
      playedAt: now,
    });
    transaction.set(profileRef, {
      gamesPlayed: FieldValue.increment(1),
      [playerResult === 'win' ? 'wins' : playerResult === 'loss' ? 'losses' : 'draws']: FieldValue.increment(1),
      ...(ratingUpdate ? { ratings: { multiplayer: { [category]: ratingUpdate } } } : {}),
    }, { merge: true });
    if (ratingSnapshot) {
      transaction.create(profileRef.collection('ratingHistory').doc(recordRef.id), {
        gameId: recordRef.id,
        ratingType: 'multiplayer',
        category,
        ratingBefore: ratingSnapshot.playerRatingBefore,
        ratingAfter: ratingSnapshot.playerRatingAfter,
        ratingChange: ratingSnapshot.ratingChange,
        ratingSystemVersion: 'chesslab-multiplayer-elo-v1',
        createdAt: now,
      });
    }
  }
  transaction.set(ref, finalRoom);
  return finalRoom;
}

export class RoomService {
  constructor(private readonly firestore: Firestore, private readonly now = serverNowMs) {}

  private ref(roomId: string) { return this.firestore.collection(ROOM_COLLECTION).doc(roomId); }

  async create(uid: string, displayName: string, input: unknown): Promise<RoomSnapshot> {
    const settings: CreateRoomSettings = parseCreateRoom(input);
    const createdAt = Timestamp.fromMillis(this.now());
    const roomId = makeRoomId();
    const color = settings.hostColor;
    const room: MultiplayerRoom = {
      roomId,
      host: { uid, displayName: displayName.trim().slice(0, 80) || 'ChessLab player', color },
      guest: null,
      status: 'waiting',
      matchType: settings.matchType,
      settings: {
        ...settings,
        ratingCategory: settings.initialTime === null ? 'rapid' : ratingCategory(settings.initialTime),
        disconnectPolicy: configuredDisconnectPolicy(),
      },
      game: {
        fen: new Chess().fen(), pgn: '', turn: 'white', moveNumber: 1,
        whiteTimeMs: settings.initialTime === null ? null : settings.initialTime * 1000,
        blackTimeMs: settings.initialTime === null ? null : settings.initialTime * 1000,
        activeSince: null, drawOfferUid: null, clockRevision: 0,
      },
      connections: {
        host: { connected: false, socketIds: [], disconnectedAt: null, abandonmentDeadline: null },
        guest: { connected: false, socketIds: [], disconnectedAt: null, abandonmentDeadline: null },
      },
      result: null,
      createdAt,
      expiresAt: Timestamp.fromMillis(this.now() + roomTtlMs()),
      finishedAt: null,
    };
    await this.ref(roomId).create(room);
    return toRoomSnapshot(room, this.now());
  }

  async getForUser(roomId: string, uid: string): Promise<RoomSnapshot> {
    const ref = this.ref(roomId);
    const room = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new MultiplayerError('room_not_found', 'Invitation link is invalid.', 404);
      const current = plainRoom(snapshot.data()!);
      if (!seatFor(current, uid)) throw new MultiplayerError('not_a_player', 'Join this room with its invitation link first.', 403);
      if (current.status === 'waiting' && current.expiresAt.toMillis() <= this.now()) {
        const expired = { ...current, status: 'expired' as const };
        transaction.set(ref, expired);
        return expired;
      }
      return current;
    });
    return toRoomSnapshot(room, this.now());
  }

  async join(roomId: string, uid: string, displayName: string): Promise<RoomSnapshot> {
    const ref = this.ref(roomId);
    const outcome = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return { error: new MultiplayerError('room_not_found', 'Invitation link is invalid.', 404) } as const;
      const room = plainRoom(snapshot.data()!);
      if (room.status === 'waiting' && room.expiresAt.toMillis() <= this.now()) {
        const expired = { ...room, status: 'expired' as const };
        transaction.set(ref, expired);
        return { error: new MultiplayerError('room_expired', 'This invitation has expired.', 410) } as const;
      }
      if (room.host.uid === uid) return { error: new MultiplayerError('host_cannot_join', 'The host already owns this seat and cannot join as their own opponent.', 409) } as const;
      if (room.guest?.uid === uid) return { room } as const;
      if (room.status !== 'waiting') {
        return { error: new MultiplayerError(room.status === 'expired' ? 'room_expired' : 'room_unavailable', 'This room is no longer available.', 409) } as const;
      }
      const guestColor = oppositeColor(room.host.color);
      const next: MultiplayerRoom = {
        ...room,
        guest: { uid, displayName: displayName.trim().slice(0, 80) || 'ChessLab player', color: guestColor },
        status: 'ready',
      };
      transaction.set(ref, next);
      return { room: next } as const;
    });
    if ('error' in outcome) throw outcome.error;
    return toRoomSnapshot(outcome.room, this.now());
  }

  async cancel(roomId: string, uid: string): Promise<RoomSnapshot> {
    const ref = this.ref(roomId);
    const outcome = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return { error: new MultiplayerError('room_not_found', 'Room was not found.', 404) } as const;
      const room = plainRoom(snapshot.data()!);
      if (room.host.uid !== uid) return { error: new MultiplayerError('not_host', 'Only the host can cancel this room.', 403) } as const;
      if (room.status !== 'waiting') return { error: new MultiplayerError('room_unavailable', 'Only a waiting room can be cancelled.', 409) } as const;
      const next = { ...room, status: 'cancelled' as const };
      transaction.set(ref, next);
      return { room: next } as const;
    });
    if ('error' in outcome) throw outcome.error;
    return toRoomSnapshot(outcome.room, this.now());
  }

  async connect(roomId: string, uid: string, socketId: string): Promise<{ room: RoomSnapshot; reconnected: boolean; reconnectDeadline: string | null }> {
    const ref = this.ref(roomId);
    const result = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new MultiplayerError('room_not_found', 'Room was not found.', 404);
      const room = plainRoom(snapshot.data()!);
      const seat = seatFor(room, uid);
      if (!seat) throw new MultiplayerError('not_a_player', 'You are not a player in this room.', 403);
      if (room.status === 'waiting' && room.expiresAt.toMillis() <= this.now()) {
        const expired = { ...room, status: 'expired' as const };
        transaction.set(ref, expired);
        return { room: expired, reconnected: false, reconnectDeadline: null };
      }
      if (!['waiting', 'ready', 'playing'].includes(room.status)) throw new MultiplayerError('room_unavailable', 'This room is not active.', 409);
      const connection = room.connections[seat];
      const wasDisconnected = !connection.connected && connection.abandonmentDeadline !== null;
      const reconnectDeadline = wasDisconnected ? iso(connection.abandonmentDeadline) : null;
      const nextConnection = addSocket({
        connected: connection.connected,
        socketIds: connection.socketIds,
        disconnectedAt: timestamp(connection.disconnectedAt),
        abandonmentDeadline: timestamp(connection.abandonmentDeadline),
      }, socketId, this.now());
      if (!nextConnection) {
        return { room, expired: true, reconnected: false, reconnectDeadline: null };
      }
      const hostConnected = room.connections.host.connected || seat === 'host';
      const guestConnected = room.connections.guest.connected || seat === 'guest';
      const start = room.status === 'ready' && hostConnected && guestConnected;
      const movingPlayerSeat = room.guest && room.host.color === room.game.turn ? 'host' : 'guest';
      const resumesClock = !isTurnAware(room) && room.status === 'playing' && wasDisconnected && room.game.activeSince === null && movingPlayerSeat === seat;
      const next: MultiplayerRoom = {
        ...room,
        connections: {
          ...room.connections,
          [seat]: {
            ...connection, connected: nextConnection.connected, socketIds: nextConnection.socketIds,
            disconnectedAt: null, abandonmentDeadline: null,
          },
        },
        status: start ? 'playing' : room.status,
        game: {
          ...room.game,
          ...(start || resumesClock ? { activeSince: Timestamp.fromMillis(this.now()) } : {}),
          clockRevision: (room.game.clockRevision ?? 0) + 1,
        },
      };
      transaction.set(ref, next);
      return { room: next, reconnected: wasDisconnected, reconnectDeadline };
    });
    if (result.expired) {
      await this.expireAbandonment(roomId, this.now());
      throw new MultiplayerError('abandonment_expired', 'The reconnection deadline has passed.', 409);
    }
    if (result.room.status === 'expired') throw new MultiplayerError('room_expired', 'This invitation has expired.', 410);
    return { room: toRoomSnapshot(result.room, this.now()), reconnected: result.reconnected, reconnectDeadline: result.reconnectDeadline };
  }

  async disconnect(roomId: string, uid: string, socketId: string): Promise<{ room: RoomSnapshot; seat: Seat; deadline: string | null } | null> {
    const ref = this.ref(roomId);
    const output = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return null;
      const room = plainRoom(snapshot.data()!);
      const seat = seatFor(room, uid);
      if (!seat) return null;
      const connection = room.connections[seat];
      const currentState = {
        connected: connection.connected,
        socketIds: connection.socketIds,
        disconnectedAt: timestamp(connection.disconnectedAt),
        abandonmentDeadline: timestamp(connection.abandonmentDeadline),
      };
      const disconnectedAtMs = this.now();
      const turnAware = isTurnAware(room);
      const updatedBase = removeSocket(currentState, socketId, disconnectedAtMs, room.status === 'playing' && !turnAware);
      const isDisconnectedPlayerTurn = (seat === 'host' ? room.host : room.guest)?.color === room.game.turn;
      const updated = turnAware && updatedBase.disconnectedAt !== null
        ? {
            ...updatedBase,
            abandonmentDeadline: room.status === 'playing' && isDisconnectedPlayerTurn
              ? disconnectedAtMs + reconnectGraceMs(room.settings.initialTime, room.settings.increment)
              : null,
          }
        : updatedBase;
      if (updated === currentState) return { room, seat, deadline: iso(connection.abandonmentDeadline) };
      const disconnectedAt = updated.disconnectedAt === null ? null : Timestamp.fromMillis(updated.disconnectedAt);
      const deadline = updated.abandonmentDeadline === null ? null : Timestamp.fromMillis(updated.abandonmentDeadline);
      let game = room.game;
      const disconnectingPlayerTurn = room[seat === 'host' ? 'host' : 'guest']?.color === room.game.turn;
      if (!turnAware && room.status === 'playing' && disconnectingPlayerTurn && room.game.activeSince) {
        const clockKey = room.game.turn === 'white' ? 'whiteTimeMs' : 'blackTimeMs';
        const currentTime = room.game[clockKey];
        if (currentTime !== null) {
          const remaining = currentTime - Math.max(0, this.now() - room.game.activeSince.toMillis());
          game = { ...room.game, [clockKey]: Math.max(0, remaining), activeSince: null, clockRevision: (room.game.clockRevision ?? 0) + 1 };
          if (remaining <= 0 && room.guest) {
            const opponentUid = seat === 'host' ? room.guest.uid : room.host.uid;
            const timeoutRoom: MultiplayerRoom = {
              ...room,
              game,
              connections: {
                ...room.connections,
                [seat]: { ...connection, connected: updated.connected, socketIds: updated.socketIds, disconnectedAt, abandonmentDeadline: deadline },
              },
            };
            const finished = await finishInTransaction(transaction, ref, timeoutRoom, opponentUid, 'timeout', Timestamp.fromMillis(this.now()));
            return { room: finished, seat, deadline: iso(deadline) };
          }
        }
      }
      const next: MultiplayerRoom = {
        ...room,
        game: { ...game, clockRevision: (room.game.clockRevision ?? 0) + 1 },
        connections: {
          ...room.connections,
          [seat]: { ...connection, connected: updated.connected, socketIds: updated.socketIds, disconnectedAt, abandonmentDeadline: deadline },
        },
      };
      if (turnAware && next.status === 'playing' && !next.connections.host.connected && !next.connections.guest.connected) {
        const mutualDeadline = Timestamp.fromMillis(disconnectedAtMs + MUTUAL_DISCONNECT_DURATION_MS);
        next.connections.host.abandonmentDeadline = mutualDeadline;
        next.connections.guest.abandonmentDeadline = mutualDeadline;
      }
      transaction.set(ref, next);
      return { room: next, seat, deadline: iso(next.connections[seat].abandonmentDeadline) };
    });
    return output ? { ...output, room: toRoomSnapshot(output.room, this.now()) } : null;
  }

  async move(roomId: string, uid: string, from: string, to: string, promotion?: string, requestId?: string): Promise<RoomSnapshot> {
    const ref = this.ref(roomId);
    const result = await this.firestore.runTransaction(async transaction => {
      const nowMs = this.now();
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new MultiplayerError('room_not_found', 'Room was not found.', 404);
      const room = plainRoom(snapshot.data()!);
      const seat = seatFor(room, uid);
      if (!seat) throw new MultiplayerError('not_a_player', 'You are not a player in this room.', 403);
      const requestRef = requestId ? ref.collection('moveRequests').doc(requestId) : null;
      if (requestRef) {
        const requestSnapshot = await transaction.get(requestRef);
        if (requestSnapshot.exists) {
          if (requestSnapshot.get('uid') !== uid) throw new MultiplayerError('invalid_move', 'Move request ID is already in use.');
          return room;
        }
      }
      if (room.status !== 'playing' || !room.guest) throw new MultiplayerError('game_not_active', 'The game is not active.', 409);
      const abandonment = resolveAbandonment(
        { uid: room.host.uid, connected: room.connections.host.connected, deadline: timestamp(room.connections.host.abandonmentDeadline) },
        { uid: room.guest.uid, connected: room.connections.guest.connected, deadline: timestamp(room.connections.guest.abandonmentDeadline) },
        nowMs,
      );
      const clockAt = clockDeadlineAt(room);
      if (abandonment && abandonmentDeadlineAt(room) < clockAt) {
        return finishInTransaction(transaction, ref, room, abandonment.winnerUid, abandonment.reason, Timestamp.fromMillis(nowMs));
      }
      if (clockAt <= nowMs) {
        const currentPlayerIsHost = room.host.color === room.game.turn;
        return finishInTransaction(transaction, ref, room, currentPlayerIsHost ? room.guest.uid : room.host.uid, 'timeout', Timestamp.fromMillis(nowMs));
      }
      if (abandonment) {
        return finishInTransaction(transaction, ref, room, abandonment.winnerUid, abandonment.reason, Timestamp.fromMillis(nowMs));
      }
      const color = seat === 'host' ? room.host.color : room.guest!.color;
      if (!room.connections[seat].connected) throw new MultiplayerError('not_connected', 'Reconnect before moving.', 409);
      if (room.game.turn !== color) throw new MultiplayerError('not_your_turn', 'Wait for your opponent to move.', 409);
      let chess: Chess;
      try {
        chess = new Chess();
        if (room.game.pgn) chess.loadPgn(room.game.pgn);
      } catch {
        chess = new Chess(room.game.fen);
      }
      const clockKey = color === 'white' ? 'whiteTimeMs' : 'blackTimeMs';
      const currentTime = room.game[clockKey];
      const elapsed = room.game.activeSince ? Math.max(0, nowMs - room.game.activeSince.toMillis()) : 0;
      try {
        chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      } catch {
        throw new MultiplayerError('invalid_move', 'That move is not legal.', 400);
      }
      const pgnResult = chess.isCheckmate() ? (color === 'white' ? '1-0' : '0-1') : chess.isDraw() ? '1/2-1/2' : '*';
      chess.header('White', room.host.color === 'white' ? room.host.displayName : room.guest.displayName);
      chess.header('Black', room.host.color === 'black' ? room.host.displayName : room.guest.displayName);
      chess.header('Result', pgnResult);
      const nextWhiteTime = color === 'white' && currentTime !== null ? Math.max(0, currentTime - elapsed) + room.settings.increment * 1000 : room.game.whiteTimeMs;
      const nextBlackTime = color === 'black' && currentTime !== null ? Math.max(0, currentTime - elapsed) + room.settings.increment * 1000 : room.game.blackTimeMs;
      const nextGame = {
        ...room.game,
        fen: chess.fen(), pgn: chess.pgn({ maxWidth: 80, newline: '\n' }),
        turn: chess.turn() === 'w' ? 'white' as const : 'black' as const,
        moveNumber: Math.floor(chess.moveNumber()),
        whiteTimeMs: nextWhiteTime, blackTimeMs: nextBlackTime,
        activeSince: Timestamp.fromMillis(nowMs), drawOfferUid: null,
        clockRevision: (room.game.clockRevision ?? 0) + 1,
      };
      let connections = room.connections;
      if (isTurnAware(room)) {
        const nextSeat: Seat = room.host.color === nextGame.turn ? 'host' : 'guest';
        const nextConnection = connections[nextSeat];
        if (!nextConnection.connected && nextConnection.abandonmentDeadline === null) {
          connections = {
            ...connections,
            [nextSeat]: {
              ...nextConnection,
              abandonmentDeadline: Timestamp.fromMillis(nowMs + reconnectGraceMs(room.settings.initialTime, room.settings.increment)),
            },
          };
        }
      }
      const next: MultiplayerRoom = { ...room, game: nextGame, connections };
      if (chess.isGameOver()) {
        const winnerUid = chess.isCheckmate() ? seat === 'host' ? room.host.uid : room.guest.uid : null;
        const reason = chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate' : 'draw';
        const finished = await finishInTransaction(transaction, ref, next, winnerUid, reason, Timestamp.fromMillis(nowMs));
        if (requestRef) transaction.create(requestRef, { uid, from, to, promotion: promotion ?? null, acceptedAt: Timestamp.fromMillis(nowMs) });
        return finished;
      }
      transaction.set(ref, next);
      if (requestRef) transaction.create(requestRef, { uid, from, to, promotion: promotion ?? null, acceptedAt: Timestamp.fromMillis(nowMs) });
      return next;
    });
    return toRoomSnapshot(result, this.now());
  }

  async resign(roomId: string, uid: string): Promise<RoomSnapshot> {
    const ref = this.ref(roomId);
    const result = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new MultiplayerError('room_not_found', 'Room was not found.', 404);
      const room = plainRoom(snapshot.data()!);
      const seat = seatFor(room, uid);
      if (!seat) throw new MultiplayerError('not_a_player', 'You are not a player in this room.', 403);
      if (room.status !== 'playing' || !room.guest) throw new MultiplayerError('game_not_active', 'The game is not active.', 409);
      const opponentUid = seat === 'host' ? room.guest.uid : room.host.uid;
      return finishInTransaction(transaction, ref, room, opponentUid, 'resignation', Timestamp.fromMillis(this.now()));
    });
    return toRoomSnapshot(result, this.now());
  }

  async expireClock(roomId: string, at = this.now()): Promise<RoomSnapshot | null> {
    const ref = this.ref(roomId);
    const result = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return null;
      const room = plainRoom(snapshot.data()!);
      if (room.status !== 'playing' || !room.guest || !room.game.activeSince) return room;
      const currentTime = room.game.turn === 'white' ? room.game.whiteTimeMs : room.game.blackTimeMs;
      if (currentTime === null || currentTime - Math.max(0, at - room.game.activeSince.toMillis()) > 0) return room;
      const abandonment = resolveAbandonment(
        { uid: room.host.uid, connected: room.connections.host.connected, deadline: timestamp(room.connections.host.abandonmentDeadline) },
        { uid: room.guest.uid, connected: room.connections.guest.connected, deadline: timestamp(room.connections.guest.abandonmentDeadline) },
        at,
      );
      if (abandonment && abandonmentDeadlineAt(room) < clockDeadlineAt(room)) {
        return finishInTransaction(transaction, ref, room, abandonment.winnerUid, abandonment.reason, Timestamp.fromMillis(at));
      }
      const currentPlayerIsHost = room.host.color === room.game.turn;
      const winnerUid = currentPlayerIsHost ? room.guest.uid : room.host.uid;
      return finishInTransaction(transaction, ref, room, winnerUid, 'timeout', Timestamp.fromMillis(at));
    });
    return result ? toRoomSnapshot(result, this.now()) : null;
  }

  async offerDraw(roomId: string, uid: string, accept: boolean): Promise<RoomSnapshot> {
    const ref = this.ref(roomId);
    const result = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new MultiplayerError('room_not_found', 'Room was not found.', 404);
      const room = plainRoom(snapshot.data()!);
      if (!seatFor(room, uid)) throw new MultiplayerError('not_a_player', 'You are not a player in this room.', 403);
      if (room.status !== 'playing' || !room.guest) throw new MultiplayerError('game_not_active', 'The game is not active.', 409);
      if (accept && room.game.drawOfferUid && room.game.drawOfferUid !== uid) {
        const draw = { ...room, game: { ...room.game, drawOfferUid: null } };
        return finishInTransaction(transaction, ref, draw, null, 'draw_agreement', Timestamp.fromMillis(this.now()));
      }
      if (accept) throw new MultiplayerError('no_draw_offer', 'There is no offer to accept.', 409);
      if (room.game.drawOfferUid && room.game.drawOfferUid !== uid) throw new MultiplayerError('draw_offer_pending', 'Your opponent has already offered a draw.', 409);
      const next = { ...room, game: { ...room.game, drawOfferUid: room.game.drawOfferUid === uid ? null : uid } };
      transaction.set(ref, next);
      return next;
    });
    return toRoomSnapshot(result, this.now());
  }

  async expireAbandonment(roomId: string, at = this.now()): Promise<RoomSnapshot | null> {
    const ref = this.ref(roomId);
    const result = await this.firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return null;
      const room = plainRoom(snapshot.data()!);
      if (room.status !== 'playing' || !room.guest) return room;
      const outcome = resolveAbandonment(
        { uid: room.host.uid, connected: room.connections.host.connected, deadline: timestamp(room.connections.host.abandonmentDeadline) },
        { uid: room.guest.uid, connected: room.connections.guest.connected, deadline: timestamp(room.connections.guest.abandonmentDeadline) },
        at,
      );
      if (!outcome) return room;
      const clockAt = clockDeadlineAt(room);
      if (clockAt <= at && clockAt <= abandonmentDeadlineAt(room)) {
        const currentPlayerIsHost = room.host.color === room.game.turn;
        return finishInTransaction(transaction, ref, room, currentPlayerIsHost ? room.guest.uid : room.host.uid, 'timeout', Timestamp.fromMillis(at));
      }
      return finishInTransaction(transaction, ref, room, outcome.winnerUid, outcome.reason, Timestamp.fromMillis(at));
    });
    return result ? toRoomSnapshot(result, this.now()) : null;
  }

  async recoverAfterRestart(): Promise<RoomSnapshot[]> {
    const snapshot = await this.firestore.collection(ROOM_COLLECTION).where('status', '==', 'playing').get();
    const recovered: RoomSnapshot[] = [];
    for (const document of snapshot.docs) {
      const ref = document.ref;
      const result = await this.firestore.runTransaction(async transaction => {
        const current = await transaction.get(ref);
        if (!current.exists) return null;
        const room = plainRoom(current.data()!);
        if (room.status !== 'playing') return room;
        const now = Timestamp.fromMillis(this.now());
        let connections = room.connections;
        for (const seat of ['host', 'guest'] as const) {
          const connection = connections[seat];
          if (connection.connected || connection.socketIds.length) {
            connections = {
              ...connections,
              [seat]: {
                ...connection,
                connected: false,
                socketIds: [],
                disconnectedAt: connection.disconnectedAt ?? now,
                abandonmentDeadline: connection.abandonmentDeadline ?? (isTurnAware(room)
                  ? room[seat]?.color === room.game.turn
                    ? Timestamp.fromMillis(now.toMillis() + reconnectGraceMs(room.settings.initialTime, room.settings.increment))
                    : null
                  : Timestamp.fromMillis(now.toMillis() + ABANDONMENT_DURATION_MS)),
              },
            };
          }
        }
        if (isTurnAware(room) && !connections.host.connected && !connections.guest.connected) {
          const mutualDeadline = Timestamp.fromMillis(now.toMillis() + MUTUAL_DISCONNECT_DURATION_MS);
          connections = {
            host: { ...connections.host, abandonmentDeadline: mutualDeadline },
            guest: { ...connections.guest, abandonmentDeadline: mutualDeadline },
          };
        }
        const next = { ...room, connections };
        transaction.set(ref, next);
        return next;
      });
      if (result) recovered.push(toRoomSnapshot(result, this.now()));
    }
    return recovered;
  }

  async listPlaying(): Promise<RoomSnapshot[]> {
    const snapshot = await this.firestore.collection(ROOM_COLLECTION).where('status', '==', 'playing').get();
    return snapshot.docs.map(document => toRoomSnapshot(plainRoom(document.data()), this.now()));
  }

  async sweep(): Promise<RoomSnapshot[]> {
    await this.expireWaiting();
    return this.listPlaying();
  }

  async expireWaiting(): Promise<void> {
    const now = Timestamp.fromMillis(this.now());
    const snapshot = await this.firestore.collection(ROOM_COLLECTION)
      .where('status', '==', 'waiting').where('expiresAt', '<=', now).get();
    await Promise.all(snapshot.docs.map(document => this.firestore.runTransaction(async transaction => {
      const current = await transaction.get(document.ref);
      if (current.exists && current.get('status') === 'waiting' && current.get('expiresAt').toMillis() <= now.toMillis()) {
        transaction.update(document.ref, { status: 'expired' });
      }
    })));
  }
}

export function getRoomService(): RoomService {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Firebase is not configured.');
  return new RoomService(firebase.firestore);
}

export { seatFor, roomName };
