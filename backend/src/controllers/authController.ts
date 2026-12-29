import type { RequestHandler } from 'express';
import { getUserProfile, profileFromAuth, syncUserProfile } from '../services/userProfileService.js';
import { developmentFirebaseDetails, logFirebaseFailure } from '../utils/firebaseError.js';

export const getMe: RequestHandler = async (request, response) => {
  const authUser = request.authUser;
  if (!authUser) {
    response.status(401).json({
      error: { code: 'unauthenticated', message: 'Authentication is required.' },
    });
    return;
  }

  try {
    const profile = await getUserProfile(authUser.uid);
    if (!profile) {
      response.json({
        user: profileFromAuth(authUser),
        profilePending: true,
        profileSyncReason: 'missing',
      });
      return;
    }
    response.json({ user: profile, profilePending: false });
  } catch (error) {
    logFirebaseFailure('auth.profile_read', error);
    response.status(503).json({
      error: {
        code: 'profile_unavailable',
        message: 'The signed-in account profile could not be read from Firestore.',
        ...developmentFirebaseDetails(error),
      },
    });
  }
};

export const createOrUpdateProfile: RequestHandler = async (request, response) => {
  const authUser = request.authUser;
  if (!authUser) {
    response.status(401).json({
      error: { code: 'unauthenticated', message: 'Authentication is required.' },
    });
    return;
  }

  const body = request.body as { displayName?: unknown } | undefined;
  const displayName = body?.displayName;
  if (
    displayName !== undefined &&
    (typeof displayName !== 'string' || displayName.trim().length < 1 || displayName.trim().length > 80)
  ) {
    response.status(400).json({
      error: { code: 'invalid_display_name', message: 'Display name must be between 1 and 80 characters.' },
    });
    return;
  }

  try {
    const profile = await syncUserProfile(
      authUser,
      typeof displayName === 'string' ? displayName : undefined,
    );
    response.status(200).json({ user: profile, profilePending: false });
  } catch (error) {
    logFirebaseFailure('auth.profile_sync', error);
    response.status(503).json({
      error: {
        code: 'profile_setup_failed',
        message: 'You are signed in. Your profile could not be synchronized right now; retry when Firestore is available.',
        ...developmentFirebaseDetails(error),
      },
    });
  }
};
