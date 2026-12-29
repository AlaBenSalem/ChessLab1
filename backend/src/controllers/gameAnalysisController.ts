import type { RequestHandler } from 'express';
import { GameAnalysisInputError, GameAnalysisOwnershipError, getGameAnalysisService, type AnalysisStage } from '../services/gameAnalysisService.js';

const validGameId = (value: string) => /^[a-f0-9]{64}$/.test(value);

export const getGameAnalysis: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  const gameId = String(request.params.id ?? '');
  if (!userId) return void response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
  if (!validGameId(gameId)) return void response.status(404).json({ error: { code: 'game_not_found', message: 'Game not found.' } });
  try { response.json(await getGameAnalysisService().get(userId, gameId)); }
  catch (error) {
    if (error instanceof GameAnalysisOwnershipError) return void response.status(404).json({ error: { code: 'game_not_found', message: error.message } });
    response.status(503).json({ error: { code: 'analysis_unavailable', message: 'Saved analysis is temporarily unavailable.' } });
  }
};

export const saveGameAnalysis: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  const gameId = String(request.params.id ?? '');
  const stage = String(request.params.stage ?? '');
  if (!userId) return void response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
  if (!validGameId(gameId)) return void response.status(404).json({ error: { code: 'game_not_found', message: 'Game not found.' } });
  if (stage !== 'quick' && stage !== 'full') return void response.status(400).json({ error: { code: 'invalid_analysis_stage', message: 'Analysis stage must be quick or full.' } });
  try {
    await getGameAnalysisService().save(userId, gameId, stage as AnalysisStage, request.body);
    response.status(204).end();
  } catch (error) {
    if (error instanceof GameAnalysisInputError) return void response.status(400).json({ error: { code: 'invalid_analysis', message: error.message } });
    if (error instanceof GameAnalysisOwnershipError) return void response.status(404).json({ error: { code: 'game_not_found', message: error.message } });
    response.status(503).json({ error: { code: 'analysis_save_failed', message: 'Analysis could not be saved. Try again later.' } });
  }
};
