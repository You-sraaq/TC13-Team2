import { Router } from 'express';
import { idParamSchema, reasonSchema } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { strategySchema } from './strategies.schemas.js';
import * as service from './strategies.service.js';

// Mounted on /requests/:id/strategy, behind its authentication.
const router = Router({ mergeParams: true });
const recruiter = requireRole('RECRUITER');
const drh = requireRole('DRH');
const withId = validate({ params: idParamSchema });

router.get('/', withId, async (req, res) => {
  res.json({ data: await service.getStrategy(req.user, req.valid.params.id) });
});
router.put('/', recruiter, validate({ params: idParamSchema, body: strategySchema }), async (req, res) => {
  res.json({ data: await service.saveStrategy(req.user, req.valid.params.id, req.valid.body) });
});
router.post('/submit', recruiter, withId, async (req, res) => {
  res.json({ data: await service.submitStrategy(req.user, req.valid.params.id) });
});
router.post('/approve', drh, withId, async (req, res) => {
  res.json({ data: await service.decideStrategy(req.user, req.valid.params.id, 'APPROVED') });
});
router.post('/return', drh, validate({ params: idParamSchema, body: reasonSchema }), async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: await service.decideStrategy(req.user, params.id, 'RETURNED', body.reason) });
});

export default router;
