import { Router } from 'express';
import { idParamSchema } from '../../lib/schemas.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { messageSchema, searchSchema, sheetSchema } from './assistant.schemas.js';
import * as service from './assistant.service.js';
import { searchDocuments } from './search.service.js';

const router = Router();
router.use(requireAuth);

/** The user with their token, which the AI services need to check their rights. */
const caller = (req) => ({ ...req.user, token: req.token });
const withId = validate({ params: idParamSchema });
const withBody = (body) => validate({ params: idParamSchema, body });
const act = (action) => async (req, res) => {
  res.json({ data: await action(caller(req), req.valid.params.id, req.valid.body) });
};

// Chatbot that helps a manager write a recruitment request.
const sessions = Router();
sessions.use(requireRole('MANAGER'));
sessions.get('/', async (req, res) => {
  res.json({ data: await service.listSessions(caller(req)) });
});
sessions.post('/', async (req, res) => {
  res.status(201).json({ data: await service.startSession(caller(req)) });
});
sessions.get('/:id', withId, act(service.getSession));
sessions.patch('/:id', withBody(sheetSchema), act(service.updateSheet));
sessions.get('/:id/messages', withId, act(service.listMessages));
sessions.post('/:id/messages', withBody(messageSchema), act(service.sendMessage));
sessions.post('/:id/confirm', withId, act(service.confirmSheet));
router.use('/sessions', sessions);

// Questions about CVs, answered with quotes.
router.post(
  '/search',
  requireRole('RECRUITER', 'DRH', 'MANAGER', 'EVALUATOR'),
  validate({ body: searchSchema }),
  async (req, res) => {
    res.json({ data: await searchDocuments(caller(req), req.valid.body) });
  },
);

export default router;
