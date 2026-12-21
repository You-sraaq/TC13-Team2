import { notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

export const REQUEST_NOT_FOUND = 'Demande introuvable.';

/**
 * Which requests each role may see. The profile, strategy and offer follow the same rule.
 * Anything outside this filter answers 404.
 */
export function visibleTo(user) {
  switch (user.role) {
    case 'MANAGER':
      return { managerId: user.id };
    case 'DRH':
      return { status: { not: 'DRAFT' } };
    case 'RECRUITER':
    case 'EVALUATION_COORDINATOR':
      return { status: 'APPROVED' };
    default:
      return { id: { in: [] } };
  }
}

export async function findVisibleRequest(user, id, query, client = prisma) {
  const request = await client.recruitmentRequest.findFirst({
    where: { AND: [{ id }, visibleTo(user)] },
    ...query,
  });
  if (!request) throw notFound(REQUEST_NOT_FOUND);
  return request;
}
