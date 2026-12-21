export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const unauthorized = (message = 'Authentification requise.', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message);
export const forbidden = (message = "Vous n'avez pas les droits pour cette action.") =>
  new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Ressource introuvable.') =>
  new AppError(404, 'NOT_FOUND', message);
export const conflict = (code, message) => new AppError(409, code, message);
