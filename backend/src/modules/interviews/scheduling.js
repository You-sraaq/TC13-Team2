import { AppError, conflict, notFound } from '../../lib/errors.js';
import { recordAudit } from '../audit/audit.service.js';
import { BOOKED, mergeSlots } from './availability.service.js';

/** Locks the people concerned, then checks that they exist and are free at that time. */
export async function checkPeopleAreFree(tx, slot) {
  const { evaluatorIds, candidateId, startsAt, endsAt, exceptId, ignoreAvailability } = slot;
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ANY(${evaluatorIds}::uuid[]) ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Candidate" WHERE id = ${candidateId}::uuid FOR UPDATE`;
  const evaluators = await tx.user.findMany({
    where: { id: { in: evaluatorIds }, role: 'EVALUATOR', isActive: true },
    // "lte/gte" also brings the slots that touch the interview, needed to join them.
    include: { availabilities: { where: { startsAt: { lte: endsAt }, endsAt: { gte: startsAt } } } },
  });
  if (evaluators.length !== evaluatorIds.length) throw notFound('Évaluateur introuvable.');

  const clashes = await tx.interview.findMany({
    where: {
      id: { not: exceptId },
      status: { in: BOOKED },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      OR: [
        { application: { candidateId } },
        { assignments: { some: { evaluatorId: { in: evaluatorIds }, withdrawnAt: null } } },
      ],
    },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      application: { select: { candidateId: true } },
      assignments: { where: { withdrawnAt: null }, select: { evaluatorId: true } },
    },
  });
  if (clashes.length) {
    throw new AppError(
      409,
      'SCHEDULE_CONFLICT',
      'Un évaluateur ou le candidat a déjà un entretien à ce moment.',
      clashes.map((c) => ({
        interviewId: c.id,
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        candidateIsBusy: c.application.candidateId === candidateId,
        evaluatorIds: c.assignments.map((a) => a.evaluatorId).filter((id) => evaluatorIds.includes(id)),
      })),
    );
  }

  const unavailable = evaluators.filter(
    (e) => !mergeSlots(e.availabilities).some((s) => s.startsAt <= startsAt && s.endsAt >= endsAt),
  );
  if (unavailable.length && !ignoreAvailability) {
    throw new AppError(
      409,
      'OUTSIDE_AVAILABILITY',
      "Un évaluateur n'a pas déclaré être libre sur ce créneau.",
      unavailable.map(({ id, firstName, lastName }) => ({ evaluatorId: id, firstName, lastName })),
    );
  }
}

export function checkCriteria(evaluators, criteria) {
  const allowed = new Set(criteria.map((c) => c.id));
  const unknown = evaluators.flatMap((e) => e.criterionIds).filter((id) => !allowed.has(id));
  if (unknown.length) {
    throw new AppError(
      400,
      'UNKNOWN_CRITERION',
      "Des critères n'appartiennent pas à cette évaluation.",
      unknown,
    );
  }
}

export const assignmentData = (evaluators) =>
  evaluators.map(({ evaluatorId, criterionIds }) => ({
    evaluatorId,
    criteria: { connect: criterionIds.map((id) => ({ id })) },
  }));

/** The first interview creates round 1, locks the grid and pins the approved job profile. */
async function startFirstRound(tx, user, requestId, applicationId) {
  const grid = await tx.evaluationGrid.findUnique({ where: { requestId }, include: { criteria: true } });
  if (!grid) {
    throw new AppError(422, 'GRID_MISSING', "Le manager n'a pas encore préparé la grille d'évaluation.");
  }
  const profile = await tx.jobProfile.findFirstOrThrow({ where: { requestId, status: 'APPROVED' } });
  await tx.evaluationGrid.update({
    where: { id: grid.id },
    data: { lockedAt: new Date(), profileId: profile.id },
  });
  const round = await tx.evaluationRound.create({
    data: {
      requestId,
      number: 1,
      criteria: { connect: grid.criteria.map(({ id }) => ({ id })) },
      candidates: { create: { applicationId } },
    },
    include: { criteria: true },
  });
  await recordAudit(tx, {
    entityType: 'EVALUATION_ROUND',
    entityId: round.id,
    action: 'CREATED',
    status: round.status,
    actorId: user.id,
    requestId,
  });
  return round;
}

/** The round in which an interview for this candidate belongs. */
export async function openRound(tx, user, requestId, applicationId) {
  const round = await tx.evaluationRound.findFirst({
    where: { requestId },
    orderBy: { number: 'desc' },
    include: { criteria: true, candidates: { where: { applicationId } } },
  });
  if (!round) return startFirstRound(tx, user, requestId, applicationId);
  if (round.status !== 'OPEN') {
    throw conflict('ROUND_SUBMITTED', 'La synthèse est envoyée : ouvrez une évaluation complémentaire.');
  }
  if (!round.candidates.length) {
    if (round.number > 1) {
      throw conflict('NOT_IN_ROUND', "Ce candidat ne fait pas partie de l'évaluation complémentaire.");
    }
    await tx.roundCandidate.create({ data: { roundId: round.id, applicationId } });
  }
  return round;
}
