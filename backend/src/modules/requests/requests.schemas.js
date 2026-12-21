import { RequestStatus, SkillLevel } from '@prisma/client';
import { z } from 'zod';

const text = (max) => z.string().trim().min(1).max(max);

const skillsSchema = z
  .array(z.strictObject({ name: text(120), level: z.enum(SkillLevel) }))
  .max(50)
  .refine(
    (skills) => new Set(skills.map((s) => s.name.toLowerCase())).size === skills.length,
    'Une compétence ne peut apparaître qu\'une seule fois.',
  );

// Only the title is needed to save a draft.
export const createRequestSchema = z.strictObject({
  title: text(150),
  justification: text(3000).nullish(),
  missions: z.array(text(500)).max(30).optional(),
  positions: z.number().int().min(1).max(500).nullish(),
  minExperienceYears: z.number().int().min(0).max(50).nullish(),
  desiredStartDate: z.iso.date().transform((d) => new Date(d)).nullish(),
  skills: skillsSchema.optional(),
});

/** Lists (missions, skills) are replaced as a whole when provided. */
export const updateRequestSchema = createRequestSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Aucune modification fournie.');

export const reasonSchema = z.strictObject({ reason: text(2000) });

const sortable = ['createdAt', 'updatedAt', 'submittedAt', 'desiredStartDate', 'title'];

export const listRequestsSchema = z.object({
  status: z.enum(RequestStatus).optional(),
  managerId: z.uuid().optional(),
  search: text(150).optional(),
  // Prefix with "-" for descending order.
  sort: z.enum(sortable.flatMap((field) => [field, `-${field}`])).default('-updatedAt'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
