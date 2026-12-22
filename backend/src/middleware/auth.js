import { forbidden, unauthorized } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { AUTH_COOKIE, verifyToken } from '../modules/auth/token.js';
import { publicUser } from '../modules/users/users.service.js';

function readToken(req) {
  const [scheme, value] = (req.get('authorization') ?? '').split(' ');
  if (scheme.toLowerCase() === 'bearer' && value) return value;
  return req.cookies[AUTH_COOKIE];
}

/** Loads the user on every request so deactivation and role changes apply immediately. */
export async function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) throw unauthorized();
  const userId = verifyToken(token);
  const user = userId && (await prisma.user.findUnique({ where: { id: userId }, select: publicUser }));
  if (!user?.isActive) throw unauthorized('Session invalide ou expirée.', 'INVALID_SESSION');
  req.user = user;
  req.token = token;
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};
