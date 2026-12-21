import { Router } from 'express';
import { idParamSchema } from '../../lib/schemas.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { createUserSchema, listUsersSchema, updateUserSchema } from './users.schemas.js';
import { createUser, listUsers, updateUser } from './users.service.js';

const router = Router();
router.use(requireAuth, requireRole('DRH'));

router.get('/', validate({ query: listUsersSchema }), async (req, res) => {
  res.json(await listUsers(req.valid.query));
});

router.post('/', validate({ body: createUserSchema }), async (req, res) => {
  res.status(201).json({ data: await createUser(req.valid.body) });
});

router.patch('/:id', validate({ params: idParamSchema, body: updateUserSchema }), async (req, res) => {
  res.json({ data: await updateUser(req.user, req.valid.params.id, req.valid.body) });
});

export default router;
