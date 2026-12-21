import { notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

export const APPLICATION_NOT_FOUND = 'Candidature introuvable.';

/** Which applications, and therefore which documents, each user may see. */
export function visibleApplications(user) {
  // Preselected now or evaluated at some point, even if refused since.
  const inEvaluation = [{ status: { in: ['PRESELECTED', 'ACCEPTED'] } }, { rounds: { some: {} } }];
  switch (user.role) {
    case 'RECRUITER':
    case 'DRH':
      return {};
    case 'MANAGER':
      return {
        offer: { request: { managerId: user.id } },
        OR: [...inEvaluation, { managerOpinion: { isNot: null } }],
      };
    case 'EVALUATION_COORDINATOR':
      return { OR: inEvaluation };
    case 'EVALUATOR':
      // Access ends when the evaluator withdraws or the recruitment closes.
      return {
        offer: { request: { closedAt: null } },
        interviews: {
          some: {
            status: { not: 'CANCELLED' },
            assignments: { some: { evaluatorId: user.id, withdrawnAt: null } },
          },
        },
      };
    default:
      return { id: { in: [] } };
  }
}

export async function findVisibleApplication(user, id, query, client = prisma) {
  const application = await client.application.findFirst({
    where: { AND: [{ id }, visibleApplications(user)] },
    ...query,
  });
  if (!application) throw notFound(APPLICATION_NOT_FOUND);
  return application;
}
