import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AppError, unauthorized } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { emailSchema } from '../users/users.schemas.js';
import { publicUser } from '../users/users.service.js';
import { AUTH_COOKIE, cookieMaxAge, cookieOptions, signToken } from './token.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next) =>
    next(new AppError(429, 'TOO_MANY_ATTEMPTS', 'Trop de tentatives. Réessayez dans quelques minutes.')),
});

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const dummyHash = bcrypt.hashSync('unknown-user', 10);

const loginSchema = z.object({ email: emailSchema, password: z.string().min(1) });

router.post('/login', loginLimiter, validate({ body: loginSchema }), async (req, res) => {
  const { email, password } = req.valid.body;
  const account = await prisma.user.findUnique({
    where: { email },
    select: { ...publicUser, passwordHash: true },
  });
  const passwordOk = await bcrypt.compare(password, account?.passwordHash ?? dummyHash);
  if (!account || !passwordOk || !account.isActive) {
    throw unauthorized('Email ou mot de passe incorrect.', 'INVALID_CREDENTIALS');
  }
  const { passwordHash, ...user } = account;
  const token = signToken(user.id);
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions, maxAge: cookieMaxAge });
  // The token is also returned for Bruno and the AI service; the web app relies on the cookie.
  res.json({ data: { user, token } });
});

router.post('/logout', (req, res) => {
  res.clearCookie(AUTH_COOKIE, cookieOptions);
  res.status(204).end();
});

router.get('/me', requireAuth, (req, res) => res.json({ data: req.user }));

export default router;
