import { SkillLevel } from '@prisma/client';
import { z } from 'zod';

export const text = (max) => z.string().trim().min(1).max(max);

export const isUniqueBy = (key) => (items) =>
  new Set(items.map((item) => item[key].toLowerCase())).size === items.length;

export const isNotEmpty = (data) => Object.keys(data).length > 0;

export const idParamSchema = z.object({ id: z.uuid() });

export const reasonSchema = z.strictObject({ reason: text(2000) });

export const skillsSchema = z
  .array(z.strictObject({ name: text(120), level: z.enum(SkillLevel) }))
  .max(50)
  .refine(isUniqueBy('name'), "Une compétence ne peut apparaître qu'une seule fois.");

export const pageSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

/** Accepts each field name, or the name prefixed with "-" for descending order. */
export const sortSchema = (fields, byDefault) =>
  z.enum(fields.flatMap((field) => [field, `-${field}`])).default(byDefault);
