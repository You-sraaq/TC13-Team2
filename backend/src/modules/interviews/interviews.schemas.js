import { InterviewStatus, InterviewType } from '@prisma/client';
import { z } from 'zod';
import { isNotEmpty, pageSchema, text } from '../../lib/schemas.js';

const date = z.iso.datetime({ offset: true }).transform((d) => new Date(d));
const futureDate = date.refine((d) => d > new Date(), 'La date est déjà passée.');
const uuidList = z
  .array(z.uuid())
  .min(1)
  .max(100)
  .transform((list) => [...new Set(list)]);
const duration = z.number().int().min(15).max(480);

const evaluators = z
  .array(z.strictObject({ evaluatorId: z.uuid(), criterionIds: uuidList }))
  .min(1)
  .max(10)
  .refine(
    (list) => new Set(list.map((e) => e.evaluatorId)).size === list.length,
    "Un évaluateur ne peut apparaître qu'une seule fois.",
  );

const details = {
  place: text(500),
  preparation: text(3000).nullish(),
  suggestedQuestions: z.array(text(500)).max(30).optional(),
};

export const createInterviewSchema = z.strictObject({
  applicationId: z.uuid(),
  type: z.enum(InterviewType),
  startsAt: futureDate,
  durationMinutes: duration,
  ...details,
  evaluators,
  // Books the slot even if the evaluators did not declare it as free.
  ignoreAvailability: z.boolean().default(false),
});

export const updateInterviewSchema = z
  .strictObject({ ...details, place: details.place.optional() })
  .refine(isNotEmpty, 'Aucune modification fournie.');

export const rescheduleSchema = z.strictObject({
  startsAt: futureDate,
  durationMinutes: duration.optional(),
  place: details.place.optional(),
  evaluators: evaluators.optional(),
  reason: text(2000),
  ignoreAvailability: z.boolean().default(false),
});

export const candidateReplySchema = z.strictObject({
  reply: z.enum(['CONFIRMED', 'RESCHEDULE']),
  note: text(1000).nullish(),
});

export const withdrawSchema = z.strictObject({ interviewIds: uuidList, reason: text(2000) });

export const listInterviewsSchema = z.object({
  requestId: z.uuid().optional(),
  applicationId: z.uuid().optional(),
  status: z.enum(InterviewStatus).optional(),
  from: date.optional(),
  to: date.optional(),
  // Interviews whose candidate still has to be told about the latest change.
  toNotify: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  ...pageSchema,
});

export const evaluationSchema = z.strictObject({
  comment: text(3000).nullish(),
  scores: z
    .array(
      z.strictObject({
        criterionId: z.uuid(),
        value: z.number().int().min(1).max(5),
        comment: text(2000),
      }),
    )
    .max(50)
    .refine(
      (list) => new Set(list.map((s) => s.criterionId)).size === list.length,
      "Un critère ne peut apparaître qu'une seule fois.",
    ),
});

export const availabilitySchema = z.strictObject({
  slots: z
    .array(
      z
        .strictObject({ startsAt: futureDate, endsAt: date })
        .refine((s) => s.endsAt > s.startsAt, 'La fin doit être après le début.')
        .refine((s) => s.endsAt - s.startsAt <= 86_400_000, 'Un créneau dure 24 heures au maximum.'),
    )
    .min(1)
    .max(60)
    .refine((slots) => {
      const sorted = [...slots].sort((a, b) => a.startsAt - b.startsAt);
      return sorted.every((s, i) => i === 0 || s.startsAt >= sorted[i - 1].endsAt);
    }, 'Des créneaux se chevauchent.'),
});

export const periodSchema = z.object({ from: date.optional(), to: date.optional() });

export const evaluatorsSchema = z.object({ skill: text(120).optional() });

export const commonSlotsSchema = z.object({
  // Comma separated.
  evaluatorIds: z
    .string()
    .transform((s) => [...new Set(s.split(',').filter(Boolean))])
    .pipe(z.array(z.uuid()).min(1).max(10)),
  applicationId: z.uuid().optional(),
  durationMinutes: z.coerce.number().int().min(15).max(480).default(60),
  from: date.optional(),
  to: date.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(20),
});
