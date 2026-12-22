import { FinalVerdict } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { indexInBackground } from '../../lib/agentic.js';
import { prisma } from '../../lib/prisma.js';
import { idParamSchema, text } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './decisions.service.js';

const opinionSchema = z.strictObject({ verdict: z.enum(FinalVerdict), comment: text(2000) });
const mediationSchema = z.strictObject({ verdict: z.enum(['ACCEPT', 'REFUSE']), arguments: text(5000) });
const decisionSchema = z.strictObject({
  decision: z.enum(['ACCEPTED', 'REFUSED']),
  locationId: z.uuid().nullish(),
  reason: text(2000),
});
const closeSchema = z.strictObject({ reason: text(2000).nullish() });

const drh = requireRole('DRH');
const deciders = requireRole('DRH', 'MANAGER');
const withId = validate({ params: idParamSchema });
const withBody = (body) => validate({ params: idParamSchema, body });
const act = (action) => async (req, res) => {
  res.json({ data: await action(req.user, req.valid.params.id, req.valid.body) });
};

// Mounted on /applications/:id, behind its authentication.
export const decisionRoutes = Router({ mergeParams: true });
decisionRoutes.get('/decision', requireRole('DRH', 'MANAGER', 'RECRUITER'), withId, act(service.getDecision));
decisionRoutes.put('/final-opinion', deciders, withBody(opinionSchema), act(service.giveOpinion));
decisionRoutes.put('/mediation', deciders, withBody(mediationSchema), act(service.saveMediation));
decisionRoutes.post('/decision', drh, withBody(decisionSchema), act(service.recordDecision));

// Mounted on /requests/:id, behind its authentication.
export const closingRoutes = Router({ mergeParams: true });
closingRoutes.post('/close', drh, withBody(closeSchema), async (req, res) => {
  const { id } = req.valid.params;
  res.json({ data: await service.closeRecruitment(req.user, id, req.valid.body) });
  // Tells the AI service that these documents are archived.
  const documents = await prisma.document.findMany({
    where: { application: { offer: { requestId: id } }, indexedAt: { not: null } },
    select: { id: true },
  });
  void indexInBackground(documents.map((d) => d.id));
});
