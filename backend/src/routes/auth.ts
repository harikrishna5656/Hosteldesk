import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  AuthError,
  changeUserPassword,
  issueRefreshToken,
  registerUser,
  revokeRefreshToken,
  rotateRefreshToken,
  verifyUser,
} from '../services/authStore.js';
import { provisionSignupSubscription } from '../services/subscriptionService.js';
import { JWT_SECRET, JWT_EXPIRES_IN } from '../config/jwt.js';

const router = Router();
const REFRESH_COOKIE_NAME = 'hosteldesk_refresh';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.', code: 'RATE_LIMITED' },
});

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

function setRefreshCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function signAccessToken(user: {
  id: string;
  email: string;
  name: string;
  globalRole?: 'owner' | 'staff';
}): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      global_role: user.globalRole || 'owner',
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN } as jwt.SignOptions
  );
}

router.get('/me', authMiddleware, (req: Request, res: Response) => {
  res.json({ user: req.user });
});

router.post(
  '/signup',
  authLimiter,
  validateBody(signupSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { name, email, password } = req.body;
    try {
      const { user } = await registerUser(name, email, password);
      await provisionSignupSubscription(user.id).catch((err) =>
        console.warn('[Auth] Signup trial subscription setup warning:', err?.message || err)
      );
      const token = signAccessToken(user);
      const refreshToken = await issueRefreshToken(user.id);
      if (refreshToken) setRefreshCookie(res, refreshToken);

      res.status(201).json({
        message: 'Account created successfully',
        token,
        user,
      });
    } catch (err: any) {
      if (err instanceof AuthError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      const status = err?.message?.includes('already exists') ? 409 : 400;
      res.status(status).json({ error: err?.message || 'Signup failed', code: 'SIGNUP_FAILED' });
    }
  }
);

router.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { email, password } = req.body;
    try {
      const user = await verifyUser(email, password);
      const token = signAccessToken(user);
      const refreshToken = await issueRefreshToken(user.id);
      if (refreshToken) setRefreshCookie(res, refreshToken);

      res.json({
        message: 'Login successful',
        token,
        user,
      });
    } catch (err: any) {
      if (err instanceof AuthError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(400).json({ error: err?.message || 'Login failed', code: 'LOGIN_FAILED' });
    }
  }
);

router.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: 'No refresh token provided', code: 'NO_REFRESH_TOKEN' });
    return;
  }

  const rotated = await rotateRefreshToken(rawToken);
  if (!rotated) {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    res.status(401).json({ error: 'Invalid or expired refresh token', code: 'INVALID_REFRESH_TOKEN' });
    return;
  }

  setRefreshCookie(res, rotated.nextRefreshToken);
  const token = signAccessToken(rotated.user);
  res.json({ token, user: rotated.user });
});

router.post('/logout', async (req: Request, res: Response): Promise<void> => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await revokeRefreshToken(rawToken);
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
  res.json({ success: true });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});

router.post(
  '/change-password',
  authMiddleware,
  validateBody(changePasswordSchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }
      const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
      await changeUserPassword(userId, currentPassword, newPassword);
      res.json({ success: true, message: 'Password updated successfully' });
    } catch (err: any) {
      if (err instanceof AuthError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to update password', code: 'PASSWORD_ERROR' });
    }
  }
);

export default router;
