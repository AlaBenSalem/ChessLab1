import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { afterEach, describe, it } from 'node:test';
import { Server as SocketServer } from 'socket.io';
import { io as clientIo, type Socket } from 'socket.io-client';
import { enforceSocketOrigin } from './cors.js';
import { configureMultiplayerSockets } from '../modules/multiplayer/multiplayer.socket.js';

process.env.NODE_ENV = 'test';
process.env.FRONTEND_ORIGINS = 'https://chess.example, https://android.example';

const active: Array<() => Promise<void>> = [];
afterEach(async () => { await Promise.all(active.splice(0).map(close => close())); });

async function socketServer(authMode: 'allow-token' | 'firebase'): Promise<{ url: string; close: () => Promise<void> }> {
  const http = createServer();
  const io = new SocketServer(http, {
    cors: {
      origin: (origin, callback) => callback(null, !origin || origin === 'https://chess.example' || origin === 'https://android.example'),
      methods: ['GET', 'POST'],
    },
  });
  enforceSocketOrigin(io);
  if (authMode === 'allow-token') {
    io.use((socket, next) => socket.handshake.auth.token === 'test-token' ? next() : next(new Error('Firebase authentication is required.')));
  } else {
    configureMultiplayerSockets(io);
  }
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
  const address = http.address();
  assert.ok(address && typeof address !== 'string');
  const close = () => new Promise<void>(resolve => io.close(() => resolve()));
  active.push(close);
  return { url: `http://127.0.0.1:${address.port}`, close };
}

async function connect(url: string, options: { origin?: string; transport: 'polling' | 'websocket'; token?: string }) {
  const headers = options.origin ? { Origin: options.origin } : undefined;
  const socket: Socket = clientIo(url, {
    transports: [options.transport],
    reconnection: false,
    timeout: 1_500,
    ...(headers ? { extraHeaders: headers } : {}),
    auth: options.token ? { token: options.token } : {},
  });
  const outcome = await new Promise<{ connected: boolean; message?: string }>(resolve => {
    socket.once('connect', () => resolve({ connected: true }));
    socket.once('connect_error', error => resolve({ connected: false, message: error.message }));
    setTimeout(() => resolve({ connected: false, message: 'test timeout' }), 2_000).unref();
  });
  socket.disconnect();
  return outcome;
}

describe('Socket.IO origin validation', () => {
  it('accepts an approved Origin over HTTP polling', async () => {
    const server = await socketServer('allow-token');
    assert.deepEqual(await connect(server.url, { origin: 'https://chess.example', transport: 'polling', token: 'test-token' }), { connected: true });
  });

  it('accepts an approved Origin over a direct WebSocket handshake', async () => {
    const server = await socketServer('allow-token');
    assert.deepEqual(await connect(server.url, { origin: 'https://android.example', transport: 'websocket', token: 'test-token' }), { connected: true });
  });

  it('rejects an unapproved Origin on an HTTP polling handshake', async () => {
    const server = await socketServer('allow-token');
    const result = await connect(server.url, { origin: 'https://attacker.example', transport: 'polling', token: 'test-token' });
    assert.equal(result.connected, false);
    assert.match(result.message ?? '', /Origin is not allowed/);
  });

  it('rejects an unapproved Origin on a direct WebSocket handshake', async () => {
    const server = await socketServer('allow-token');
    const result = await connect(server.url, { origin: 'https://attacker.example', transport: 'websocket', token: 'test-token' });
    assert.equal(result.connected, false);
    assert.match(result.message ?? '', /Origin is not allowed/);
  });

  it('allows a missing Origin while still requiring Firebase authentication', async () => {
    const server = await socketServer('firebase');
    const result = await connect(server.url, { transport: 'websocket' });
    assert.equal(result.connected, false);
    assert.match(result.message ?? '', /Firebase authentication is required/);
  });

  it('allows a missing Origin for a client that supplies authentication', async () => {
    const server = await socketServer('allow-token');
    assert.deepEqual(await connect(server.url, { transport: 'websocket', token: 'test-token' }), { connected: true });
  });

  it('requires Firebase authentication even for an approved Origin', async () => {
    const server = await socketServer('firebase');
    const result = await connect(server.url, { origin: 'https://chess.example', transport: 'polling' });
    assert.equal(result.connected, false);
    assert.match(result.message ?? '', /Firebase authentication is required/);
  });
});
