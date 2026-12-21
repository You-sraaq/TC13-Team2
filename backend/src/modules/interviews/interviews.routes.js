import { Router } from 'express';
import { idParamSchema, reasonSchema } from '../../lib/schemas.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as availability from './availability.service.js';
import * as schemas from './interviews.schemas.js';
import * as service from './interviews.service.js';

const coordinator = requireRole('EVALUATION_COORDINATOR');
const evaluator = requireRole('EVALUATOR');
const withId = validate({ params: idParamSchema });
const withBody = (body) => validate({ params: idParamSchema, body });

/** Handler for an action on one interview, given its id and the validated body. */
const act = (action) => async (req, res) => {
  res.json({ data: await action(req.user, req.valid.params.id, req.valid.body) });
};

export const interviewRoutes = Router();
interviewRoutes.use(requireAuth);

interviewRoutes.get('/', validate({ query: schemas.listInterviewsSchema }), async (req, res) => {
  res.json(await service.listInterviews(req.user, req.valid.query));
});
interviewRoutes.get('/:id', withId, act(service.getInterview));

interviewRoutes.post(
  '/',
  coordinator,
  validate({ body: schemas.createInterviewSchema }),
  async (req, res) => {
    res.status(201).json({ data: await service.createInterview(req.user, req.valid.body) });
  },
);
interviewRoutes.patch(
  '/:id',
  coordinator,
  withBody(schemas.updateInterviewSchema),
  act(service.updateInterview),
);
interviewRoutes.post(
  '/:id/candidate-reply',
  coordinator,
  withBody(schemas.candidateReplySchema),
  act(service.recordCandidateReply),
);
interviewRoutes.post('/:id/candidate-notified', coordinator, withId, act(service.markCandidateNotified));
interviewRoutes.post(
  '/:id/reschedule',
  coordinator,
  withBody(schemas.rescheduleSchema),
  act(service.rescheduleInterview),
);
interviewRoutes.post('/:id/cancel', coordinator, withBody(reasonSchema), act(service.cancelInterview));

interviewRoutes.post(
  '/withdraw',
  evaluator,
  validate({ body: schemas.withdrawSchema }),
  async (req, res) => {
    res.json({ data: await service.withdraw(req.user, req.valid.body) });
  },
);
interviewRoutes.put(
  '/:id/evaluation',
  evaluator,
  withBody(schemas.evaluationSchema),
  act(service.saveEvaluation),
);
interviewRoutes.post('/:id/evaluation/submit', evaluator, withId, act(service.submitEvaluation));

export const availabilityRoutes = Router();
availabilityRoutes.use(requireAuth, evaluator);
availabilityRoutes.get('/', validate({ query: schemas.periodSchema }), async (req, res) => {
  res.json({ data: await availability.listAvailability(req.user, req.valid.query) });
});
availabilityRoutes.post('/', validate({ body: schemas.availabilitySchema }), async (req, res) => {
  res.status(201).json({ data: await availability.addAvailability(req.user, req.valid.body) });
});
availabilityRoutes.delete('/:id', withId, async (req, res) => {
  await availability.deleteAvailability(req.user, req.valid.params.id);
  res.status(204).end();
});

export const evaluatorRoutes = Router();
evaluatorRoutes.use(requireAuth, requireRole('EVALUATION_COORDINATOR', 'RECRUITER'));
evaluatorRoutes.get('/', validate({ query: schemas.evaluatorsSchema }), async (req, res) => {
  res.json({ data: await availability.listEvaluators(req.valid.query) });
});
evaluatorRoutes.get('/slots', validate({ query: schemas.commonSlotsSchema }), async (req, res) => {
  res.json({ data: await availability.findCommonSlots(req.valid.query) });
});
