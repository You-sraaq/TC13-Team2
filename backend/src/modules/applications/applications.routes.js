import { Router } from 'express';
import { indexInBackground } from '../../lib/agentic.js';
import { idParamSchema } from '../../lib/schemas.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { uploadDocuments } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { decisionRoutes } from '../decisions/decisions.routes.js';
import {
  createApplicationSchema,
  listApplicationsSchema,
  updateCandidateSchema,
} from './applications.schemas.js';
import * as service from './applications.service.js';
import {
  answerOpinionSchema,
  askOpinionSchema,
  preselectionSchema,
  suggestionsSchema,
} from './preselection.schemas.js';
import * as preselection from './preselection.service.js';

const recruiter = requireRole('RECRUITER');
const manager = requireRole('MANAGER');
const staff = requireRole('RECRUITER', 'DRH', 'MANAGER', 'EVALUATION_COORDINATOR');
const withId = validate({ params: idParamSchema });
const withBody = (body) => validate({ params: idParamSchema, body });

const indexLater = (application) =>
  void indexInBackground(application.documents.filter((d) => !d.indexedAt).map((d) => d.id));

// Mounted on /offers/:id, behind its authentication.
export const offerApplicationRoutes = Router({ mergeParams: true });
offerApplicationRoutes.get(
  '/applications',
  staff,
  validate({ params: idParamSchema, query: listApplicationsSchema }),
  async (req, res) => {
    res.json(await service.listApplications(req.user, req.valid.params.id, req.valid.query));
  },
);
offerApplicationRoutes.post(
  '/applications',
  recruiter,
  uploadDocuments,
  withBody(createApplicationSchema),
  async (req, res) => {
    const { params, body } = req.valid;
    const application = await service.createApplication(req.user, params.id, body, req.uploads);
    res.status(201).json({ data: application });
    indexLater(application);
  },
);
offerApplicationRoutes.post('/preselection', recruiter, withBody(preselectionSchema), async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: await preselection.decidePreselection(req.user, params.id, body) });
});
offerApplicationRoutes.post('/suggestions', recruiter, withBody(suggestionsSchema), async (req, res) => {
  res.json({ data: await preselection.saveSuggestions(req.valid.params.id, req.valid.body) });
});

export const applicationRoutes = Router();
applicationRoutes.use(requireAuth);
applicationRoutes.get('/:id', withId, async (req, res) => {
  res.json({ data: await service.getApplication(req.user, req.valid.params.id) });
});
applicationRoutes.get('/:id/history', requireRole('RECRUITER', 'DRH'), withId, async (req, res) => {
  res.json({ data: await service.getApplicationHistory(req.user, req.valid.params.id) });
});
applicationRoutes.post('/:id/documents', recruiter, uploadDocuments, withId, async (req, res) => {
  const application = await service.addDocuments(req.user, req.valid.params.id, req.uploads);
  res.json({ data: application });
  indexLater(application);
});
applicationRoutes.post('/:id/manager-opinion', recruiter, withBody(askOpinionSchema), async (req, res) => {
  const { params, body } = req.valid;
  res.status(201).json({ data: await preselection.askManagerOpinion(req.user, params.id, body) });
});
applicationRoutes.put('/:id/manager-opinion', manager, withBody(answerOpinionSchema), async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: await preselection.answerManagerOpinion(req.user, params.id, body) });
});
applicationRoutes.use('/:id', decisionRoutes);

export const candidateRoutes = Router();
candidateRoutes.use(requireAuth);
candidateRoutes.get('/:id', requireRole('RECRUITER', 'DRH'), withId, async (req, res) => {
  res.json({ data: await service.getCandidate(req.valid.params.id) });
});
candidateRoutes.patch('/:id', recruiter, withBody(updateCandidateSchema), async (req, res) => {
  res.json({ data: await service.updateCandidate(req.valid.params.id, req.valid.body) });
});
