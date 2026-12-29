import { Router } from 'express';
import { deleteGame, getGame, getRatingHistory, getRatings, listGames, saveGame } from '../controllers/gamesController.js';
import { getGameAnalysis, saveGameAnalysis } from '../controllers/gameAnalysisController.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const gamesRouter = Router();

gamesRouter.use(requireAuth);
gamesRouter.post('/', saveGame);
gamesRouter.get('/', listGames);
gamesRouter.get('/ratings', getRatings);
gamesRouter.get('/ratings/history', getRatingHistory);
gamesRouter.get('/:id/analysis', getGameAnalysis);
gamesRouter.put('/:id/analysis/:stage', saveGameAnalysis);
gamesRouter.get('/:id', getGame);
gamesRouter.delete('/:id', deleteGame);
