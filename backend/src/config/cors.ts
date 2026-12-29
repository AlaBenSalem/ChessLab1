import type { Server } from 'socket.io';

/** Explicit browser origins shared by REST and Socket.IO. */
export function configuredFrontendOrigins(): Set<string> {
  const configured = [process.env.FRONTEND_ORIGIN, process.env.FRONTEND_ORIGINS]
    .filter(Boolean)
    .flatMap(value => value!.split(',').map(origin => origin.trim()).filter(Boolean));
  return new Set([
    ...configured,
    ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173']),
  ]);
}

/** CORS headers do not protect direct WebSocket handshakes; check Origin here too. */
export function enforceSocketOrigin(io: Server): void {
  const allowedOrigins = configuredFrontendOrigins();
  io.use((socket, next) => {
    const origin = socket.handshake.headers.origin;
    if (!origin || allowedOrigins.has(origin)) {
      next();
      return;
    }
    next(new Error('Origin is not allowed by ChessLab multiplayer.'));
  });
}
