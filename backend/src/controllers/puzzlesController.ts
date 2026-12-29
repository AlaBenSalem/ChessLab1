import type { RequestHandler } from 'express';
import { getFirebaseServices } from '../config/firebase.js';
import { PuzzleService } from '../services/puzzleService.js';
import { PuzzleProgressService } from '../services/puzzleProgressService.js';
import { developmentFirebaseDetails, logFirebaseFailure } from '../utils/firebaseError.js';

const service = () => {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Puzzle database unavailable.');
  return { puzzles: new PuzzleService(firebase.firestore), progress: new PuzzleProgressService(firebase.firestore) };
};

function firebaseErrorCode(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : 'unknown';
  return /^[A-Z0-9_-]+$/i.test(code) ? code.toUpperCase().replaceAll('-', '_') : 'unknown';
}

export function isResourceExhausted(error: unknown): boolean {
  const code = firebaseErrorCode(error);
  return code === '8' || code === 'RESOURCE_EXHAUSTED';
}

let randomPuzzleRequestCount = 0;

export const randomPuzzle: RequestHandler = async (req, res) => {
  const ratingRange = typeof req.query.rating === 'string' ? req.query.rating.split('-') : null;
  let minRating = Number(ratingRange?.[0] ?? req.query.minRating ?? 0);
  let maxRating = Number(ratingRange?.[1] ?? req.query.maxRating ?? 4000);
  const theme = typeof req.query.theme === 'string' ? req.query.theme : undefined;
  if (theme !== undefined && !/^[a-zA-Z0-9_-]{1,48}$/.test(theme)) { res.status(400).json({ error: { code: 'invalid_theme', message: 'Puzzle theme is invalid.' } }); return; }
  const requestNumber = ++randomPuzzleRequestCount;
  const requestStartedAt = Date.now();
  let preliminaryReads = 0;
  if (!ratingRange && req.query.minRating === undefined && req.query.maxRating === undefined && req.authUser?.uid) {
    try {
      const rating = await service().progress.rating(req.authUser.uid);
      preliminaryReads = 1;
      minRating = Math.max(0, Math.floor(rating - 300));
      maxRating = Math.min(4000, Math.ceil(rating + 300));
    } catch (error) {
      const code = firebaseErrorCode(error);
      logFirebaseFailure('puzzles.rating_lookup', error);
      console.warn(JSON.stringify({ event: 'puzzle.selection', requestNumber, failedOperation: 'rating_lookup', firestoreErrorCode: code, durationMs: Date.now() - requestStartedAt }));
      res.status(503).json({ error: isResourceExhausted(error)
        ? { code: 'rate_limited', message: 'Puzzle storage is temporarily rate-limited. Please wait a little and try again.', ...developmentFirebaseDetails(error) }
        : { code: 'unavailable', message: 'Puzzle storage could not load your training rating. Please try again shortly.', ...developmentFirebaseDetails(error) } });
      return;
    }
  }
  if (!Number.isInteger(minRating) || !Number.isInteger(maxRating) || minRating < 0 || maxRating > 4000 || minRating > maxRating) { res.status(400).json({ error: { code: 'invalid_range', message: 'Rating range is invalid.' } }); return; }
  try {
    const { puzzles } = service();
    const puzzle = await puzzles.random({
      minRating,
      maxRating,
      theme,
      userId: req.authUser?.uid,
      onMetrics: (metrics) => console.info(JSON.stringify({
        event: 'puzzle.selection',
        requestNumber,
        preliminaryReads,
        ...metrics,
        estimatedDocumentReads: metrics.estimatedDocumentReads + preliminaryReads,
        durationMs: Date.now() - requestStartedAt,
      })),
    });
    if (!puzzle) { res.status(404).json({ error: { code: 'not_found', message: 'No matching puzzle was found.' } }); return; }
    res.json({ puzzle });
  }
    catch (error) {
      const code = firebaseErrorCode(error);
      logFirebaseFailure('puzzles.random_read', error);
      console.warn(JSON.stringify({ event: 'puzzle.selection', requestNumber, failedOperation: 'candidate_selection', firestoreErrorCode: code, durationMs: Date.now() - requestStartedAt }));
      res.status(503).json({ error: isResourceExhausted(error)
        ? { code: 'rate_limited', message: 'Puzzle storage is temporarily rate-limited. Please wait a little and try again.', ...developmentFirebaseDetails(error) }
        : { code: 'unavailable', message: 'Puzzle storage could not provide a puzzle right now. Please try again shortly.', ...developmentFirebaseDetails(error) } });
    }
};

export const dailyPuzzle: RequestHandler = async (req, res) => {
  try {
    const date = new Date().toISOString().slice(0, 10);
    const puzzle = await service().puzzles.daily(date, req.authUser?.uid);
    if (!puzzle) { res.status(404).json({ error: { code: 'not_found', message: 'Daily puzzle is unavailable.' } }); return; }
    res.json({ puzzle, date });
  } catch (error) {
    const code = firebaseErrorCode(error);
    logFirebaseFailure('puzzles.daily_read', error);
    console.warn(`[puzzles] Daily puzzle request failed (${code}).`);
    res.status(503).json({ error: isResourceExhausted(error)
      ? { code: 'rate_limited', message: 'Puzzle storage is temporarily rate-limited. Please wait a little and try again.', ...developmentFirebaseDetails(error) }
      : { code: 'unavailable', message: 'Daily puzzle storage is unavailable right now. Please try again shortly.', ...developmentFirebaseDetails(error) } });
  }
};

export const getPuzzleHint: RequestHandler = async (req, res) => {
  const attemptId = req.body?.attemptId;
  if (typeof attemptId !== 'string' || !/^[\w-]{8,80}$/.test(attemptId)) { res.status(400).json({ error: { code: 'invalid_attempt', message: 'Attempt ID is invalid.' } }); return; }
  try {
    const hint = await service().puzzles.hint(req.authUser!.uid, String(req.params.puzzleId), attemptId);
    if (!hint) { res.status(400).json({ error: { code: 'no_hint', message: 'No hint is available for this position.' } }); return; }
    res.json({ hint });
  } catch (error) {
    logFirebaseFailure('puzzles.hint_read', error);
    res.status(503).json({ error: { code: 'unavailable', message: 'Hint is unavailable.', ...developmentFirebaseDetails(error) } });
  }
};

export const getPuzzle: RequestHandler = async (req, res) => {
  try { const puzzle = await service().puzzles.get(String(req.params.puzzleId)); if (!puzzle) { res.status(404).json({ error: { code: 'not_found', message: 'Puzzle not found.' } }); return; } res.json({ puzzle }); }
  catch (error) {
    logFirebaseFailure('puzzles.read', error);
    res.status(503).json({ error: { code: 'unavailable', message: 'Puzzle service is unavailable.', ...developmentFirebaseDetails(error) } });
  }
};

export const submitPuzzleAttempt: RequestHandler = async (req, res) => {
  const uid = req.authUser?.uid;
  const { move, attemptId, requestId, timeSpent } = req.body ?? {};
  if (!uid) { res.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } }); return; }
  if (typeof move !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) || typeof attemptId !== 'string' || !/^[\w-]{8,80}$/.test(attemptId) || typeof requestId !== 'string' || !/^[\w-]{8,80}$/.test(requestId) || !Number.isInteger(timeSpent) || timeSpent < 0 || timeSpent > 86400) { res.status(400).json({ error: { code: 'invalid_attempt', message: 'Puzzle move data is invalid.' } }); return; }
  try {
    const puzzles = service().puzzles;
    const outcome = await puzzles.attempt(uid, String(req.params.puzzleId), move, attemptId, requestId, timeSpent);
    if (!outcome) { res.status(404).json({ error: { code: 'not_found', message: 'Puzzle not found.' } }); return; }
    res.json(outcome);
  } catch { res.status(503).json({ error: { code: 'unavailable', message: 'Puzzle attempt could not be saved.' } }); }
};

export const resetPuzzleAttempt: RequestHandler = async (req, res) => {
  const attemptId = req.body?.attemptId;
  if (typeof attemptId !== 'string' || !/^[\w-]{8,80}$/.test(attemptId)) { res.status(400).json({ error: { code: 'invalid_attempt', message: 'Attempt ID is invalid.' } }); return; }
  try {
    const reset = await service().puzzles.resetAttempt(req.authUser!.uid, String(req.params.puzzleId), attemptId);
    res.json({ reset });
  } catch { res.status(503).json({ error: { code: 'unavailable', message: 'Puzzle attempt could not be reset.' } }); }
};

export const getPuzzleProgress: RequestHandler = async (req, res) => {
  try { res.json({ progress: await service().progress.get(req.authUser!.uid) }); }
  catch (error) {
    logFirebaseFailure('puzzles.progress_read', error);
    res.status(503).json({ error: { code: 'unavailable', message: 'Progress is unavailable.', ...developmentFirebaseDetails(error) } });
  }
};
export const getPuzzleHistory: RequestHandler = async (req, res) => {
  const limit = Number(req.query.limit ?? 20), cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) { res.status(400).json({ error: { code: 'invalid_limit', message: 'Limit must be between 1 and 50.' } }); return; }
  try { res.json(await service().progress.history(req.authUser!.uid, limit, cursor)); }
  catch (error) {
    if (error instanceof Error && error.message === 'Invalid cursor.') { res.status(400).json({ error: { code: 'invalid_cursor', message: 'History cursor is invalid.' } }); return; }
    logFirebaseFailure('puzzles.history_read', error);
    res.status(503).json({ error: { code: 'unavailable', message: 'Puzzle history is unavailable.', ...developmentFirebaseDetails(error) } });
  }
};
