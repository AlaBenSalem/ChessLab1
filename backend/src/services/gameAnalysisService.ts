import { FieldValue, type CollectionReference, type DocumentData } from 'firebase-admin/firestore';
import { getFirebaseServices } from '../config/firebase.js';

export type AnalysisStage = 'quick' | 'full';
export class GameAnalysisInputError extends Error {
  constructor(message: string) { super(message); this.name = 'GameAnalysisInputError'; }
}
export class GameAnalysisOwnershipError extends Error {
  constructor() { super('Game not found.'); this.name = 'GameAnalysisOwnershipError'; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateAnalysis(stage: AnalysisStage, value: unknown): Record<string, unknown> {
  if (!isRecord(value) || value.stage !== stage) throw new GameAnalysisInputError('Analysis stage is invalid.');
  if (typeof value.analysisVersion !== 'string' || value.analysisVersion.length > 40) throw new GameAnalysisInputError('Analysis version is invalid.');
  if (typeof value.configuration !== 'string' || value.configuration.length > 40) throw new GameAnalysisInputError('Analysis configuration is invalid.');
  if (typeof value.gameKey !== 'string' || value.gameKey.length > 8_000) throw new GameAnalysisInputError('Analysis game key is invalid.');
  if (!Array.isArray(value.moves) || value.moves.length < 1 || value.moves.length > 300) throw new GameAnalysisInputError('Analysis move list is invalid.');
  for (const move of value.moves) {
    if (!isRecord(move) || !Number.isInteger(move.ply) || (move.ply as number) < 0 || (move.ply as number) >= 300) throw new GameAnalysisInputError('Analysis move data is invalid.');
    if (typeof move.san !== 'string' || move.san.length > 20 || typeof move.fenBefore !== 'string' || move.fenBefore.length > 128 || typeof move.fenAfter !== 'string' || move.fenAfter.length > 128) throw new GameAnalysisInputError('Analysis position data is invalid.');
    if (typeof move.classification !== 'string' || !['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'miss', 'mistake', 'blunder', 'forced'].includes(move.classification)) throw new GameAnalysisInputError('Analysis classification is invalid.');
  }
  if (!isRecord(value.whiteReport) || !isRecord(value.blackReport)) throw new GameAnalysisInputError('Player analysis reports are missing.');
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > 220_000) throw new GameAnalysisInputError('Analysis is too large to store.');
  return value;
}

export class GameAnalysisService {
  constructor(private readonly games: CollectionReference) {}

  async save(userId: string, gameId: string, stage: AnalysisStage, value: unknown): Promise<void> {
    const analysis = validateAnalysis(stage, value);
    const gameRef = this.games.doc(gameId);
    const analysisRef = gameRef.collection('analysis').doc(stage);
    const movesCollection = analysisRef.collection('moves');
    const { moves: _moves, ...summary } = analysis;
    const moves = _moves as unknown[];
    const moveChunks: unknown[][] = [];
    for (let index = 0; index < moves.length; index += 50) moveChunks.push(moves.slice(index, index + 50));
    await this.games.firestore.runTransaction(async transaction => {
      const game = await transaction.get(gameRef);
      const oldChunks = await transaction.get(movesCollection);
      if (!game.exists || game.data()?.userId !== userId) throw new GameAnalysisOwnershipError();
      transaction.set(analysisRef, {
        ...summary,
        moveCount: moves.length,
        moveChunkCount: moveChunks.length,
        ownerUid: userId,
        status: 'complete',
        savedAt: FieldValue.serverTimestamp(),
      });
      moveChunks.forEach((chunk, chunkIndex) => transaction.set(movesCollection.doc(String(chunkIndex).padStart(4, '0')), {
        chunkIndex,
        moves: chunk,
      }));
      oldChunks.docs.forEach(document => {
        if (Number(document.id) >= moveChunks.length) transaction.delete(document.ref);
      });
    });
  }

  async get(userId: string, gameId: string): Promise<{ quick: DocumentData | null; full: DocumentData | null }> {
    const gameRef = this.games.doc(gameId);
    const game = await gameRef.get();
    if (!game.exists || game.data()?.userId !== userId) throw new GameAnalysisOwnershipError();
    const [quick, full] = await Promise.all([
      gameRef.collection('analysis').doc('quick').get(),
      gameRef.collection('analysis').doc('full').get(),
    ]);
    const publicData = async (snapshot: FirebaseFirestore.DocumentSnapshot) => {
      if (!snapshot.exists || snapshot.data()?.ownerUid !== userId) return null;
      const { ownerUid: _ownerUid, savedAt: _savedAt, moveCount: _moveCount, moveChunkCount: _moveChunkCount, ...data } = snapshot.data()!;
      const chunks = await snapshot.ref.collection('moves').orderBy('chunkIndex').get();
      return { ...data, moves: chunks.docs.flatMap(document => Array.isArray(document.data().moves) ? document.data().moves : []) };
    };
    const [quickData, fullData] = await Promise.all([publicData(quick), publicData(full)]);
    return { quick: quickData, full: fullData };
  }
}

export function getGameAnalysisService(): GameAnalysisService {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Firebase is not configured.');
  return new GameAnalysisService(firebase.firestore.collection('games'));
}
