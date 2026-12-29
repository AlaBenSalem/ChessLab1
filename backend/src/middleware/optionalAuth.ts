import type { RequestHandler } from 'express';
import { getFirebaseServices } from '../config/firebase.js';

export const optionalAuth: RequestHandler = async (request, response, next) => {
  const authorization = request.header('Authorization');
  if (!authorization) { next(); return; }
  const token = authorization.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) { response.status(401).json({ error: { code: 'unauthenticated', message: 'The session is invalid.' } }); return; }
  try {
    const firebase = getFirebaseServices();
    if (!firebase) { response.status(503).json({ error: { code: 'firebase_unavailable', message: 'Authentication is unavailable.' } }); return; }
    request.authUser = await firebase.auth.verifyIdToken(token, true);
    next();
  } catch { response.status(401).json({ error: { code: 'unauthenticated', message: 'The session is invalid or expired.' } }); }
};
