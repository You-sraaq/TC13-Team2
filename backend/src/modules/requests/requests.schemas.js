import { RequestStatus } from '@prisma/client';
import { z } from 'zod';
import {
  isNotEmpty,
  isUniqueBy,
  pageSchema,
  skillsSchema,
  sortSchema,
  text,
} from '../../lib/schemas.js';

const locationsSchema = z
  .array(z.strictObject({ city: text(120), positions: z.number().int().min(1).max(500) }))
  .max(100)
  .refine(isUniqueBy('city'), "Une ville ne peut apparaître qu'une seule fois.");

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
  .refine(isNotEmpty, 'Aucune modification fournie.');

const sortable = ['createdAt', 'updatedAt', 'submittedAt', 'desiredStartDate', 'title'];

export const listRequestsSchema = z.object({
  status: z.enum(RequestStatus).optional(),
  managerId: z.uuid().optional(),
  search: text(150).optional(),
  sort: sortSchema(sortable, '-updatedAt'),
  ...pageSchema,
});
