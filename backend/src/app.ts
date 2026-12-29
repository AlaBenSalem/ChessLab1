import express from 'express';
import { getFirebaseServices } from './config/firebase.js';
import { configuredFrontendOrigins } from './config/cors.js';
import { authRouter } from './routes/authRoutes.js';
import { gamesRouter } from './routes/gamesRoutes.js';
import { puzzlesRouter } from './routes/puzzlesRoutes.js';
import { createMultiplayerRouter } from './modules/multiplayer/multiplayer.routes.js';

export const app = express();

const allowedOrigins = configuredFrontendOrigins();
let ready = false;
let readinessCheckedAt = 0;
let readinessOk = false;
let readinessProbe: Promise<boolean> | undefined;
export function markServerReady() { ready = true; }

app.use((request, response, next) => {
  const origin = request.header('Origin');
  if (!origin) return next();

  if (!allowedOrigins.has(origin)) {
    if (request.method === 'OPTIONS') {
      response.sendStatus(403);
      return;
    }
    response.sendStatus(403);
    return;
  }

  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');

  if (request.method === 'OPTIONS') {
    response.sendStatus(204);
    return;
  }

  next();
});

app.use('/api/games', express.json({ limit: '256kb' }), gamesRouter);
app.use(express.json({ limit: '16kb' }));
app.use('/api/auth', authRouter);
app.use('/api/puzzles', puzzlesRouter);
app.use('/api/multiplayer', express.json({ limit: '16kb' }), createMultiplayerRouter());

app.get('/health', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});
app.get('/ready', async (_request, response) => {
  if (!ready) return response.status(503).json({ status: 'not_ready' });
  if (Date.now() - readinessCheckedAt > 30_000) {
    readinessCheckedAt = Date.now();
    readinessProbe ??= (async () => {
      try {
        const firebase = getFirebaseServices();
        if (!firebase) return false;
        let timeout: NodeJS.Timeout | undefined;
        try {
          await Promise.race([
            firebase.firestore.collection('multiplayerRooms').limit(1).get(),
            new Promise<never>((_, reject) => {
              timeout = setTimeout(() => reject(new Error('Firestore readiness probe timed out.')), 3_000);
            }),
          ]);
        } finally {
          if (timeout) clearTimeout(timeout);
        }
        return true;
      } catch {
        return false;
      }
    })();
    readinessOk = await readinessProbe;
    readinessProbe = undefined;
  }
  return response.status(readinessOk ? 200 : 503).json({ status: readinessOk ? 'ready' : 'not_ready' });
});
