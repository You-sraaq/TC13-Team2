import { Router } from 'express';
import { indexDocument } from '../../lib/agentic.js';
import { AppError, notFound } from '../../lib/errors.js';
import { PAGE_SEPARATOR } from '../../lib/pdf.js';
import { prisma } from '../../lib/prisma.js';
import { idParamSchema } from '../../lib/schemas.js';
import { filePath } from '../../lib/storage.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { visibleApplications } from '../applications/applications.access.js';
import { recordAudit } from '../audit/audit.service.js';

const router = Router();
router.use(requireAuth);
const withId = validate({ params: idParamSchema });

/** Finds a document the user may see, and records that they opened it. */
async function openDocument(user, id) {
  const document = await prisma.document.findFirst({
    where: { id, application: visibleApplications(user) },
    include: { application: { select: { status: true, offer: { select: { requestId: true } } } } },
  });
  if (!document) throw notFound('Document introuvable.');
  await recordAudit(prisma, {
    entityType: 'DOCUMENT',
    entityId: id,
    action: 'VIEWED',
    status: document.application.status,
    actorId: user.id,
    requestId: document.application.offer.requestId,
  });
  return document;
}

router.get('/:id/file', withId, async (req, res, next) => {
  const document = await openDocument(req.user, req.valid.params.id);
  const name = encodeURIComponent(document.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  res.sendFile(
    filePath(document.storageKey),
    {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename*=UTF-8''${name}`,
        'Cache-Control': 'private, no-store',
      },
    },
    (error) => {
      if (!error || res.headersSent) return;
      next(error.code === 'ENOENT' ? notFound("Le fichier n'est pas sur ce serveur.") : error);
    },
  );
});

router.get('/:id/text', withId, async (req, res) => {
  const { id, type, applicationId, isReadable, text } = await openDocument(req.user, req.valid.params.id);
  res.json({ data: { id, type, applicationId, isReadable, pages: text ? text.split(PAGE_SEPARATOR) : [] } });
});

router.post('/:id/index', requireRole('RECRUITER'), withId, async (req, res) => {
  const { id } = req.valid.params;
  if (!(await prisma.document.findUnique({ where: { id }, select: { id: true } }))) {
    throw notFound('Document introuvable.');
  }
  try {
    res.json({ data: { indexed: await indexDocument(id) } });
  } catch (error) {
    console.error(`Document ${id} not indexed:`, error.message);
    throw new AppError(502, 'AI_SERVICE_UNAVAILABLE', "Le service d'IA n'a pas pu traiter le document.");
  }
});

export default router;
