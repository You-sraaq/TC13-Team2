import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';

export const AUTH_COOKIE = 'doxa_token';
const lifetimeSeconds = Math.round(env.JWT_EXPIRES_HOURS * 3600);

export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
  path: '/',
};
export const cookieMaxAge = lifetimeSeconds * 1000;

export const signToken = (userId) =>
  jwt.sign({}, env.JWT_SECRET, { subject: userId, expiresIn: lifetimeSeconds, algorithm: 'HS256' });

/** Returns the user id, or null when the token is invalid or expired. */
export function verifyToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }).sub ?? null;
  } catch {
    return null;
  }
}
