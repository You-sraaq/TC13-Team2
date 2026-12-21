import { RequestStatus, SkillLevel } from '@prisma/client';
import { z } from 'zod';

const text = (max) => z.string().trim().min(1).max(max);

const isUniqueBy = (key) => (items) =>
  new Set(items.map((item) => item[key].toLowerCase())).size === items.length;

const locationsSchema = z
  .array(z.strictObject({ city: text(120), positions: z.number().int().min(1).max(500) }))
  .max(100)
  .refine(isUniqueBy('city'), "Une ville ne peut apparaître qu'une seule fois.");

const skillsSchema = z
  .array(z.strictObject({ name: text(120), level: z.enum(SkillLevel) }))
  .max(50)
  .refine(isUniqueBy('name'), "Une compétence ne peut apparaître qu'une seule fois.");

// Only the title is needed to save a draft.
export const createRequestSchema = z.strictObject({
  title: text(150),
  justification: text(3000).nullish(),
  missions: z.array(text(500)).max(30).optional(),
  locations: locationsSchema.optional(),
  minExperienceYears: z.number().int().min(0).max(50).nullish(),
  desiredStartDate: z.iso.date().transform((d) => new Date(d)).nullish(),
  skills: skillsSchema.optional(),
});

/** Lists (missions, locations, skills) are replaced as a whole when provided. */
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
