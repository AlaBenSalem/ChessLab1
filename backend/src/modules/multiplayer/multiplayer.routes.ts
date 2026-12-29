import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { MultiplayerError } from './multiplayer.types.js';
import { getRoomService } from './room.service.js';
import { validRoomId } from './multiplayer.validation.js';

function user(request: Parameters<RequestHandler>[0]) {
  const auth = request.authUser;
  if (!auth?.uid) throw new MultiplayerError('unauthenticated', 'Sign in to use multiplayer rooms.', 401);
  return {
    uid: auth.uid,
    displayName: typeof auth.name === 'string' && auth.name.trim()
      ? auth.name.trim()
      : typeof auth.email === 'string' ? auth.email.split('@')[0] ?? 'ChessLab player' : 'ChessLab player',
  };
}

function handleError(error: unknown, response: Parameters<RequestHandler>[1]) {
  if (error instanceof MultiplayerError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  response.status(503).json({ error: { code: 'multiplayer_unavailable', message: 'Multiplayer is temporarily unavailable.' } });
}

export function createMultiplayerRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/rooms', async (request, response) => {
    try {
      const identity = user(request);
      const room = await getRoomService().create(identity.uid, identity.displayName, request.body);
      response.status(201).json({ room });
    } catch (error) { handleError(error, response); }
  });

  router.get('/rooms/:roomId', async (request, response) => {
    try {
      const identity = user(request);
      const roomId = String(request.params.roomId ?? '');
      if (!validRoomId(roomId)) throw new MultiplayerError('room_not_found', 'Room was not found.', 404);
      response.json({ room: await getRoomService().getForUser(roomId, identity.uid) });
    } catch (error) { handleError(error, response); }
  });

  router.post('/rooms/:roomId/join', async (request, response) => {
    try {
      const identity = user(request);
      const roomId = String(request.params.roomId ?? '');
      if (!validRoomId(roomId)) throw new MultiplayerError('room_not_found', 'Invitation link is invalid.', 404);
      const room = await getRoomService().join(roomId, identity.uid, identity.displayName);
      response.json({ room });
    } catch (error) { handleError(error, response); }
  });

  router.post('/rooms/:roomId/cancel', async (request, response) => {
    try {
      const identity = user(request);
      const roomId = String(request.params.roomId ?? '');
      if (!validRoomId(roomId)) throw new MultiplayerError('room_not_found', 'Room was not found.', 404);
      const room = await getRoomService().cancel(roomId, identity.uid);
      response.json({ room });
    } catch (error) { handleError(error, response); }
  });

  return router;
}
