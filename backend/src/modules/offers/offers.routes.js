import { Router } from 'express';
import { idParamSchema } from '../../lib/schemas.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { offerApplicationRoutes } from '../applications/applications.routes.js';
import { listOffersSchema, offerSchema } from './offers.schemas.js';
import * as service from './offers.service.js';

const recruiter = requireRole('RECRUITER');
const withId = validate({ params: idParamSchema });

// Mounted on /requests/:id/offer, behind its authentication.
export const requestOfferRoutes = Router({ mergeParams: true });
requestOfferRoutes.put(
  '/',
  recruiter,
  validate({ params: idParamSchema, body: offerSchema }),
  async (req, res) => {
    res.json({ data: await service.saveOffer(req.user, req.valid.params.id, req.valid.body) });
  },
);

const router = Router();
router.use(requireAuth, requireRole('MANAGER', 'DRH', 'RECRUITER', 'EVALUATION_COORDINATOR'));

router.get('/', validate({ query: listOffersSchema }), async (req, res) => {
  res.json(await service.listOffers(req.user, req.valid.query));
});
router.get('/:id', withId, async (req, res) => {
  res.json({ data: await service.getOffer(req.user, req.valid.params.id) });
});
router.post('/:id/publish', recruiter, withId, async (req, res) => {
  res.json({ data: await service.publishOffer(req.user, req.valid.params.id) });
});
router.post('/:id/close', recruiter, withId, async (req, res) => {
  res.json({ data: await service.closeOffer(req.user, req.valid.params.id) });
});

router.use('/:id', offerApplicationRoutes);

export default router;
