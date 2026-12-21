import { Role } from '@prisma/client';
import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
const name = z.string().trim().min(1).max(80);
// bcrypt ignores everything after 72 bytes.
const password = z
  .string()
  .min(8)
  .refine((p) => Buffer.byteLength(p) <= 72, 'Le mot de passe est trop long.');

export const createUserSchema = z.strictObject({
  email: emailSchema,
  password,
  firstName: name,
  lastName: name,
  role: z.enum(Role),
  department: z.string().trim().min(1).max(120).nullish(),
  // What an evaluator is competent to assess.
  skills: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
});

export const updateUserSchema = createUserSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((data) => Object.keys(data).length > 0, 'Aucune modification fournie.');

export const listUsersSchema = z.object({
  role: z.enum(Role).optional(),
  isActive: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  search: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
