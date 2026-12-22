import { OpinionVerdict, SuggestionStage, SuggestionVerdict } from '@prisma/client';
import { z } from 'zod';
import { text } from '../../lib/schemas.js';

const ids = z
  .array(z.uuid())
  .min(1)
  .max(500)
  .transform((list) => [...new Set(list)]);

export const preselectionSchema = z.strictObject({
  applicationIds: ids,
  decision: z.enum(['PRESELECTED', 'REFUSED']),
  reason: text(2000),
});

export const suggestionsSchema = z.strictObject({
  stage: z.enum(SuggestionStage),
  suggestions: z
    .array(
      z.strictObject({
        applicationId: z.uuid(),
        verdict: z.enum(SuggestionVerdict),
        score: z.number().int().min(0).max(100),
        reasons: text(3000),
        quotes: z
          .array(z.strictObject({ page: z.number().int().min(1).optional(), quote: text(1000) }))
          .max(20)
          .default([]),
      }),
    )
    .min(1)
    .max(100)
    .refine(
      (list) => new Set(list.map((s) => s.applicationId)).size === list.length,
      "Une candidature ne peut apparaître qu'une seule fois.",
    ),
});

export const askOpinionSchema = z.strictObject({ question: text(1000) });

export const answerOpinionSchema = z.strictObject({
  verdict: z.enum(OpinionVerdict),
  comment: text(2000),
});
