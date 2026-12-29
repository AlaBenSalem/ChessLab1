import type { User } from 'firebase/auth';
import { authenticatedFetch } from '../auth/authenticatedFetch';

export interface Puzzle { puzzleId: string; fen: string; initialFen: string; setupMove: string; rating: number; themes: string[]; dailySolved?: boolean; }
export interface PuzzleProgress {
  puzzleRating: number;
  puzzlesSolved: number;
  puzzlesAttempted: number;
  puzzlesFailed: number;
  accuracy: number;
  averageSolveTimeSeconds: number;
  hintsUsed: number;
  dailyPuzzlesCompleted: number;
  currentStreak: number;
  bestStreak: number;
  ratingHistory?: Array<{ puzzleId: string; ratingBefore: number; ratingAfter: number }>;
  themeStats?: Array<{ theme: string; mistakes: number; attempts: number; solves: number; failures: number }>;
}
export interface PuzzleAttempt { id: string; puzzleId: string; isSolved: boolean; isAbandoned?: boolean; mistakes: number; hintCount?: number; timeSpent: number; createdAt: { _seconds?: number } | string; }
const inFlightPuzzleGets = new Map<string, Promise<unknown>>();

function deduplicatePuzzleGet<T>(key: string, request: () => Promise<T>): Promise<T> {
  const existing = inFlightPuzzleGets.get(key);
  if (existing) return existing as Promise<T>;

  const pending = request();
  inFlightPuzzleGets.set(key, pending);
  void pending.then(
    () => { if (inFlightPuzzleGets.get(key) === pending) inFlightPuzzleGets.delete(key); },
    () => { if (inFlightPuzzleGets.get(key) === pending) inFlightPuzzleGets.delete(key); },
  );
  return pending;
}

async function puzzleLoadError(response: Response, daily = false): Promise<Error> {
  if (response.status === 404) {
    return new Error(daily
      ? 'No daily puzzle is available. Puzzle data may not have been imported into Firebase yet.'
      : 'No puzzle matches this selection. Puzzle data may not have been imported into Firebase yet; try another difficulty.');
  }
  if (response.status === 401) return new Error('Your session expired. Sign in again to load puzzles.');
  const body = await response.json().catch(() => null) as { error?: { code?: string; message?: string; firebaseCode?: string; firebaseMessage?: string } } | null;
  if (body?.error?.code === 'rate_limited') {
    return new Error(body.error.message ?? 'Puzzle storage is temporarily rate-limited. Please wait and try again.');
  }
  if (body?.error?.message) {
    const diagnostic = import.meta.env.DEV && body.error.firebaseCode
      ? ` (Firebase ${body.error.firebaseCode}: ${body.error.firebaseMessage ?? body.error.message})`
      : '';
    return new Error(`${body.error.message}${diagnostic}`);
  }
  return new Error(daily
    ? 'The backend responded, but the daily puzzle service is unavailable. Please try again shortly.'
    : 'The backend responded, but Firestore could not provide a puzzle. Please try again shortly.');
}
export async function fetchPuzzle(user?: User, difficulty = 'all') {
  const ranges: Record<string,string> = { all: '0-4000', easy: '0-1400', medium: '1400-2000', hard: '2000-4000' };
  const rating = difficulty === 'all' ? '' : `?rating=${ranges[difficulty] ?? ranges.all}`;
  const url = `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/puzzles/random${rating}`;
  return deduplicatePuzzleGet(`random:${user?.uid ?? 'guest'}:${difficulty}`, async () => {
    let response: Response;
    try {
      response = user ? await authenticatedFetch(user, url) : await fetch(url, undefined);
    } catch {
      throw new Error('Could not reach the ChessLab backend. Check that it is running and try again.');
    }
    if (!response.ok) throw await puzzleLoadError(response);
    return (await response.json() as { puzzle: Puzzle }).puzzle;
  });
}
export async function fetchDailyPuzzle(user?: User) {
  const url = `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/puzzles/daily`;
  const dailyDate = new Date().toISOString().slice(0, 10);
  return deduplicatePuzzleGet(`daily:${user?.uid ?? 'guest'}:${dailyDate}`, async () => {
    let response: Response;
    try {
      response = user ? await authenticatedFetch(user, url) : await fetch(url, undefined);
    } catch {
      throw new Error('Could not reach the ChessLab backend. Check that it is running and try again.');
    }
    if (!response.ok) throw await puzzleLoadError(response, true);
    const result = await response.json() as { puzzle: Puzzle; date: string };
    return result.puzzle;
  });
}
export async function submitPuzzleMove(user: User, puzzleId: string, move: string, attemptId: string, requestId: string, timeSpent: number) {
  const response = await authenticatedFetch(user, `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/puzzles/${encodeURIComponent(puzzleId)}/attempt`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ move, attemptId, requestId, timeSpent }),
  });
  if (!response.ok) throw new Error('Puzzle move could not be checked. Sign in to save your progress.');
  return response.json() as Promise<{ correct: boolean; opponentMove: string | null; solved: boolean; attemptedMoves: string[] }>;
}

async function authenticatedGet<T>(user: User, path: string): Promise<T> {
  return deduplicatePuzzleGet(`authenticated:${user.uid}:${path}`, async () => {
    const response = await authenticatedFetch(user, `${import.meta.env.VITE_API_BASE_URL ?? ''}${path}`);
    const body = await response.json().catch(() => null) as ({ error?: { message?: string; firebaseCode?: string; firebaseMessage?: string } } & T) | null;
    if (!response.ok) {
      const error = body?.error;
      const diagnostic = import.meta.env.DEV && error?.firebaseCode
        ? ` (Firebase ${error.firebaseCode}: ${error.firebaseMessage ?? error.message ?? 'read failed'})`
        : '';
      throw new Error(`${error?.message ?? 'Could not load puzzle data.'}${diagnostic}`);
    }
    if (!body) throw new Error('Puzzle service returned an unreadable response.');
    return body as T;
  });
}
export async function fetchPuzzleProgress(user: User) { return authenticatedGet<{ progress: PuzzleProgress }>(user, '/api/puzzles/progress'); }
export async function fetchPuzzleHistory(user: User) { return authenticatedGet<{ attempts: PuzzleAttempt[] }>(user, '/api/puzzles/history?limit=8'); }
export async function requestPuzzleHint(user: User, puzzleId: string, attemptId: string) {
  const response = await authenticatedFetch(user, `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/puzzles/${encodeURIComponent(puzzleId)}/hint`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ attemptId }) });
  if (!response.ok) throw new Error('Hint is unavailable.');
  return (await response.json() as { hint: string }).hint;
}
export async function resetPuzzleAttempt(user: User, puzzleId: string, attemptId: string) {
  const response = await authenticatedFetch(user, `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/puzzles/${encodeURIComponent(puzzleId)}/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ attemptId }),
  });
  if (!response.ok) throw new Error('Puzzle attempt could not be reset.');
  return (await response.json() as { reset: boolean }).reset;
}
