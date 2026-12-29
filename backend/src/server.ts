import 'dotenv/config';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { app, markServerReady } from './app.js';
import { configureMultiplayerSockets, startMultiplayerRecovery } from './modules/multiplayer/multiplayer.socket.js';
import { configuredFrontendOrigins, enforceSocketOrigin } from './config/cors.js';
import { createServerLifecycle } from './serverLifecycle.js';

const port = Number.parseInt(process.env.PORT ?? '3001', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port between 1 and 65535.');
}

const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => callback(null, !origin || configuredFrontendOrigins().has(origin)),
    methods: ['GET', 'POST'],
  },
});
enforceSocketOrigin(io);
const abandonment = configureMultiplayerSockets(io);
const enableMultiplayerRecovery = process.env.NODE_ENV !== 'development'
  || process.env.MULTIPLAYER_RECOVERY_ENABLED === 'true';
const lifecycle = createServerLifecycle({
  startRecovery: enableMultiplayerRecovery ? () => startMultiplayerRecovery(abandonment) : undefined,
  listen: () => server.listen(port, '0.0.0.0', () => {
    markServerReady();
    console.info(`ChessLab backend listening on 0.0.0.0:${port}`);
  }),
  close: done => io.close(done),
  stopTimers: () => abandonment.stop(),
  onShutdownTimeout: () => {
    console.error('Graceful shutdown timed out; exiting.');
    process.exit(1);
  },
  onStartupError: error => {
    console.error('ChessLab multiplayer initialization failed.', error);
    process.exitCode = 1;
  },
});
server.on('error', error => {
  console.error('ChessLab backend failed to start.', error);
  process.exitCode = 1;
});
process.once('SIGTERM', () => {
  console.info('Received SIGTERM; stopping ChessLab backend.');
  void lifecycle.shutdown('SIGTERM');
});
process.once('SIGINT', () => {
  console.info('Received SIGINT; stopping ChessLab backend.');
  void lifecycle.shutdown('SIGINT');
});

if (!enableMultiplayerRecovery) {
  console.info('Local multiplayer recovery is disabled; enable it explicitly with MULTIPLAYER_RECOVERY_ENABLED=true.');
}
void lifecycle.start();
