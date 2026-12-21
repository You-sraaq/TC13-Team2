import { AppError, notFound } from '../lib/errors.js';

export const notFoundHandler = (req, res, next) => next(notFound('Route introuvable.'));

function normalize(err) {
  if (err instanceof AppError) return err;
  if (err.type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'JSON invalide.');
  if (err.type === 'entity.too.large') return new AppError(413, 'TOO_LARGE', 'Requête trop volumineuse.');
  if (err.code === 'P2002') return new AppError(409, 'ALREADY_EXISTS', 'Cette valeur existe déjà.');
  if (err.code === 'P2025') return notFound();
  return null;
}

// Express recognises error handlers by their four arguments.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let known = normalize(err);
  if (!known) {
    console.error(err);
    known = new AppError(500, 'INTERNAL_ERROR', 'Erreur interne du serveur.');
  }
  res.status(known.status).json({
    error: { code: known.code, message: known.message, details: known.details },
  });
}
