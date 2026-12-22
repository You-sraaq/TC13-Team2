import { env } from '../../config/env.js';
import { callAi } from '../../lib/ai-client.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { findVisibleApplication, visibleApplications } from '../applications/applications.access.js';

const SEES_EVERYTHING = ['RECRUITER', 'DRH'];

/**
 * The AI service limits its search with /me/scope. If it is badly configured it searches every CV
 * instead, so an answer that quotes a candidate this user may not see is never shown.
 */
async function checkCitations(user, citations) {
  if (SEES_EVERYTHING.includes(user.role)) return;
  const ids = [...new Set(citations.map((c) => c.application_id))];
  const visible = ids.includes(null)
    ? 0
    : await prisma.application.count({ where: { AND: [{ id: { in: ids } }, visibleApplications(user)] } });
  if (visible === ids.length) return;
  console.error('AI search ignored the scope of the user. Set ALLOW_MOCK_SCOPE=false in the AI service.');
  throw new AppError(502, 'AI_SCOPE_IGNORED', "La recherche IA n'a pas respecté vos droits d'accès.");
}

export async function searchDocuments(user, { question, offerId, applicationId }) {
  if (applicationId) await findVisibleApplication(user, applicationId, { select: { id: true } });
  const result = await callAi(env.AGENTIC_URL, '/rag/query', {
    token: user.token,
    method: 'POST',
    body: { query: question, job_posting_id: offerId, application_id: applicationId },
    timeout: 120_000,
  });
  await checkCitations(user, result.citations);
  return {
    answer: result.answer,
    matchTier: result.match_tier,
    reasoning: result.reasoning,
    citations: result.citations.map((c) => ({
      documentId: c.document_id,
      applicationId: c.application_id,
      candidateName: c.candidate_name,
      section: c.section_type,
      page: c.page_number,
      quote: c.exact_quote,
    })),
  };
}
