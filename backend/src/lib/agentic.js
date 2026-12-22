import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import { filePath } from './storage.js';

// The AI service only knows these two types.
const DOC_TYPES = { CV: 'cv', COVER_LETTER: 'cover_letter' };

const sharedPath = (key) =>
  env.AGENTIC_UPLOAD_DIR ? `${env.AGENTIC_UPLOAD_DIR.replace(/[\\/]$/, '')}/${key}` : filePath(key);

/** Sends one document to the AI service. Returns false when there is nothing to send. */
export async function indexDocument(documentId) {
  if (!env.AGENTIC_URL) return false;
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      application: { include: { candidate: true, offer: { include: { request: true } } } },
    },
  });
  if (!document || !DOC_TYPES[document.type]) return false;
  const { application } = document;
  const response = await fetch(`${env.AGENTIC_URL.replace(/\/$/, '')}/ingest/document`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      document_id: document.id,
      doc_type: DOC_TYPES[document.type],
      job_posting_id: application.offerId,
      jd_version_id: application.offer.profileId,
      application_id: application.id,
      candidate_name: `${application.candidate.firstName} ${application.candidate.lastName}`,
      file_path: sharedPath(document.storageKey),
      is_archived: Boolean(application.offer.request.closedAt),
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`AI service answered ${response.status}`);
  await prisma.document.updateMany({ where: { id: documentId }, data: { indexedAt: new Date() } });
  return true;
}

/** Runs after the response, one by one. A failure never blocks the user: it can be sent again. */
export async function indexInBackground(documentIds) {
  for (const id of documentIds) {
    try {
      await indexDocument(id);
    } catch (error) {
      console.error(`Document ${id} not indexed:`, error.message);
    }
  }
}
