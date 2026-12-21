import { AppError, conflict, notFound } from './errors.js';

const unavailable = () =>
  new AppError(502, 'AI_SERVICE_UNAVAILABLE', "L'assistant IA ne répond pas. Réessayez, ou continuez sans lui.");

/** What the user is told, for the errors of the AI services that they can act on. */
const KNOWN_ERRORS = {
  NOT_FOUND: () => notFound('Conversation introuvable.'),
  ALREADY_CONFIRMED: () => conflict('ALREADY_CONFIRMED', 'Cette fiche est déjà confirmée.'),
  CONFLICT: () => conflict('NOT_REVIEWED', "Relisez d'abord le récapitulatif de la fiche."),
  INCOMPLETE_REQUIREMENTS: () =>
    new AppError(422, 'INCOMPLETE_SHEET', 'La fiche est encore incomplète ou contradictoire.'),
  BUDGET_EXCEEDED: () =>
    new AppError(429, 'CHAT_LIMIT_REACHED', 'Limite de la conversation atteinte. Modifiez la fiche directement.'),
};

/**
 * Calls an AI service on behalf of the user, with their own token: the service asks
 * our /me/scope what they may see.
 */
export async function callAi(baseUrl, path, { token, method = 'GET', body, timeout = 15_000 }) {
  if (!baseUrl) throw new AppError(503, 'AI_NOT_CONFIGURED', "L'assistant IA n'est pas activé.");
  let response;
  let data;
  try {
    response = await fetch(baseUrl.replace(/\/$/, '') + path, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    data = await response.json();
  } catch (error) {
    console.error(`AI service, ${method} ${path}:`, response?.status ?? error.message);
    throw unavailable();
  }
  if (response.ok) return data;
  const known = KNOWN_ERRORS[data?.code];
  if (known) throw known();
  // Anything else is a fault between the two services, not something the user can fix.
  console.error(`AI service, ${method} ${path}:`, response.status, JSON.stringify(data).slice(0, 300));
  throw unavailable();
}
