import { ApplicationStatus, SuggestionStage, SuggestionVerdict } from '@prisma/client';
import { z } from 'zod';
import { isNotEmpty, pageSchema, sortSchema, text } from '../../lib/schemas.js';
import { emailSchema } from '../users/users.schemas.js';

// Empty form fields count as absent.
const optional = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema.nullish());
const phone = z.string().trim().regex(/^[+\d][\d\s().-]{5,24}$/, 'Numéro de téléphone invalide.');

/** Either an existing candidate, or the details of a new one. */
export const createApplicationSchema = z.union([
  z.strictObject({ candidateId: z.uuid() }),
  z.strictObject({
    firstName: text(80),
    lastName: text(80),
    email: optional(emailSchema),
    phone: optional(phone),
  }),
]);

export const updateCandidateSchema = z
  .strictObject({
    firstName: text(80).optional(),
    lastName: text(80).optional(),
    email: emailSchema.nullish(),
    phone: phone.nullish(),
  })
  .refine(isNotEmpty, 'Aucune modification fournie.');

export const listApplicationsSchema = z.object({
  status: z.enum(ApplicationStatus).optional(),
  // Looks for the words in the documents, and for the names of candidates.
  search: text(100).optional(),
  // Suggestions of the AI agents.
  stage: z.enum(SuggestionStage).optional(),
  verdict: z.enum(SuggestionVerdict).optional(),
  sort: sortSchema(['receivedAt', 'lastName'], '-receivedAt'),
  ...pageSchema,
});
