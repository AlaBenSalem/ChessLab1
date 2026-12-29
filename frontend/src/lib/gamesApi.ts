import type { User } from 'firebase/auth';
import type { GameAnalysisResult } from '../hooks/useGameAnalysis';
import { authenticatedFetch } from '../auth/authenticatedFetch';

export type GameMode = 'computer' | 'local' | 'multiplayer';
export type GameResult = 'win' | 'loss' | 'draw' | 'unfinished';
export type GameTermination =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'draw_agreement'
  | 'other'
  | 'abandonment'
  | 'mutual_abandonment'
  | 'draw';

export interface SavedGame {
  id: string;
  userId: string;
  whitePlayer: string;
  blackPlayer: string;
  userColor: 'white' | 'black';
  gameMode: GameMode;
  result: GameResult;
  termination?: GameTermination;
  pgn: string;
  opening?: { name: string; eco?: string };
  playedAt: string | null;
  duration?: number;
  startingFen?: string;
  rated?: boolean;
  opponentProfileId?: 'beginner' | 'easy' | 'medium' | 'hard' | 'expert' | 'master';
  ratingSnapshot?: {
    rated: true;
    ratingType: 'computer' | 'multiplayer';
    playerRatingBefore: number;
    playerRatingAfter: number;
    ratingChange: number;
    opponentRating?: number;
    ratingSystemVersion: string;
    opponentProfileId?: string;
    engineConfigVersion?: string;
    category?: 'bullet' | 'blitz' | 'rapid';
    provisional: boolean;
  };
}

export interface SaveGameInput extends Omit<SavedGame, 'id' | 'userId' | 'playedAt' | 'result' | 'ratingSnapshot'> {
  clientGameId: string;
  result: Exclude<GameResult, 'unfinished'>;
}

export const GAME_ANALYSIS_VERSION = 'chesslab-analysis-v2';

export interface ComputerRating {
  rating: number;
  highestRating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  provisional: boolean;
}

export interface MultiplayerRatings {
  rapid: ComputerRating;
  blitz: ComputerRating;
  bullet: ComputerRating;
}

export interface UserRatings {
  computer: ComputerRating;
  multiplayer: MultiplayerRatings;
}

export async function getRatings(user: User): Promise<UserRatings> {
  const response = await request(user, '/api/games/ratings');
  await expectOk(response);
  const body = (await response.json()) as { ratings?: UserRatings };
  if (!body.ratings || !body.ratings.computer || !body.ratings.multiplayer) {
    throw new Error('The ratings response is incomplete.');
  }
  return body.ratings;
}

export interface RatingHistoryEntry {
  id: string;
  gameId: string;
  ratingBefore: number;
  ratingAfter: number;
  ratingChange: number;
  createdAt?: string;
}

export async function getRatingHistory(user: User, limit = 5): Promise<RatingHistoryEntry[]> {
  const response = await request(user, `/api/games/ratings/history?limit=${limit}`);
  await expectOk(response);
  return ((await response.json()) as { entries?: RatingHistoryEntry[] }).entries ?? [];
}

function compactEvaluation(value: GameAnalysisResult['moves'][number]['evalBefore']) {
  return value ? { depth: value.depth, scoreType: value.scoreType, scoreValue: value.scoreValue, bestMove: value.bestMove, lines: [] } : null;
}

function analysisPayload(result: GameAnalysisResult) {
  return {
    analysisVersion: GAME_ANALYSIS_VERSION,
    configuration: result.stage === 'quick' ? 'quick-v1' : 'full-v2',
    stage: result.stage,
    gameKey: result.gameKey,
    analyzedPlies: result.analyzedPlies,
    totalPlies: result.totalPlies,
    isPartial: result.isPartial,
    whiteAccuracy: result.whiteAccuracy,
    blackAccuracy: result.blackAccuracy,
    whiteReport: result.whiteReport,
    blackReport: result.blackReport,
    bookMoves: result.bookMoves,
    gameResult: result.gameResult,
    openingName: result.openingName,
    criticalMoments: result.criticalMoments,
    moves: result.moves.map(move => ({
      moveNumber: move.moveNumber,
      ply: move.ply,
      san: move.san,
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
      color: move.color,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      bestMoveUci: move.bestMoveUci,
      bestMoveSan: move.bestMoveSan,
      evalBefore: compactEvaluation(move.evalBefore),
      evalAfter: compactEvaluation(move.evalAfter),
      centipawnLoss: move.centipawnLoss,
      bestExpectedScore: move.bestExpectedScore,
      playedExpectedScore: move.playedExpectedScore,
      expectedScoreLoss: move.expectedScoreLoss,
      loss: move.loss,
      accuracy: move.accuracy,
      classification: move.classification,
      openingName: move.openingName,
      explanation: move.explanation.slice(0, 300),
      isForced: move.isForced,
      isBookMove: move.isBookMove,
    })),
  };
}

export async function saveGameAnalysis(user: User, gameId: string, result: GameAnalysisResult): Promise<void> {
  const response = await request(user, `/api/games/${encodeURIComponent(gameId)}/analysis/${result.stage}`, {
    method: 'PUT',
    body: JSON.stringify(analysisPayload(result)),
  });
  await expectOk(response);
}

export async function getGameAnalysis(user: User, gameId: string): Promise<{ quick: GameAnalysisResult | null; full: GameAnalysisResult | null }> {
  const response = await request(user, `/api/games/${encodeURIComponent(gameId)}/analysis`);
  await expectOk(response);
  const body = await response.json() as { quick: (GameAnalysisResult & { analysisVersion?: string }) | null; full: (GameAnalysisResult & { analysisVersion?: string }) | null };
  return {
    quick: body.quick?.analysisVersion === GAME_ANALYSIS_VERSION ? body.quick : null,
    full: body.full?.analysisVersion === GAME_ANALYSIS_VERSION ? body.full : null,
  };
}

export interface GamePage {
  games: SavedGame[];
  nextCursor: string | null;
}

interface ErrorBody {
  error?: { message?: string; firebaseCode?: string; firebaseMessage?: string };
}

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '');

async function request(user: User, path: string, init?: RequestInit): Promise<Response> {
  try {
    return await authenticatedFetch(user, `${apiBase}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new Error('Could not connect to ChessLab. Check your connection and try again.');
  }
}

async function expectOk(response: Response): Promise<void> {
  if (response.ok) return;
  const body = (await response.json().catch(() => ({}))) as ErrorBody;
  const diagnostic = import.meta.env.DEV && body.error?.firebaseCode
    ? ` (Firebase ${body.error.firebaseCode}: ${body.error.firebaseMessage ?? 'read failed'})`
    : '';
  throw new Error(`${body.error?.message ?? 'The game request could not be completed.'}${diagnostic}`);
}

export async function saveGame(user: User, game: SaveGameInput): Promise<SavedGame> {
  const response = await request(user, '/api/games', {
    method: 'POST',
    body: JSON.stringify(game),
  });
  await expectOk(response);
  const body = (await response.json()) as { game: SavedGame };
  return body.game;
}

export async function listGames(
  user: User,
  options: { cursor?: string; limit?: number } = {},
): Promise<GamePage> {
  const params = new URLSearchParams({ limit: String(options.limit ?? 20) });
  if (options.cursor) params.set('cursor', options.cursor);
  const response = await request(user, `/api/games?${params.toString()}`);
  await expectOk(response);
  return (await response.json()) as GamePage;
}

export async function getGame(user: User, id: string): Promise<SavedGame> {
  const response = await request(user, `/api/games/${encodeURIComponent(id)}`);
  await expectOk(response);
  const body = (await response.json()) as { game: SavedGame };
  return body.game;
}

export async function deleteGame(user: User, id: string): Promise<void> {
  const response = await request(user, `/api/games/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await expectOk(response);
}
