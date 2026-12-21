import { Router } from 'express';
import { idParamSchema, reasonSchema } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { updateProfileSchema } from './profiles.schemas.js';
import * as service from './profiles.service.js';

// Mounted on /requests/:id/profile, behind its authentication.
const router = Router({ mergeParams: true });
const recruiter = requireRole('RECRUITER');
const drh = requireRole('DRH');
const withId = validate({ params: idParamSchema });

router.get('/', withId, async (req, res) => {
  res.json({ data: await service.getProfile(req.user, req.valid.params.id) });
});
router.get('/versions', withId, async (req, res) => {
  res.json({ data: await service.listVersions(req.user, req.valid.params.id) });
});

router.patch(
  '/',
  recruiter,
  validate({ params: idParamSchema, body: updateProfileSchema }),
  async (req, res) => {
    res.json({ data: await service.updateProfile(req.user, req.valid.params.id, req.valid.body) });
  },
);
router.post('/submit', recruiter, withId, async (req, res) => {
  res.json({ data: await service.submitProfile(req.user, req.valid.params.id) });
});
router.post('/new-version', recruiter, withId, async (req, res) => {
  res.status(201).json({ data: await service.createNewVersion(req.user, req.valid.params.id) });
});

router.post('/approve', drh, withId, async (req, res) => {
  res.json({ data: await service.decideProfile(req.user, req.valid.params.id, 'APPROVED') });
});
router.post('/return', drh, validate({ params: idParamSchema, body: reasonSchema }), async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: await service.decideProfile(req.user, params.id, 'RETURNED', body.reason) });
});

export default router;
