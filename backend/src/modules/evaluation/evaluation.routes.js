import { Router } from 'express';
import { idParamSchema } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { complementaryRoundSchema, gridSchema, summarySchema } from './evaluation.schemas.js';
import { getGrid, saveGrid } from './grid.service.js';
import * as rounds from './rounds.service.js';

// Mounted on /requests/:id, behind its authentication.
const router = Router({ mergeParams: true });
const recruiter = requireRole('RECRUITER');
const withId = validate({ params: idParamSchema });
const withBody = (body) => validate({ params: idParamSchema, body });
const act = (action) => async (req, res) => {
  res.json({ data: await action(req.user, req.valid.params.id, req.valid.body) });
};

router.get('/grid', withId, act(getGrid));
router.put('/grid', requireRole('MANAGER'), withBody(gridSchema), act(saveGrid));

router.get('/rounds', requireRole('RECRUITER', 'DRH', 'MANAGER'), withId, act(rounds.listRounds));
router.post(
  '/rounds',
  requireRole('DRH', 'MANAGER'),
  withBody(complementaryRoundSchema),
  async (req, res) => {
    const round = await rounds.openComplementaryRound(req.user, req.valid.params.id, req.valid.body);
    res.status(201).json({ data: round });
  },
);
router.put('/summary', recruiter, withBody(summarySchema), act(rounds.saveSummary));
router.post('/summary/submit', recruiter, withId, act(rounds.submitSummary));

export default router;
