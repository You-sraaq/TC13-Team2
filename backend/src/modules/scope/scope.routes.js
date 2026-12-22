import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { visibleApplications } from '../applications/applications.access.js';

// Role names used by the AI service.
const AI_ROLES = {
  RECRUITER: 'internal_recruiter',
  EVALUATION_COORDINATOR: 'internal_evaluator',
  EVALUATOR: 'operational_assessor',
  DRH: 'hr_director',
  MANAGER: 'manager',
};
const SEES_EVERYTHING = ['RECRUITER', 'DRH'];

/**
 * What the AI service may search on behalf of the user. Its format is set by their code
 * (CallerScope), hence snake_case and no `data` wrapper. A null list means no restriction.
 */
export async function buildScope(user) {
  const scope = { user_id: user.id, role: AI_ROLES[user.role], allowed_doc_types: ['cv', 'cover_letter'] };
  if (SEES_EVERYTHING.includes(user.role)) {
    return { ...scope, allowed_job_posting_ids: null, allowed_application_ids: null };
  }
  const applications = await prisma.application.findMany({
    where: visibleApplications(user),
    select: { id: true, offerId: true },
  });
  return {
    ...scope,
    allowed_job_posting_ids: [...new Set(applications.map((a) => a.offerId))],
    allowed_application_ids: applications.map((a) => a.id),
  };
}

const router = Router();
router.get('/scope', requireAuth, async (req, res) => {
  res.json(await buildScope(req.user));
});

export default router;
