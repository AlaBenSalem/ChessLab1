export const GAME_MODES = ['computer', 'local', 'multiplayer'] as const;
export const GAME_RESULTS = ['win', 'loss', 'draw', 'unfinished'] as const;
export const GAME_TERMINATIONS = [
  'checkmate',
  'resignation',
  'timeout',
  'stalemate',
  'insufficient_material',
  'threefold_repetition',
  'fifty_move_rule',
  'draw_agreement',
  'other',
  'abandonment',
  'mutual_abandonment',
  'draw',
] as const;

export type GameMode = (typeof GAME_MODES)[number];
export type GameResult = (typeof GAME_RESULTS)[number];
export type GameTermination = (typeof GAME_TERMINATIONS)[number];
export type UserColor = 'white' | 'black';
export type ComputerRatingProfile = 'beginner' | 'easy' | 'medium' | 'hard' | 'expert' | 'master';

export interface RatingSnapshot {
  rated: true;
  ratingType: 'computer' | 'multiplayer';
  playerRatingBefore: number;
  playerRatingAfter: number;
  ratingChange: number;
  opponentRating?: number;
  ratingSystemVersion: string;
  opponentProfileId?: ComputerRatingProfile;
  engineConfigVersion?: string;
  category?: 'bullet' | 'blitz' | 'rapid';
  provisional: boolean;
}

export interface OpeningInfo {
  name: string;
  eco?: string;
}

export interface CreateGameInput {
  clientGameId: string;
  whitePlayer: string;
  blackPlayer: string;
  userColor: UserColor;
  gameMode: GameMode;
  result: Exclude<GameResult, 'unfinished'>;
  termination?: GameTermination;
  pgn: string;
  opening?: OpeningInfo;
  duration?: number;
  startingFen?: string;
  rated?: boolean;
  opponentProfileId?: ComputerRatingProfile;
}

export interface StoredGame extends Omit<CreateGameInput, 'clientGameId'> {
  id: string;
  userId: string;
  playedAt: string | null;
  ratingSnapshot?: RatingSnapshot;
}

export interface GamePage {
  games: StoredGame[];
  nextCursor: string | null;
}

export class GameInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameInputError';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const validPlayerName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 80;

export function parseCreateGameInput(value: unknown): CreateGameInput {
  if (!isRecord(value)) throw new GameInputError('A game object is required.');

  const allowedFields = new Set([
    'clientGameId', 'whitePlayer', 'blackPlayer', 'userColor', 'gameMode', 'result',
    'termination', 'pgn', 'opening', 'duration', 'startingFen', 'rated', 'opponentProfileId',
  ]);
  if (Object.keys(value).some((field) => !allowedFields.has(field))) {
    throw new GameInputError('The game contains unsupported fields.');
  }

  if (
    typeof value.clientGameId !== 'string' ||
    !/^[A-Za-z0-9_-]{8,80}$/.test(value.clientGameId)
  ) {
    throw new GameInputError('A valid game session ID is required.');
  }
  if (!validPlayerName(value.whitePlayer) || !validPlayerName(value.blackPlayer)) {
    throw new GameInputError('White and black player names must be 1 to 80 characters.');
  }
  if (value.userColor !== 'white' && value.userColor !== 'black') {
    throw new GameInputError('userColor must be white or black.');
  }
  if (!(GAME_MODES as readonly unknown[]).includes(value.gameMode)) {
    throw new GameInputError('gameMode must be computer or local.');
  }
  if (value.result !== 'win' && value.result !== 'loss' && value.result !== 'draw') {
    throw new GameInputError('Only completed games can be saved.');
  }
  if (
    value.termination !== undefined &&
    !(GAME_TERMINATIONS as readonly unknown[]).includes(value.termination)
  ) {
    throw new GameInputError('The game termination reason is invalid.');
  }
  if (typeof value.pgn !== 'string' || value.pgn.trim().length === 0 || value.pgn.length > 250_000) {
    throw new GameInputError('PGN must contain 1 to 250,000 characters.');
  }

  const pgnResult = value.pgn.match(/^\[Result\s+"(1-0|0-1|1\/2-1\/2)"\]/m)?.[1];
  const expectedPgnResult = value.result === 'draw'
    ? '1/2-1/2'
    : value.result === 'win'
      ? value.userColor === 'white' ? '1-0' : '0-1'
      : value.userColor === 'white' ? '0-1' : '1-0';
  if (pgnResult !== expectedPgnResult) {
    throw new GameInputError('PGN result must match the saved game result and user color.');
  }

  let opening: OpeningInfo | undefined;
  if (value.opening !== undefined) {
    if (!isRecord(value.opening) || !validPlayerName(value.opening.name) || value.opening.name.length > 120) {
      throw new GameInputError('Opening name must be 1 to 120 characters.');
    }
    if (value.opening.eco !== undefined && (typeof value.opening.eco !== 'string' || !/^[A-E]\d{2}$/.test(value.opening.eco))) {
      throw new GameInputError('Opening ECO code is invalid.');
    }
    opening = {
      name: value.opening.name.trim(),
      ...(typeof value.opening.eco === 'string' ? { eco: value.opening.eco } : {}),
    };
  }

  if (value.duration !== undefined && (!Number.isInteger(value.duration) || (value.duration as number) < 0 || (value.duration as number) > 86_400)) {
    throw new GameInputError('Duration must be an integer from 0 to 86,400 seconds.');
  }
  if (value.startingFen !== undefined && (typeof value.startingFen !== 'string' || value.startingFen.length > 128)) {
    throw new GameInputError('Starting FEN must be at most 128 characters.');
  }
  if (value.rated !== undefined && typeof value.rated !== 'boolean') {
    throw new GameInputError('rated must be a boolean.');
  }
  const profileIds = ['beginner', 'easy', 'medium', 'hard', 'expert', 'master'];
  if (value.opponentProfileId !== undefined && !profileIds.includes(String(value.opponentProfileId))) {
    throw new GameInputError('The computer rating profile is not supported.');
  }
  if (value.rated === true && (value.gameMode !== 'computer' || typeof value.opponentProfileId !== 'string')) {
    throw new GameInputError('Rated games require a supported computer opponent profile.');
  }

  return {
    clientGameId: value.clientGameId,
    whitePlayer: value.whitePlayer.trim(),
    blackPlayer: value.blackPlayer.trim(),
    userColor: value.userColor,
    gameMode: value.gameMode as GameMode,
    result: value.result,
    ...(typeof value.termination === 'string' ? { termination: value.termination as GameTermination } : {}),
    pgn: value.pgn,
    ...(opening ? { opening } : {}),
    ...(typeof value.duration === 'number' ? { duration: value.duration } : {}),
    ...(typeof value.startingFen === 'string' ? { startingFen: value.startingFen } : {}),
    ...(typeof value.rated === 'boolean' ? { rated: value.rated } : {}),
    ...(typeof value.opponentProfileId === 'string' ? { opponentProfileId: value.opponentProfileId as ComputerRatingProfile } : {}),
  };
}
