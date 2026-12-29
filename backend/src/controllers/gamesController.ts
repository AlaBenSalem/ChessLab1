import type { RequestHandler } from 'express';
import { GameInputError, parseCreateGameInput } from '../models/game.js';
import { getGamesService, InvalidGameCursorError, MissingUserProfileError } from '../services/gamesService.js';
import { developmentFirebaseDetails, logFirebaseFailure } from '../utils/firebaseError.js';

const pageSize = (value: unknown): number | null => {
  if (value === undefined) return 20;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 50 ? parsed : null;
};

const validGameId = (value: string) => /^[a-f0-9]{64}$/.test(value);

export const saveGame: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  if (!userId) {
    response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
    return;
  }

  try {
    const input = parseCreateGameInput(request.body);
    const game = await getGamesService().save(userId, input);
    response.status(201).json({ game });
  } catch (error) {
    if (error instanceof GameInputError) {
      response.status(400).json({ error: { code: 'invalid_game', message: error.message } });
      return;
    }
    logFirebaseFailure('games.save', error);
    response.status(503).json({ error: { code: 'game_save_failed', message: 'The game could not be saved. Try again shortly.', ...developmentFirebaseDetails(error) } });
  }
};

export const listGames: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  if (!userId) {
    response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
    return;
  }

  const limit = pageSize(request.query.limit);
  const cursor = request.query.cursor;
  if (limit === null || (cursor !== undefined && (typeof cursor !== 'string' || !validGameId(cursor)))) {
    response.status(400).json({ error: { code: 'invalid_pagination', message: 'Use a limit from 1 to 50 and a valid history cursor.' } });
    return;
  }

  try {
    response.json(await getGamesService().list(userId, limit, cursor));
  } catch (error) {
    if (error instanceof InvalidGameCursorError) {
      response.status(400).json({ error: { code: 'invalid_cursor', message: error.message } });
      return;
    }
    logFirebaseFailure('games.history_read', error);
    response.status(503).json({ error: { code: 'game_history_unavailable', message: 'Game history is temporarily unavailable.', ...developmentFirebaseDetails(error) } });
  }
};

export const getRatings: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  if (!userId) return void response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
  try { response.json({ ratings: await getGamesService().ratings(userId) }); }
  catch (error) {
    if (error instanceof MissingUserProfileError) {
      response.status(404).json({ error: { code: 'profile_missing', message: error.message } });
      return;
    }
    logFirebaseFailure('games.ratings_read', error);
    response.status(503).json({ error: { code: 'ratings_unavailable', message: 'Ratings are temporarily unavailable.', ...developmentFirebaseDetails(error) } });
  }
};

export const getRatingHistory: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  if (!userId) return void response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
  const limit = pageSize(request.query.limit);
  const cursor = request.query.cursor;
  if (limit === null || (cursor !== undefined && (typeof cursor !== 'string' || !validGameId(cursor)))) {
    return void response.status(400).json({ error: { code: 'invalid_pagination', message: 'Use a limit from 1 to 50 and a valid rating history cursor.' } });
  }
  try { response.json(await getGamesService().ratingHistory(userId, limit, cursor)); }
  catch (error) {
    if (error instanceof InvalidGameCursorError) return void response.status(400).json({ error: { code: 'invalid_cursor', message: error.message } });
    logFirebaseFailure('games.rating_history_read', error);
    response.status(503).json({ error: { code: 'rating_history_unavailable', message: 'Rating history is temporarily unavailable.', ...developmentFirebaseDetails(error) } });
  }
};

export const getGame: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  const gameId = String(request.params.id ?? '');
  if (!userId) {
    response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
    return;
  }
  if (!validGameId(gameId)) {
    response.status(404).json({ error: { code: 'game_not_found', message: 'Game not found.' } });
    return;
  }

  try {
    const game = await getGamesService().get(userId, gameId);
    if (!game) {
      response.status(404).json({ error: { code: 'game_not_found', message: 'Game not found.' } });
      return;
    }
    response.json({ game });
  } catch (error) {
    logFirebaseFailure('games.game_read', error);
    response.status(503).json({ error: { code: 'game_unavailable', message: 'The game is temporarily unavailable.', ...developmentFirebaseDetails(error) } });
  }
};

export const deleteGame: RequestHandler = async (request, response) => {
  const userId = request.authUser?.uid;
  const gameId = String(request.params.id ?? '');
  if (!userId) {
    response.status(401).json({ error: { code: 'unauthenticated', message: 'Authentication is required.' } });
    return;
  }
  if (!validGameId(gameId)) {
    response.status(404).json({ error: { code: 'game_not_found', message: 'Game not found.' } });
    return;
  }

  try {
    const deleted = await getGamesService().delete(userId, gameId);
    if (!deleted) {
      response.status(404).json({ error: { code: 'game_not_found', message: 'Game not found.' } });
      return;
    }
    response.status(204).end();
  } catch {
    response.status(503).json({ error: { code: 'game_delete_failed', message: 'The game could not be deleted. Try again shortly.' } });
  }
};
