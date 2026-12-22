import { Router } from 'express';
import { z } from 'zod';
import { idParamSchema, pageSchema } from '../../lib/schemas.js';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './notifications.service.js';

const router = Router();
router.use(requireAuth);

const listSchema = z.object({
  unread: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  ...pageSchema,
});

router.get('/', validate({ query: listSchema }), async (req, res) => {
  res.json(await service.listNotifications(req.user, req.valid.query));
});
router.post('/read-all', async (req, res) => {
  await service.markAllRead(req.user);
  res.status(204).end();
});
router.post('/:id/read', validate({ params: idParamSchema }), async (req, res) => {
  await service.markRead(req.user, req.valid.params.id);
  res.status(204).end();
});

export default router;
