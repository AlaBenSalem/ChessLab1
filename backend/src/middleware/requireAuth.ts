import type { RequestHandler } from 'express';
import { getFirebaseServices } from '../config/firebase.js';

export const requireAuth: RequestHandler = async (request, response, next) => {
  const authorization = request.header('Authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];

  if (!token) {
    response.status(401).json({
      error: { code: 'unauthenticated', message: 'Authentication is required.' },
    });
    return;
  }

  let firebase;
  try {
    firebase = getFirebaseServices();
  } catch {
    response.status(503).json({
      error: { code: 'firebase_unavailable', message: 'Authentication is unavailable.' },
    });
    return;
  }

  if (!firebase) {
    response.status(503).json({
      error: { code: 'firebase_unavailable', message: 'Authentication is unavailable.' },
    });
    return;
  }

  try {
    request.authUser = await firebase.auth.verifyIdToken(token, true);
    next();
  } catch {
    response.status(401).json({
      error: { code: 'unauthenticated', message: 'The session is invalid or expired. Sign in again.' },
    });
  }
};
