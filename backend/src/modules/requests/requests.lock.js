import { conflict, notFound } from '../../lib/errors.js';
import { REQUEST_NOT_FOUND } from './requests.access.js';

/**
 * Takes the lock of a recruitment until the end of the transaction, and refuses any change once
 * it is closed. From the applications to the final decision, every write starts here: two users
 * acting on the same recruitment are therefore handled one after the other.
 */
export async function lockRecruitment(tx, requestId) {
  const [row] = await tx.$queryRaw`
    SELECT "closedAt" FROM "RecruitmentRequest" WHERE id = ${requestId}::uuid FOR UPDATE`;
  if (!row) throw notFound(REQUEST_NOT_FOUND);
  if (row.closedAt) throw conflict('RECRUITMENT_CLOSED', 'Ce recrutement est clôturé.');
}
