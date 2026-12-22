import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParamSchema, reasonSchema } from '../../lib/schemas.js';
import { closingRoutes } from '../decisions/decisions.routes.js';
import evaluationRoutes from '../evaluation/evaluation.routes.js';
import { requestOfferRoutes } from '../offers/offers.routes.js';
import profileRoutes from '../profiles/profiles.routes.js';
import strategyRoutes from '../strategies/strategies.routes.js';
import {
  createRequestSchema,
  listRequestsSchema,
  updateRequestSchema,
} from './requests.schemas.js';
import * as service from './requests.service.js';

const router = Router();
const manager = requireRole('MANAGER');
const drh = requireRole('DRH');
const withId = validate({ params: idParamSchema });
const withReason = validate({ params: idParamSchema, body: reasonSchema });

router.use(requireAuth, requireRole('MANAGER', 'DRH', 'RECRUITER', 'EVALUATION_COORDINATOR'));

router.get('/', validate({ query: listRequestsSchema }), async (req, res) => {
  res.json(await service.listRequests(req.user, req.valid.query));
});
router.get('/:id', withId, async (req, res) => {
  res.json({ data: await service.getRequest(req.user, req.valid.params.id) });
});
router.get('/:id/history', withId, async (req, res) => {
  res.json({ data: await service.getRequestHistory(req.user, req.valid.params.id) });
});

router.post('/', manager, validate({ body: createRequestSchema }), async (req, res) => {
  res.status(201).json({ data: await service.createRequest(req.user, req.valid.body) });
});
router.patch(
  '/:id',
  manager,
  validate({ params: idParamSchema, body: updateRequestSchema }),
  async (req, res) => {
    res.json({ data: await service.updateRequest(req.user, req.valid.params.id, req.valid.body) });
  },
);
router.delete('/:id', manager, withId, async (req, res) => {
  await service.deleteDraft(req.user, req.valid.params.id);
  res.status(204).end();
});
router.post('/:id/submit', manager, withId, async (req, res) => {
  res.json({ data: await service.submitRequest(req.user, req.valid.params.id) });
});

router.post('/:id/approve', drh, withId, async (req, res) => {
  res.json({ data: await service.decideRequest(req.user, req.valid.params.id, 'APPROVED') });
});
router.post('/:id/return', drh, withReason, async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: await service.decideRequest(req.user, params.id, 'RETURNED', body.reason) });
});
router.post('/:id/refuse', drh, withReason, async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: await service.decideRequest(req.user, params.id, 'REFUSED', body.reason) });
});

router.use('/:id/profile', profileRoutes);
router.use('/:id/strategy', requireRole('MANAGER', 'DRH', 'RECRUITER'), strategyRoutes);
router.use('/:id/offer', requestOfferRoutes);
router.use('/:id', evaluationRoutes);
router.use('/:id', closingRoutes);

export default router;
