import { z } from 'zod';
import { isNotEmpty, skillsSchema, text } from '../../lib/schemas.js';

/** Lists are replaced as a whole when provided. */
export const updateProfileSchema = z
  .strictObject({
    title: text(150).optional(),
    missions: z.array(text(500)).max(30).optional(),
    minExperienceYears: z.number().int().min(0).max(50).optional(),
    qualifications: z.array(text(300)).max(30).optional(),
    skills: skillsSchema.optional(),
  })
  .refine(isNotEmpty, 'Aucune modification fournie.');
