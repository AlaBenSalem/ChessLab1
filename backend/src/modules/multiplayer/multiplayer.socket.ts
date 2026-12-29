import type { Server, Socket } from 'socket.io';
import { getFirebaseServices } from '../../config/firebase.js';
import { MultiplayerError, type RoomSnapshot } from './multiplayer.types.js';
import { getRoomService, serverNowMs } from './room.service.js';
import { AbandonmentDeadlineManager } from './abandonment.service.js';
import { validRoomId } from './multiplayer.validation.js';

interface SocketIdentity {
  uid: string;
  name: string;
  roomId?: string;
}

type RoomSocket = Socket & { data: { identity?: SocketIdentity } };

const payloadRoomId = (payload: unknown): string | null => {
  if (!payload || typeof payload !== 'object') return null;
  const roomId = (payload as { roomId?: unknown }).roomId;
  return typeof roomId === 'string' && validRoomId(roomId) ? roomId : null;
};

function emitError(socket: RoomSocket, error: unknown): void {
  const known = error instanceof MultiplayerError ? error : null;
  socket.emit('room:error', {
    code: known?.code ?? 'multiplayer_unavailable',
    message: known?.message ?? 'Multiplayer is temporarily unavailable.',
  });
}

function emitRoom(io: Server, room: RoomSnapshot): void {
  io.to(room.roomId).emit('room:state', room);
}

export function configureMultiplayerSockets(io: Server): AbandonmentDeadlineManager {
  const deadlines = new AbandonmentDeadlineManager(io);
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      next(new Error('Firebase authentication is required.'));
      return;
    }
    try {
      const firebase = getFirebaseServices();
      if (!firebase) throw new Error('Firebase is not configured.');
      const decoded = await firebase.auth.verifyIdToken(token, true);
      (socket as RoomSocket).data.identity = {
        uid: decoded.uid,
        name: typeof decoded.name === 'string' && decoded.name.trim()
          ? decoded.name.trim()
          : typeof decoded.email === 'string' ? decoded.email.split('@')[0] ?? 'ChessLab player' : 'ChessLab player',
      };
      next();
    } catch {
      next(new Error('Firebase authentication is invalid or expired.'));
    }
  });

  io.on('connection', rawSocket => {
    const socket = rawSocket as RoomSocket;
    socket.on('room:join', async payload => {
      const roomId = payloadRoomId(payload);
      const identity = socket.data.identity;
      try {
        if (!roomId || !identity) throw new MultiplayerError('invalid_room', 'A valid room ID is required.');
        if (identity.roomId && identity.roomId !== roomId) throw new MultiplayerError('already_in_room', 'Leave your current room before joining another.', 409);
        const joined = await getRoomService().connect(roomId, identity.uid, socket.id);
        identity.roomId = roomId;
        await socket.join(roomId);
        emitRoom(io, joined.room);
        deadlines.schedule(joined.room);
        if (joined.reconnected) {
          const remainingMs = joined.reconnectDeadline ? Math.max(0, Date.parse(joined.reconnectDeadline) - serverNowMs()) : 0;
          io.to(roomId).emit('player:reconnected', {
            uid: identity.uid, deadline: joined.reconnectDeadline,
            remainingSeconds: Math.ceil(remainingMs / 1000), room: joined.room,
          });
        } else if (joined.room.guest?.uid === identity.uid) {
          io.to(roomId).emit('room:player-joined', { room: joined.room });
        }
      } catch (error) { emitError(socket, error); }
    });

    socket.on('player:heartbeat', async payload => {
      const roomId = payloadRoomId(payload);
      const identity = socket.data.identity;
      try {
        if (!roomId || !identity || identity.roomId !== roomId) throw new MultiplayerError('not_a_player', 'Join the room before sending a heartbeat.', 403);
        const room = await getRoomService().getForUser(roomId, identity.uid);
        socket.emit('room:state', room);
        deadlines.schedule(room);
      } catch (error) { emitError(socket, error); }
    });

    socket.on('game:move', async payload => {
      const roomId = payloadRoomId(payload);
      const identity = socket.data.identity;
      const move = payload && typeof payload === 'object' ? payload as { from?: unknown; to?: unknown; promotion?: unknown; requestId?: unknown } : {};
      try {
        if (!roomId || !identity || identity.roomId !== roomId) throw new MultiplayerError('not_a_player', 'Join the room before moving.', 403);
        if (typeof move.from !== 'string' || typeof move.to !== 'string' || (move.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(String(move.promotion)))) {
          throw new MultiplayerError('invalid_move', 'Move coordinates are invalid.');
        }
        if (move.requestId !== undefined && (typeof move.requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(move.requestId))) {
          throw new MultiplayerError('invalid_move', 'Move request ID is invalid.');
        }
        const room = await getRoomService().move(roomId, identity.uid, move.from, move.to, move.promotion as string | undefined, move.requestId as string | undefined);
        emitRoom(io, room);
        if (room.status === 'finished') io.to(roomId).emit('game:finished', { room });
        deadlines.schedule(room);
      } catch (error) { emitError(socket, error); }
    });

    socket.on('game:resign', async payload => {
      const roomId = payloadRoomId(payload);
      const identity = socket.data.identity;
      try {
        if (!roomId || !identity || identity.roomId !== roomId) throw new MultiplayerError('not_a_player', 'Join the room before resigning.', 403);
        const room = await getRoomService().resign(roomId, identity.uid);
        emitRoom(io, room);
        io.to(roomId).emit('game:finished', { room });
        deadlines.schedule(room);
      } catch (error) { emitError(socket, error); }
    });

    socket.on('game:draw-offer', async payload => {
      const roomId = payloadRoomId(payload);
      const identity = socket.data.identity;
      const accept = Boolean(payload && typeof payload === 'object' && (payload as { accept?: unknown }).accept);
      try {
        if (!roomId || !identity || identity.roomId !== roomId) throw new MultiplayerError('not_a_player', 'Join the room before offering a draw.', 403);
        const room = await getRoomService().offerDraw(roomId, identity.uid, accept);
        emitRoom(io, room);
        if (room.status === 'finished') io.to(roomId).emit('game:finished', { room });
      } catch (error) { emitError(socket, error); }
    });

    socket.on('room:leave', async payload => {
      const roomId = payloadRoomId(payload);
      const identity = socket.data.identity;
      if (!roomId || !identity || identity.roomId !== roomId) return;
      identity.roomId = undefined;
      await socket.leave(roomId);
      try {
        const update = await getRoomService().disconnect(roomId, identity.uid, socket.id);
        if (!update || update.room.connections[update.seat].connected || !update.deadline) return;
        io.to(roomId).emit('player:disconnected', { seat: update.seat, deadline: update.deadline });
        emitRoom(io, update.room);
        deadlines.schedule(update.room);
      } catch (error) { emitError(socket, error); }
    });

    socket.on('disconnect', async () => {
      const identity = socket.data.identity;
      const roomId = identity?.roomId;
      if (!roomId || !identity) return;
      identity.roomId = undefined;
      try {
        const update = await getRoomService().disconnect(roomId, identity.uid, socket.id);
        if (!update) return;
        if (!update.room.connections[update.seat].connected && update.deadline) {
          io.to(roomId).emit('player:disconnected', { seat: update.seat, deadline: update.deadline });
        }
        emitRoom(io, update.room);
        deadlines.schedule(update.room);
      } catch (error) {
        console.error('Could not record multiplayer socket disconnection.', error);
      }
    });
  });

  return deadlines;
}

export async function startMultiplayerRecovery(deadlines: AbandonmentDeadlineManager): Promise<NodeJS.Timeout> {
  try {
    await deadlines.recover();
  } catch (error) {
    console.error('Could not recover multiplayer deadlines.', error);
  }
  const sweep = setInterval(() => {
    void deadlines.sweep().catch(error => console.error('Could not sweep multiplayer deadlines.', error));
  }, 15_000);
  sweep.unref?.();
  return sweep;
}
