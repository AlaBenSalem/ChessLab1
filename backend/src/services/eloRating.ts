export const RATING_SYSTEM_VERSION = 'chesslab-elo-v1';
export const COMPUTER_ENGINE_CONFIG_VERSION = 'stockfish-config-v1';
export const INITIAL_RATING = 1200;
export const PROVISIONAL_GAMES = 20;
export const PROVISIONAL_K = 40;
export const ESTABLISHED_K = 20;

/** Calibration values are provisional; they are stable identifiers for historical records. */
export const COMPUTER_PROFILES = {
  beginner: { difficulty: 'Beginner', opponentRating: 700, skill: 0, depth: 3 },
  easy: { difficulty: 'Easy', opponentRating: 900, skill: 2, depth: 5 },
  medium: { difficulty: 'Medium', opponentRating: 1200, skill: 6, depth: 8 },
  hard: { difficulty: 'Hard', opponentRating: 1600, skill: 11, depth: 10 },
  expert: { difficulty: 'Expert', opponentRating: 2000, skill: 16, depth: 12 },
  master: { difficulty: 'Master', opponentRating: 2400, skill: 20, depth: 16 },
} as const;

export type ComputerProfileId = keyof typeof COMPUTER_PROFILES;
export type RatedResult = 'win' | 'loss' | 'draw';
export type RatingType = 'computer' | 'rapid' | 'blitz' | 'bullet';
export interface RatingRecord {
  rating: number;
  highestRating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  provisional: boolean;
}

export function defaultRatingRecord(): RatingRecord {
  return { rating: INITIAL_RATING, highestRating: INITIAL_RATING, gamesPlayed: 0, wins: 0, losses: 0, draws: 0, provisional: true };
}

export interface EloChange {
  ratingBefore: number;
  ratingAfter: number;
  ratingChange: number;
  opponentRating: number;
  kFactor: number;
  provisional: boolean;
}

export function calculateElo(
  rating: number,
  opponentRating: number,
  result: RatedResult,
  gamesPlayed: number,
): EloChange {
  if (![rating, opponentRating, gamesPlayed].every(Number.isFinite) || rating < 0 || opponentRating < 0 || gamesPlayed < 0) {
    throw new RangeError('Elo inputs must be finite non-negative numbers.');
  }
  const score = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  const expected = 1 / (1 + 10 ** ((opponentRating - rating) / 400));
  const provisional = gamesPlayed < PROVISIONAL_GAMES;
  const kFactor = provisional ? PROVISIONAL_K : ESTABLISHED_K;
  const ratingAfter = Math.round(rating + kFactor * (score - expected));
  if (!Number.isFinite(ratingAfter)) throw new RangeError('Elo result is invalid.');
  return { ratingBefore: rating, ratingAfter, ratingChange: ratingAfter - rating, opponentRating, kFactor, provisional };
}
