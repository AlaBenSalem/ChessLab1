import { createHash } from 'node:crypto';
import { FieldValue, Timestamp, type CollectionReference, type DocumentData } from 'firebase-admin/firestore';
import { getFirebaseServices } from '../config/firebase.js';
import type { CreateGameInput, GamePage, StoredGame } from '../models/game.js';
import { COMPUTER_ENGINE_CONFIG_VERSION, COMPUTER_PROFILES, INITIAL_RATING, RATING_SYSTEM_VERSION, calculateElo, defaultRatingRecord, type ComputerProfileId, type RatingRecord } from './eloRating.js';

export interface GamesRepository {
  save(userId: string, input: CreateGameInput): Promise<StoredGame>;
  list(userId: string, limit: number, cursor?: string): Promise<GamePage>;
  get(userId: string, gameId: string): Promise<StoredGame | null>;
  delete(userId: string, gameId: string): Promise<boolean>;
  ratings(userId: string): Promise<unknown>;
  ratingHistory(userId: string, limit: number, cursor?: string): Promise<{ entries: DocumentData[]; nextCursor: string | null }>;
}

function timestampToIso(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : null;
}

function toStoredGame(id: string, data: DocumentData): StoredGame {
  const rating = data.ratingSnapshot;
  return {
    id,
    userId: String(data.userId),
    whitePlayer: String(data.whitePlayer),
    blackPlayer: String(data.blackPlayer),
    userColor: data.userColor,
    gameMode: data.gameMode,
    result: data.result,
    ...(typeof data.termination === 'string'
      ? { termination: data.termination as StoredGame['termination'] }
      : {}),
    pgn: String(data.pgn),
    ...(data.opening && typeof data.opening === 'object' ? { opening: data.opening } : {}),
    ...(typeof data.duration === 'number' ? { duration: data.duration } : {}),
    ...(typeof data.startingFen === 'string' ? { startingFen: data.startingFen } : {}),
    playedAt: timestampToIso(data.playedAt),
    ...(rating && typeof rating === 'object' ? { ratingSnapshot: rating as StoredGame['ratingSnapshot'] } : {}),
  };
}

function documentId(userId: string, clientGameId: string): string {
  return createHash('sha256').update(`${userId}\0${clientGameId}`).digest('hex');
}

export class FirestoreGamesRepository implements GamesRepository {
  constructor(private readonly collection: CollectionReference) {}

  async save(userId: string, input: CreateGameInput): Promise<StoredGame> {
    const ref = this.collection.doc(documentId(userId, input.clientGameId));
    await this.collection.firestore.runTransaction(async (transaction) => {
      const current = await transaction.get(ref);
      if (current.exists) {
        if (current.data()?.userId !== userId) throw new Error('Game ownership conflict.');
        return;
      }

      const profileRef = this.collection.firestore.collection('users').doc(userId);
      const profileSnapshot = input.rated === true ? await transaction.get(profileRef) : undefined;
      let ratingSnapshot: StoredGame['ratingSnapshot'];
      let computerRatingUpdate: Record<string, unknown> | undefined;
      if (input.rated === true) {
        if (input.gameMode !== 'computer' || !input.opponentProfileId) {
          throw new Error('Rated game metadata is incomplete.');
        }
        const profileId = input.opponentProfileId as ComputerProfileId;
        const opponent = COMPUTER_PROFILES[profileId];
        const ratings = profileSnapshot?.data()?.ratings;
        const computer = ratings && typeof ratings === 'object' ? (ratings as DocumentData).computer : undefined;
        const readNumber = (key: string, fallback: number) => {
          const value = computer && typeof computer === 'object' ? (computer as DocumentData)[key] : undefined;
          return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
        };
        const priorRating = readNumber('rating', INITIAL_RATING);
        const priorHighest = readNumber('highestRating', priorRating);
        const ratedGames = readNumber('gamesPlayed', 0);
        const elo = calculateElo(priorRating, opponent.opponentRating, input.result, ratedGames);
        const wins = readNumber('wins', 0) + (input.result === 'win' ? 1 : 0);
        const losses = readNumber('losses', 0) + (input.result === 'loss' ? 1 : 0);
        const draws = readNumber('draws', 0) + (input.result === 'draw' ? 1 : 0);
        ratingSnapshot = {
          rated: true,
          ratingType: 'computer',
          playerRatingBefore: elo.ratingBefore,
          playerRatingAfter: elo.ratingAfter,
          ratingChange: elo.ratingChange,
          opponentRating: elo.opponentRating,
          ratingSystemVersion: RATING_SYSTEM_VERSION,
          opponentProfileId: profileId,
          engineConfigVersion: COMPUTER_ENGINE_CONFIG_VERSION,
          provisional: ratedGames < 20,
        };
        computerRatingUpdate = {
          rating: elo.ratingAfter,
          highestRating: Math.max(priorHighest, elo.ratingAfter),
          gamesPlayed: ratedGames + 1,
          wins,
          losses,
          draws,
          provisional: elo.provisional && ratedGames + 1 < 20,
          lastUpdated: FieldValue.serverTimestamp(),
        };
      }

      const { clientGameId: _clientGameId, ...gameFields } = input;
      transaction.create(ref, {
        ...gameFields,
        ...(ratingSnapshot ? { ratingSnapshot } : {}),
        userId,
        playedAt: FieldValue.serverTimestamp(),
      });

      const resultCounter = input.result === 'win'
        ? 'wins'
        : input.result === 'loss'
          ? 'losses'
          : 'draws';
      transaction.set(profileRef, {
        gamesPlayed: FieldValue.increment(1),
        [resultCounter]: FieldValue.increment(1),
        ...(computerRatingUpdate ? { ratings: { computer: computerRatingUpdate } } : {}),
      }, { merge: true });
      if (ratingSnapshot) {
        const historyRef = profileRef.collection('ratingHistory').doc(ref.id);
        transaction.create(historyRef, {
          gameId: ref.id,
          ratingType: 'computer',
          ratingBefore: ratingSnapshot.playerRatingBefore,
          ratingAfter: ratingSnapshot.playerRatingAfter,
          ratingChange: ratingSnapshot.ratingChange,
          opponentRating: ratingSnapshot.opponentRating,
          opponentProfileId: ratingSnapshot.opponentProfileId,
          ratingSystemVersion: RATING_SYSTEM_VERSION,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });

    const saved = await ref.get();
    if (!saved.exists) throw new Error('Saved game was not available.');
    return toStoredGame(ref.id, saved.data()!);
  }

  async list(userId: string, limit: number, cursor?: string): Promise<GamePage> {
    let query = this.collection
      .where('userId', '==', userId)
      .orderBy('playedAt', 'desc')
      .limit(limit + 1);

    if (cursor) {
      const cursorSnapshot = await this.collection.doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.data()?.userId !== userId) {
        throw new InvalidGameCursorError();
      }
      query = query.startAfter(cursorSnapshot);
    }

    const snapshot = await query.get();
    const hasMore = snapshot.docs.length > limit;
    const documents = hasMore ? snapshot.docs.slice(0, limit) : snapshot.docs;
    const games = documents.map((document) => toStoredGame(document.id, document.data()));
    return {
      games,
      nextCursor: hasMore ? documents.at(-1)?.id ?? null : null,
    };
  }

  async get(userId: string, gameId: string): Promise<StoredGame | null> {
    const snapshot = await this.collection.doc(gameId).get();
    if (!snapshot.exists || snapshot.data()?.userId !== userId) return null;
    return toStoredGame(snapshot.id, snapshot.data()!);
  }

  async delete(userId: string, gameId: string): Promise<boolean> {
    const ref = this.collection.doc(gameId);
    return this.collection.firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.data()?.userId !== userId) return false;
      transaction.delete(ref);
      return true;
    });
  }

  async ratings(userId: string): Promise<unknown> {
    const snapshot = await this.collection.firestore.collection('users').doc(userId).get();
    if (!snapshot.exists) throw new MissingUserProfileError();
    const stored = snapshot.data()?.ratings;
    const storedRecord = (key: string): Partial<RatingRecord> => {
      const value = stored && typeof stored === 'object' ? (stored as DocumentData)[key] : undefined;
      return value && typeof value === 'object' ? value as Partial<RatingRecord> : {};
    };
    const withDefaults = (value: Partial<RatingRecord>): RatingRecord => {
      const fallback = defaultRatingRecord();
      const numberOr = (field: unknown, defaultValue: number) =>
        typeof field === 'number' && Number.isFinite(field) && field >= 0 ? field : defaultValue;
      const rating = numberOr(value.rating, fallback.rating);
      const gamesPlayed = numberOr(value.gamesPlayed, fallback.gamesPlayed);
      return {
        rating,
        highestRating: Math.max(rating, numberOr(value.highestRating, rating)),
        gamesPlayed,
        wins: numberOr(value.wins, fallback.wins),
        losses: numberOr(value.losses, fallback.losses),
        draws: numberOr(value.draws, fallback.draws),
        provisional: typeof value.provisional === 'boolean' ? value.provisional : gamesPlayed < 20,
      };
    };
    const multiplayerValue = stored && typeof stored === 'object' ? (stored as DocumentData).multiplayer : undefined;
    const multiplayer = multiplayerValue && typeof multiplayerValue === 'object' ? multiplayerValue as DocumentData : {};
    return {
      computer: withDefaults(storedRecord('computer')),
      // Reserved defaults make the independent categories explicit without
      // presenting them as competitive or writing inactive records to Firestore.
      multiplayer: {
        rapid: withDefaults((multiplayer.rapid as Partial<RatingRecord> | undefined) ?? {}),
        blitz: withDefaults((multiplayer.blitz as Partial<RatingRecord> | undefined) ?? {}),
        bullet: withDefaults((multiplayer.bullet as Partial<RatingRecord> | undefined) ?? {}),
      },
    };
  }

  async ratingHistory(userId: string, limit: number, cursor?: string) {
    const profileRef = this.collection.firestore.collection('users').doc(userId);
    let query = profileRef.collection('ratingHistory').orderBy('createdAt', 'desc').limit(limit + 1);
    if (cursor) {
      const snapshot = await profileRef.collection('ratingHistory').doc(cursor).get();
      if (!snapshot.exists) throw new InvalidGameCursorError();
      query = query.startAfter(snapshot);
    }
    const page = await query.get();
    const docs = page.docs.slice(0, limit);
    return { entries: docs.map(doc => ({ id: doc.id, ...doc.data() })), nextCursor: page.docs.length > limit ? docs.at(-1)?.id ?? null : null };
  }
}

export class MissingUserProfileError extends Error {
  constructor() {
    super('The authenticated user profile does not exist in Firestore.');
    this.name = 'MissingUserProfileError';
  }
}

export class InvalidGameCursorError extends Error {
  constructor() {
    super('The game history cursor is invalid.');
    this.name = 'InvalidGameCursorError';
  }
}

export class GamesService {
  constructor(private readonly repository: GamesRepository) {}

  save(userId: string, input: CreateGameInput): Promise<StoredGame> {
    return this.repository.save(userId, input);
  }

  list(userId: string, limit: number, cursor?: string): Promise<GamePage> {
    return this.repository.list(userId, limit, cursor);
  }

  get(userId: string, gameId: string): Promise<StoredGame | null> {
    return this.repository.get(userId, gameId);
  }

  delete(userId: string, gameId: string): Promise<boolean> {
    return this.repository.delete(userId, gameId);
  }

  ratings(userId: string) { return this.repository.ratings(userId); }
  ratingHistory(userId: string, limit: number, cursor?: string) { return this.repository.ratingHistory(userId, limit, cursor); }
}

export function getGamesService(): GamesService {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Firebase is not configured.');
  return new GamesService(new FirestoreGamesRepository(firebase.firestore.collection('games')));
}
