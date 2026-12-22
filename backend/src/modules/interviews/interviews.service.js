import { AppError, conflict, notFound } from '../../lib/errors.js';
import { pageInfo } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { updateIfStatus } from '../../lib/workflow.js';
import { visibleApplications } from '../applications/applications.access.js';
import { documentFields } from '../applications/applications.service.js';
import { recordAudit } from '../audit/audit.service.js';
import { notify } from '../notifications/notifications.service.js';
import { profileInclude } from '../profiles/profiles.service.js';
import { lockRecruitment } from '../requests/requests.lock.js';
import { assignmentData, checkCriteria, checkPeopleAreFree, openRound } from './scheduling.js';

const INTERVIEW_NOT_FOUND = 'Entretien introuvable.';
const PENDING = ['PROPOSED', 'CONFIRMED', 'TO_RESCHEDULE'];

const include = {
  round: { select: { id: true, number: true, status: true, requestId: true } },
  application: {
    select: {
      id: true,
      status: true,
      candidate: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      offer: { select: { id: true, title: true } },
    },
  },
  assignments: {
    include: {
      evaluator: { select: { id: true, firstName: true, lastName: true } },
      criteria: { select: { id: true, name: true, description: true, weight: true, level: true } },
      evaluation: { include: { scores: { select: { criterionId: true, value: true, comment: true } } } },
    },
  },
};

export function visibleInterviews(user) {
  if (user.role !== 'EVALUATOR') return { application: visibleApplications(user) };
  return {
    status: { not: 'CANCELLED' },
    application: { offer: { request: { closedAt: null } } },
    assignments: { some: { evaluatorId: user.id, withdrawnAt: null } },
  };
}

/** Evaluators and the coordinator only see progress; the manager waits for the summary. */
function canReadEvaluation(user, interview, { evaluatorId, evaluation }) {
  if (evaluatorId === user.id) return true;
  if (!evaluation?.submittedAt) return false;
  return (
    ['RECRUITER', 'DRH'].includes(user.role) ||
    (user.role === 'MANAGER' && interview.round.status === 'SUBMITTED')
  );
}

function present(user, interview) {
  const { roundId, applicationId, assignments, ...rest } = interview;
  return {
    ...rest,
    assignments: assignments.map((assignment) => {
      const { interviewId, evaluatorId, evaluation, ...details } = assignment;
      return {
        ...details,
        isEvaluated: Boolean(evaluation?.submittedAt),
        ...(canReadEvaluation(user, interview, assignment) && {
          evaluation: evaluation && {
            comment: evaluation.comment,
            scores: evaluation.scores,
            submittedAt: evaluation.submittedAt,
          },
        }),
      };
    }),
  };
}

export async function listInterviews(user, query) {
  const { requestId, applicationId, status, from, to, toNotify, page, limit } = query;
  const where = {
    AND: [
      visibleInterviews(user),
      { applicationId, status, startsAt: { gte: from, lt: to } },
      requestId ? { round: { requestId } } : {},
      toNotify ? { candidateNotifiedAt: null, status: { not: 'COMPLETED' } } : {},
    ],
  };
  const [rows, total] = await prisma.$transaction([
    prisma.interview.findMany({
      where,
      include,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.interview.count({ where }),
  ]);
  return { data: rows.map((row) => present(user, row)), pagination: pageInfo({ page, limit }, total) };
}

/** Everything needed to prepare the interview: documents and the job profile used for evaluation. */
export async function getInterview(user, id) {
  const interview = await prisma.interview.findFirst({
    where: { AND: [{ id }, visibleInterviews(user)] },
    include,
  });
  if (!interview) throw notFound(INTERVIEW_NOT_FOUND);
  const [documents, grid] = await Promise.all([
    prisma.document.findMany({ where: { applicationId: interview.applicationId }, select: documentFields }),
    prisma.evaluationGrid.findUnique({
      where: { requestId: interview.round.requestId },
      select: { profile: { include: profileInclude } },
    }),
  ]);
  return { ...present(user, interview), documents, profile: grid.profile };
}

const audit = (tx, user, interview, action, reason) =>
  recordAudit(tx, {
    entityType: 'INTERVIEW',
    entityId: interview.id,
    action,
    status: interview.status,
    reason,
    actorId: user.id,
    requestId: interview.round.requestId,
  });

const notifyEvaluators = (tx, user, interview, type, message) =>
  notify(tx, user, {
    users: interview.assignments.filter((a) => !a.withdrawnAt).map((a) => a.evaluatorId),
    type,
    message,
    requestId: interview.round.requestId,
    entityId: interview.id,
  });

/** Finds the interview, locks its recruitment, then reads it again. */
async function lockInterview(tx, user, id) {
  const where = { AND: [{ id }, visibleInterviews(user)] };
  const found = await tx.interview.findFirst({ where, select: { round: { select: { requestId: true } } } });
  if (!found) throw notFound(INTERVIEW_NOT_FOUND);
  await lockRecruitment(tx, found.round.requestId);
  const interview = await tx.interview.findFirst({ where, include });
  if (!interview) throw notFound(INTERVIEW_NOT_FOUND);
  return interview;
}

const changeInterview = (tx, id, from, data) =>
  updateIfStatus(tx.interview, { where: { id }, from, data, missing: INTERVIEW_NOT_FOUND });

const reload = (tx, id) => tx.interview.findUniqueOrThrow({ where: { id }, include });

function checkNothingSubmitted(interview) {
  if (interview.assignments.some((a) => a.evaluation?.submittedAt)) {
    throw conflict('ALREADY_EVALUATED', "L'entretien a déjà été évalué.");
  }
}

export function createInterview(user, data) {
  const { applicationId, startsAt, durationMinutes, evaluators, ignoreAvailability, ...details } = data;
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
  return prisma.$transaction(async (tx) => {
    const found = await tx.application.findFirst({
      where: { AND: [{ id: applicationId }, visibleApplications(user)] },
      select: { candidateId: true, offer: { select: { requestId: true, title: true } } },
    });
    if (!found) throw notFound('Candidature introuvable.');
    const { requestId, title } = found.offer;
    await lockRecruitment(tx, requestId);
    const { status } = await tx.application.findUniqueOrThrow({ where: { id: applicationId } });
    if (status !== 'PRESELECTED') {
      throw conflict('INVALID_STATUS', `Action impossible au statut ${status}.`);
    }
    const round = await openRound(tx, user, requestId, applicationId);
    checkCriteria(evaluators, round.criteria);
    await checkPeopleAreFree(tx, {
      evaluatorIds: evaluators.map((e) => e.evaluatorId),
      candidateId: found.candidateId,
      startsAt,
      endsAt,
      ignoreAvailability,
    });
    const interview = await tx.interview.create({
      data: {
        ...details,
        applicationId,
        roundId: round.id,
        startsAt,
        endsAt,
        assignments: { create: assignmentData(evaluators) },
      },
      include,
    });
    await audit(tx, user, interview, 'CREATED');
    const message = `Nouvel entretien à mener pour « ${title} ».`;
    await notifyEvaluators(tx, user, interview, 'INTERVIEW_ASSIGNED', message);
    return present(user, interview);
  });
}

export function updateInterview(user, id, data) {
  return prisma.$transaction(async (tx) => {
    await lockInterview(tx, user, id);
    await changeInterview(tx, id, PENDING, data);
    const interview = await reload(tx, id);
    await audit(tx, user, interview, 'UPDATED');
    return present(user, interview);
  });
}

/** Candidates have no account: the coordinator records what they answered. */
export function recordCandidateReply(user, id, { reply, note }) {
  const confirmed = reply === 'CONFIRMED';
  return prisma.$transaction(async (tx) => {
    checkNothingSubmitted(await lockInterview(tx, user, id));
    await changeInterview(tx, id, confirmed ? ['PROPOSED'] : ['PROPOSED', 'CONFIRMED'], {
      status: confirmed ? 'CONFIRMED' : 'TO_RESCHEDULE',
      candidateNotifiedAt: new Date(),
    });
    const interview = await reload(tx, id);
    await audit(tx, user, interview, confirmed ? 'CONFIRMED' : 'RESCHEDULE_REQUESTED', note);
    await notifyEvaluators(
      tx,
      user,
      interview,
      confirmed ? 'INTERVIEW_CONFIRMED' : 'INTERVIEW_TO_RESCHEDULE',
      confirmed ? 'Le candidat a confirmé un entretien.' : 'Un entretien doit être reprogrammé.',
    );
    return present(user, interview);
  });
}

export function markCandidateNotified(user, id) {
  return prisma.$transaction(async (tx) => {
    await lockInterview(tx, user, id);
    await tx.interview.update({ where: { id }, data: { candidateNotifiedAt: new Date() } });
    return present(user, await reload(tx, id));
  });
}

export function rescheduleInterview(user, id, data) {
  const { startsAt, durationMinutes, place, evaluators, reason, ignoreAvailability } = data;
  return prisma.$transaction(async (tx) => {
    const before = await lockInterview(tx, user, id);
    checkNothingSubmitted(before);
    if (!evaluators && before.assignments.some((a) => a.withdrawnAt)) {
      throw new AppError(422, 'EVALUATOR_MISSING', "Un évaluateur s'est désisté : indiquez les évaluateurs.");
    }
    if (evaluators) {
      const { criteria } = await tx.evaluationRound.findUniqueOrThrow({
        where: { id: before.roundId },
        include: { criteria: true },
      });
      checkCriteria(evaluators, criteria);
    }
    const duration = durationMinutes ? durationMinutes * 60_000 : before.endsAt - before.startsAt;
    const endsAt = new Date(startsAt.getTime() + duration);
    await checkPeopleAreFree(tx, {
      evaluatorIds: (evaluators ?? before.assignments).map((e) => e.evaluatorId),
      candidateId: before.application.candidate.id,
      startsAt,
      endsAt,
      exceptId: id,
      ignoreAvailability,
    });
    await changeInterview(tx, id, PENDING, {
      startsAt,
      endsAt,
      place,
      status: 'PROPOSED',
      candidateNotifiedAt: null,
    });
    if (evaluators) {
      await tx.evaluation.deleteMany({ where: { assignment: { interviewId: id } } });
      await tx.interviewAssignment.deleteMany({ where: { interviewId: id } });
      await tx.interview.update({
        where: { id },
        data: { assignments: { create: assignmentData(evaluators) } },
      });
    }
    const interview = await reload(tx, id);
    const trace = `${reason} (ancien créneau : ${before.startsAt.toISOString()})`;
    await audit(tx, user, interview, 'RESCHEDULED', trace);
    await notifyEvaluators(tx, user, interview, 'INTERVIEW_RESCHEDULED', 'Un entretien a été reprogrammé.');
    return present(user, interview);
  });
}

export function cancelInterview(user, id, { reason }) {
  return prisma.$transaction(async (tx) => {
    const before = await lockInterview(tx, user, id);
    checkNothingSubmitted(before);
    await changeInterview(tx, id, PENDING, { status: 'CANCELLED', candidateNotifiedAt: null });
    // Without any interview left, the candidate is no longer being evaluated in the first round,
    // so the recruiter can change the preselection again.
    const { roundId, applicationId } = before;
    const others = await tx.interview.count({
      where: { roundId, applicationId, status: { not: 'CANCELLED' } },
    });
    if (before.round.number === 1 && !others) {
      await tx.roundCandidate.deleteMany({ where: { roundId, applicationId } });
    }
    const interview = await reload(tx, id);
    await audit(tx, user, interview, 'CANCELLED', reason);
    await notifyEvaluators(tx, user, interview, 'INTERVIEW_CANCELLED', 'Un entretien a été annulé.');
    return present(user, interview);
  });
}

/** An evaluator withdraws from one or several interviews at once, all or none. */
export function withdraw(user, { interviewIds, reason }) {
  return prisma.$transaction(async (tx) => {
    const found = await tx.interview.findMany({
      where: { AND: [{ id: { in: interviewIds } }, visibleInterviews(user)] },
      select: { round: { select: { requestId: true } } },
    });
    if (found.length !== interviewIds.length) throw notFound(INTERVIEW_NOT_FOUND);
    // Always in the same order, so two withdrawals cannot block each other.
    for (const requestId of [...new Set(found.map((i) => i.round.requestId))].sort()) {
      await lockRecruitment(tx, requestId);
    }
    for (const id of interviewIds) {
      checkNothingSubmitted(await reload(tx, id));
      await changeInterview(tx, id, PENDING, { status: 'TO_RESCHEDULE', candidateNotifiedAt: null });
      const { count } = await tx.interviewAssignment.updateMany({
        where: { interviewId: id, evaluatorId: user.id, withdrawnAt: null },
        data: { withdrawnAt: new Date() },
      });
      if (!count) throw notFound(INTERVIEW_NOT_FOUND);
      const interview = await reload(tx, id);
      await audit(tx, user, interview, 'WITHDRAWN', reason);
      await notify(tx, user, {
        roles: ['EVALUATION_COORDINATOR'],
        type: 'EVALUATOR_WITHDREW',
        message: `Désistement de ${user.firstName} ${user.lastName} : un entretien est à reprogrammer.`,
        requestId: interview.round.requestId,
        entityId: id,
      });
    }
    return { withdrawn: interviewIds.length };
  });
}

/** The evaluator's own assignment in a confirmed interview, still open for changes. */
async function lockOwnAssignment(tx, user, id) {
  const interview = await lockInterview(tx, user, id);
  const assignment = interview.assignments.find((a) => a.evaluatorId === user.id);
  if (assignment.evaluation?.submittedAt) {
    throw conflict('EVALUATION_LOCKED', 'Cette évaluation est déjà envoyée.');
  }
  if (interview.status !== 'CONFIRMED') {
    throw conflict('INVALID_STATUS', `Action impossible au statut ${interview.status}.`);
  }
  return { interview, assignment };
}

/** Saves a draft. The scores sent replace the previous ones. */
export function saveEvaluation(user, id, { comment, scores }) {
  return prisma.$transaction(async (tx) => {
    const { assignment } = await lockOwnAssignment(tx, user, id);
    const allowed = new Set(assignment.criteria.map((c) => c.id));
    const unknown = scores.filter((s) => !allowed.has(s.criterionId)).map((s) => s.criterionId);
    if (unknown.length) {
      throw new AppError(400, 'UNKNOWN_CRITERION', 'Ces critères ne vous ont pas été attribués.', unknown);
    }
    const { id: evaluationId } = await tx.evaluation.upsert({
      where: { assignmentId: assignment.id },
      create: { assignmentId: assignment.id, comment },
      update: { comment, updatedAt: new Date() },
    });
    await tx.score.deleteMany({ where: { evaluationId } });
    await tx.score.createMany({ data: scores.map((score) => ({ ...score, evaluationId })) });
    return present(user, await reload(tx, id));
  });
}

/** Locks the evaluation. The interview is completed once every evaluator has submitted. */
export function submitEvaluation(user, id) {
  return prisma.$transaction(async (tx) => {
    const { interview, assignment } = await lockOwnAssignment(tx, user, id);
    const { evaluation, criteria } = assignment;
    const scored = new Set(evaluation?.scores.map((s) => s.criterionId));
    const missing = criteria
      .filter((c) => !scored.has(c.id))
      .map((c) => ({ field: 'scores', criterionId: c.id, message: `Notez le critère « ${c.name} ».` }));
    if (!evaluation?.comment) {
      missing.push({ field: 'comment', message: 'Donnez votre appréciation générale.' });
    }
    if (missing.length) {
      throw new AppError(422, 'INCOMPLETE_EVALUATION', "L'évaluation est incomplète.", missing);
    }
    await tx.evaluation.update({ where: { id: evaluation.id }, data: { submittedAt: new Date() } });
    const { requestId } = interview.round;
    await recordAudit(tx, {
      entityType: 'EVALUATION',
      entityId: evaluation.id,
      action: 'SUBMITTED',
      status: 'SUBMITTED',
      actorId: user.id,
      requestId,
    });
    const others = interview.assignments.filter((a) => a.id !== assignment.id);
    if (others.every((a) => a.evaluation?.submittedAt)) {
      await changeInterview(tx, id, ['CONFIRMED'], { status: 'COMPLETED' });
      await notify(tx, user, {
        roles: ['RECRUITER'],
        type: 'INTERVIEW_COMPLETED',
        message: `Un entretien pour « ${interview.application.offer.title} » est entièrement évalué.`,
        requestId,
        entityId: id,
      });
    }
    return present(user, await reload(tx, id));
  });
}
