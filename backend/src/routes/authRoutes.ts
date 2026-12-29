import { Router } from 'express';
import { createOrUpdateProfile, getMe } from '../controllers/authController.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const authRouter = Router();

authRouter.get('/me', requireAuth, getMe);
authRouter.post('/profile', requireAuth, createOrUpdateProfile);
