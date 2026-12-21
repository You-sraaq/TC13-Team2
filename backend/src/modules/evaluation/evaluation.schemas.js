import { ComplementaryReason, FinalVerdict, SkillLevel } from '@prisma/client';
import { z } from 'zod';
import { isUniqueBy, text } from '../../lib/schemas.js';

const uuidList = z
  .array(z.uuid())
  .min(1)
  .max(200)
  .transform((list) => [...new Set(list)]);

export const gridSchema = z.strictObject({
  criteria: z
    .array(
      z.strictObject({
        name: text(150),
        description: text(1000).nullish(),
        level: z.enum(SkillLevel),
        weight: z.number().int().min(1).max(5),
      }),
    )
    .min(1)
    .max(30)
    .refine(isUniqueBy('name'), "Un critère ne peut apparaître qu'une seule fois."),
});

export const summarySchema = z.strictObject({
  summary: text(5000),
  candidates: z
    .array(
      z.strictObject({
        applicationId: z.uuid(),
        recommendation: z.enum(FinalVerdict),
        comment: text(2000),
      }),
    )
    .max(200)
    .default([]),
});

export const complementaryRoundSchema = z.strictObject({
  reason: z.enum(ComplementaryReason),
  note: text(2000),
  applicationIds: uuidList,
  // All the criteria of the grid when absent.
  criterionIds: uuidList.optional(),
});
