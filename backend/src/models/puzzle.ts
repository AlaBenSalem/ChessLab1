import { Chess } from 'chess.js';

export interface PuzzleRecord {
  puzzleId: string;
  fen: string;
  initialFen: string;
  setupMove: string;
  solutionMoves: string[];
  rating: number;
  ratingDeviation: number;
  popularity: number;
  nbPlays: number;
  themes: string[];
  openingTags: string[];
  gameUrl?: string;
}

export type PublicPuzzle = Omit<PuzzleRecord, 'solutionMoves'>;

export class PuzzleInputError extends Error {}

export function parsePuzzleCsvRow(row: Record<string, string>, validator?: Chess): PuzzleRecord {
  const puzzleId = row.PuzzleId?.trim();
  const initialFen = row.FEN?.trim();
  const moves = row.Moves?.trim().split(/\s+/) ?? [];
  const rating = Number(row.Rating);
  const ratingDeviation = Number(row.RatingDeviation);
  const popularity = Number(row.Popularity);
  const nbPlays = Number(row.NbPlays);
  if (!puzzleId || !/^[\w-]{4,32}$/.test(puzzleId)) throw new PuzzleInputError('Invalid puzzle ID.');
  if (!initialFen || moves.length < 2 || moves.length > 100) throw new PuzzleInputError('Puzzle position or solution is invalid.');
  if (![rating, ratingDeviation, popularity, nbPlays].every(Number.isFinite) || rating < 0 || rating > 4000 || nbPlays < 0) throw new PuzzleInputError('Puzzle rating fields are invalid.');
  try {
    const chess = validator ?? new Chess(initialFen);
    if (validator) chess.load(initialFen);
    let puzzleFen = '';
    for (const [index, move] of moves.entries()) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) throw new Error();
      const played = chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
      if (!played) throw new Error();
      if (index === 0) puzzleFen = chess.fen();
    }
    if (!puzzleFen) throw new Error();
    return {
      puzzleId,
      initialFen,
      fen: puzzleFen,
      setupMove: moves[0]!,
      solutionMoves: moves.slice(1),
      rating,
      ratingDeviation,
      popularity,
      nbPlays,
      themes: (row.Themes ?? '').trim().split(/\s+/).filter(Boolean),
      openingTags: (row.OpeningTags ?? '').trim().split(/\s+/).filter(Boolean),
      ...(typeof row.GameUrl === 'string' && row.GameUrl.trim() ? { gameUrl: row.GameUrl.trim() } : {}),
    };
  } catch {
    throw new PuzzleInputError('Puzzle FEN or legal UCI sequence is invalid.');
  }
}

export function toPublicPuzzle(puzzle: PuzzleRecord): PublicPuzzle {
  const { solutionMoves: _solutionMoves, ...safe } = puzzle;
  return safe;
}
