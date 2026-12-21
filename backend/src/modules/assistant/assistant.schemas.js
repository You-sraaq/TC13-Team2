import { z } from 'zod';
import { isNotEmpty, text } from '../../lib/schemas.js';

const list = z.array(text(500)).max(50);

export const messageSchema = z.strictObject({ message: text(4000) });

/** Fields of the chatbot's sheet that the manager can correct by hand. */
export const sheetSchema = z
  .strictObject({
    motif: z.enum(['depart', 'creation', 'hausse_activite']),
    motifDetail: text(1000).nullable(),
    title: text(150),
    headcount: z.number().int().min(1).max(200),
    department: text(120),
    missions: list,
    requiredSkills: list,
    desirableSkills: list,
    acquirableSkills: list,
    unclearSkills: list,
    experienceMinYears: z.number().int().min(0).max(40).nullable(),
    experienceFlexible: z.boolean().nullable(),
    experienceLevelLabel: text(120).nullable(),
    education: text(300).nullable(),
    tools: list,
    languages: list,
    locations: list,
    locationDistribution: z.record(text(120), z.number().int().min(1).max(200)).nullable(),
    workMode: z.enum(['onsite', 'hybrid', 'remote']),
    contractType: text(120).nullable(),
    targetStartDate: text(120).nullable(),
    notes: text(2000).nullable(),
  })
  .partial()
  .refine(isNotEmpty, 'Aucune modification fournie.');

export const searchSchema = z.strictObject({
  question: z.string().trim().min(2).max(1000),
  offerId: z.uuid().optional(),
  applicationId: z.uuid().optional(),
});
