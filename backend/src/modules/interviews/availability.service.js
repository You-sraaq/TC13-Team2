import { AppError, conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

const STEP_MS = 15 * 60_000;
export const BOOKED = ['PROPOSED', 'CONFIRMED', 'COMPLETED'];

export const listAvailability = (user, { from, to }) =>
  prisma.availability.findMany({
    where: { evaluatorId: user.id, endsAt: { gt: from ?? new Date() }, startsAt: { lt: to } },
    omit: { evaluatorId: true },
    orderBy: { startsAt: 'asc' },
  });

export function addAvailability(user, { slots }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const overlap = await tx.availability.findFirst({
      where: {
        evaluatorId: user.id,
        OR: slots.map((s) => ({ startsAt: { lt: s.endsAt }, endsAt: { gt: s.startsAt } })),
      },
    });
    if (overlap) throw conflict('SLOT_OVERLAP', 'Un de ces créneaux chevauche une disponibilité existante.');
    await tx.availability.createMany({ data: slots.map((slot) => ({ ...slot, evaluatorId: user.id })) });
    return tx.availability.findMany({
      where: { evaluatorId: user.id, endsAt: { gt: new Date() } },
      omit: { evaluatorId: true },
      orderBy: { startsAt: 'asc' },
    });
  });
}

export async function deleteAvailability(user, id) {
  const { count } = await prisma.availability.deleteMany({ where: { id, evaluatorId: user.id } });
  if (!count) throw notFound('Disponibilité introuvable.');
}

/** Joins slots that touch each other: 9-10 and 10-11 allow an interview from 9:30 to 10:30. */
export function mergeSlots(slots) {
  const merged = [];
  for (const { startsAt, endsAt } of [...slots].sort((a, b) => a.startsAt - b.startsAt)) {
    const last = merged.at(-1);
    if (last && startsAt <= last.endsAt) last.endsAt = endsAt > last.endsAt ? endsAt : last.endsAt;
    else merged.push({ startsAt, endsAt });
  }
  return merged;
}

export async function listEvaluators({ skill }) {
  const now = new Date();
  const evaluators = await prisma.user.findMany({
    where: { role: 'EVALUATOR', isActive: true },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      department: true,
      skills: true,
      availabilities: {
        where: { endsAt: { gt: now } },
        select: { startsAt: true, endsAt: true },
        orderBy: { startsAt: 'asc' },
      },
      assignments: {
        where: { withdrawnAt: null, interview: { status: { in: BOOKED }, endsAt: { gt: now } } },
        select: { interview: { select: { startsAt: true, endsAt: true } } },
      },
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  });
  const wanted = skill?.toLowerCase();
  return evaluators
    .filter((e) => !wanted || e.skills.some((s) => s.toLowerCase().includes(wanted)))
    .map(({ assignments, ...evaluator }) => ({ ...evaluator, booked: assignments.map((a) => a.interview) }));
}

/** Start times at which every evaluator, and the candidate if given, is free. */
export async function findCommonSlots({ evaluatorIds, applicationId, durationMinutes, from, to, limit }) {
  const start = new Date(Math.max(from ?? 0, Date.now()));
  const end = to ?? new Date(start.getTime() + 30 * 86_400_000);
  if (end <= start) throw new AppError(400, 'VALIDATION_ERROR', 'La période demandée est passée.');
  const evaluators = await prisma.user.findMany({
    where: { id: { in: evaluatorIds }, role: 'EVALUATOR', isActive: true },
    select: { availabilities: { where: { endsAt: { gt: start }, startsAt: { lt: end } } } },
  });
  if (evaluators.length !== evaluatorIds.length) throw notFound('Évaluateur introuvable.');
  const application =
    applicationId && (await prisma.application.findUnique({ where: { id: applicationId } }));
  if (applicationId && !application) throw notFound('Candidature introuvable.');

  const busy = await prisma.interview.findMany({
    where: {
      status: { in: BOOKED },
      startsAt: { lt: end },
      endsAt: { gt: start },
      OR: [
        { assignments: { some: { evaluatorId: { in: evaluatorIds }, withdrawnAt: null } } },
        ...(application ? [{ application: { candidateId: application.candidateId } }] : []),
      ],
    },
    select: { startsAt: true, endsAt: true },
  });

  const calendars = evaluators.map((e) => mergeSlots(e.availabilities));
  const duration = durationMinutes * 60_000;
  const slots = [];
  for (const window of calendars[0]) {
    const last = Math.min(window.endsAt, end) - duration;
    let time = Math.ceil(Math.max(window.startsAt, start) / STEP_MS) * STEP_MS;
    for (; time <= last && slots.length < limit; time += STEP_MS) {
      const until = time + duration;
      const everyoneFree = calendars.every((c) => c.some((s) => s.startsAt <= time && s.endsAt >= until));
      if (everyoneFree && !busy.some((b) => b.startsAt < until && b.endsAt > time)) {
        slots.push({ startsAt: new Date(time), endsAt: new Date(until) });
      }
    }
  }
  return slots;
}
