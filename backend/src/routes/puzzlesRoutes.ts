import { Router } from 'express';
import { dailyPuzzle, getPuzzle, getPuzzleHint, getPuzzleHistory, getPuzzleProgress, randomPuzzle, resetPuzzleAttempt, submitPuzzleAttempt } from '../controllers/puzzlesController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { optionalAuth } from '../middleware/optionalAuth.js';

export const puzzlesRouter = Router();

let puzzleApiRequestCount = 0;
puzzlesRouter.use((request, response, next) => {
  const requestNumber = ++puzzleApiRequestCount;
  const startedAt = Date.now();
  response.once('finish', () => {
    // Express route patterns contain parameter names, not user or puzzle IDs.
    const route = typeof request.route?.path === 'string' ? request.route.path : 'unmatched';
    console.info(JSON.stringify({
      event: 'puzzle.api',
      requestNumber,
      method: request.method,
      route: `/api/puzzles${route === 'unmatched' ? '/unmatched' : route}`,
      status: response.statusCode,
      durationMs: Date.now() - startedAt,
    }));
  });
  next();
});

puzzlesRouter.get('/random', optionalAuth, randomPuzzle);
puzzlesRouter.get('/daily', optionalAuth, dailyPuzzle);
puzzlesRouter.get('/progress', requireAuth, getPuzzleProgress);
puzzlesRouter.get('/history', requireAuth, getPuzzleHistory);
puzzlesRouter.post('/:puzzleId/attempt', requireAuth, submitPuzzleAttempt);
puzzlesRouter.post('/:puzzleId/reset', requireAuth, resetPuzzleAttempt);
puzzlesRouter.post('/:puzzleId/hint', requireAuth, getPuzzleHint);
puzzlesRouter.get('/:puzzleId', getPuzzle);
