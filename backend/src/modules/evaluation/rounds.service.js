import { AppError, conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { recordAudit, recordAudits } from '../audit/audit.service.js';
import { notify } from '../notifications/notifications.service.js';
import { findVisibleRequest } from '../requests/requests.access.js';
import { lockRecruitment } from '../requests/requests.lock.js';
import { agreementOf, computeResults, resultsInclude } from './results.js';

function present({ interviews, candidates, ...round }) {
  return { ...round, results: computeResults({ interviews, candidates, ...round }) };
}

/** Every round with its results. The manager sees a round once its summary is sent. */
export async function listRounds(user, requestId) {
  await findVisibleRequest(user, requestId, { select: { id: true } });
  const rounds = await prisma.evaluationRound.findMany({
    where: { requestId, ...(user.role === 'MANAGER' && { status: 'SUBMITTED' }) },
    include: resultsInclude,
    orderBy: { number: 'asc' },
  });
  return rounds.map(present);
}

async function lockCurrentRound(tx, user, requestId) {
  await findVisibleRequest(user, requestId, { select: { id: true } }, tx);
  await lockRecruitment(tx, requestId);
  const round = await tx.evaluationRound.findFirst({
    where: { requestId },
    orderBy: { number: 'desc' },
    include: resultsInclude,
  });
  if (!round) throw notFound("L'évaluation n'a pas encore commencé.");
  return round;
}

function checkIsOpen(round) {
  if (round.status !== 'OPEN') throw conflict('ROUND_SUBMITTED', 'La synthèse est déjà envoyée.');
}

const reload = (tx, id) => tx.evaluationRound.findUniqueOrThrow({ where: { id }, include: resultsInclude });

const auditRound = (tx, user, round, action, reason) =>
  recordAudit(tx, {
    entityType: 'EVALUATION_ROUND',
    entityId: round.id,
    action,
    status: round.status,
    reason,
    actorId: user.id,
    requestId: round.requestId,
  });

/** Saves a draft of the recruiter's summary. Candidates not sent keep their recommendation. */
export function saveSummary(user, requestId, { summary, candidates }) {
  return prisma.$transaction(async (tx) => {
    const round = await lockCurrentRound(tx, user, requestId);
    checkIsOpen(round);
    const inRound = new Set(round.candidates.map((c) => c.applicationId));
    const unknown = candidates.filter((c) => !inRound.has(c.applicationId)).map((c) => c.applicationId);
    if (unknown.length) {
      throw new AppError(404, 'NOT_FOUND', "Des candidatures ne font pas partie de l'évaluation.", unknown);
    }
    await tx.evaluationRound.update({ where: { id: round.id }, data: { summary } });
    for (const { applicationId, recommendation, comment } of candidates) {
      await tx.roundCandidate.update({
        where: { roundId_applicationId: { roundId: round.id, applicationId } },
        data: { recommendation, recruiterComment: comment },
      });
    }
    const saved = await reload(tx, round.id);
    await auditRound(tx, user, saved, 'UPDATED');
    return present(saved);
  });
}

/** What still prevents the summary from being sent: every candidate must be fully evaluated. */
async function findMissing(tx, round) {
  const missing = [];
  const add = (applicationId, code, message) => missing.push({ applicationId, code, message });
  if (!round.summary) add(null, 'SUMMARY', 'Rédigez la synthèse.');
  if (!round.candidates.length) add(null, 'CANDIDATES', 'Aucun candidat évalué.');
  if (round.number === 1) {
    const forgotten = await tx.application.findMany({
      where: { offer: { requestId: round.requestId }, status: 'PRESELECTED', rounds: { none: {} } },
      select: { id: true },
    });
    forgotten.forEach(({ id }) => add(id, 'NO_INTERVIEW', "Aucun entretien n'est planifié."));
  }
  for (const result of computeResults(round)) {
    const { applicationId, pendingInterviews, criteria, recommendation } = result;
    if (pendingInterviews) {
      add(applicationId, 'PENDING_INTERVIEW', `${pendingInterviews} entretien(s) à terminer.`);
    }
    // Same criteria for everyone: this is what makes candidates comparable.
    const names = criteria.filter((c) => c.average === null).map((c) => c.name);
    if (names.length) add(applicationId, 'MISSING_CRITERIA', `Critères non évalués : ${names.join(', ')}.`);
    if (!recommendation) add(applicationId, 'NO_RECOMMENDATION', 'Donnez votre recommandation.');
  }
  return missing;
}

export function submitSummary(user, requestId) {
  return prisma.$transaction(async (tx) => {
    const round = await lockCurrentRound(tx, user, requestId);
    checkIsOpen(round);
    const missing = await findMissing(tx, round);
    if (missing.length) {
      throw new AppError(422, 'INCOMPLETE_SUMMARY', 'La synthèse ne peut pas encore être envoyée.', missing);
    }
    await tx.evaluationRound.update({
      where: { id: round.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });
    const saved = await reload(tx, round.id);
    await auditRound(tx, user, saved, 'SUBMITTED');
    const { managerId, title } = await tx.recruitmentRequest.findUniqueOrThrow({ where: { id: requestId } });
    await notify(tx, user, {
      users: [managerId],
      roles: ['DRH'],
      type: 'SUMMARY_SUBMITTED',
      message: `La synthèse des évaluations pour « ${title} » attend votre avis.`,
      requestId,
      entityId: round.id,
    });
    return present(saved);
  });
}

/** Checks that each reason really applies to the chosen candidates. */
async function checkReason(tx, requestId, reason, applications) {
  const refuse = (ids, message) => {
    throw new AppError(409, 'REASON_NOT_APPLICABLE', message, ids);
  };
  if (reason === 'UNFILLED_POSTS') {
    const wrong = applications.filter((a) => a.status !== 'REFUSED' || !a.rounds.length);
    if (wrong.length) {
      refuse(wrong.map((a) => a.id), 'Seuls des candidats évalués puis refusés peuvent être réévalués.');
    }
    const locations = await tx.requestLocation.findMany({
      where: { requestId },
      select: { positions: true, _count: { select: { hired: true } } },
    });
    if (locations.every((l) => l._count.hired >= l.positions)) refuse([], 'Tous les postes sont pourvus.');
    return;
  }
  const expected = reason === 'DISAGREEMENT' ? 'DISAGREEMENT' : 'INSUFFICIENT_INFO';
  const wrong = applications.filter(
    (a) => a.status !== 'PRESELECTED' || agreementOf(a.rounds[0]?.opinions ?? []) !== expected,
  );
  if (wrong.length) {
    refuse(
      wrong.map((a) => a.id),
      reason === 'DISAGREEMENT'
        ? 'La DRH et le manager ne sont pas en désaccord sur tous ces candidats.'
        : "Ni la DRH ni le manager n'ont signalé un manque d'informations sur tous ces candidats.",
    );
  }
}

/** A complementary evaluation is a new round, carried out exactly like the first one. */
export function openComplementaryRound(user, requestId, { reason, note, applicationIds, criterionIds }) {
  return prisma.$transaction(async (tx) => {
    const previous = await lockCurrentRound(tx, user, requestId);
    if (previous.status === 'OPEN') throw conflict('ROUND_IN_PROGRESS', 'Une évaluation est déjà en cours.');

    const applications = await tx.application.findMany({
      where: { id: { in: applicationIds }, offer: { requestId } },
      include: { rounds: { include: { opinions: true }, orderBy: { round: { number: 'desc' } } } },
    });
    if (applications.length !== applicationIds.length) throw notFound('Candidature introuvable.');
    await checkReason(tx, requestId, reason, applications);

    const criteria = await tx.criterion.findMany({
      where: { grid: { requestId }, ...(criterionIds && { id: { in: criterionIds } }) },
      select: { id: true },
    });
    if (criterionIds && criteria.length !== criterionIds.length) throw notFound('Critère introuvable.');

    const reopened = applications.filter((a) => a.status === 'REFUSED').map((a) => a.id);
    await tx.application.updateMany({
      where: { id: { in: reopened } },
      data: { status: 'PRESELECTED', updatedAt: new Date() },
    });
    await recordAudits(
      tx,
      reopened.map((id) => ({
        entityType: 'APPLICATION',
        entityId: id,
        action: 'REOPENED',
        status: 'PRESELECTED',
        reason: note,
        actorId: user.id,
        requestId,
      })),
    );
    const { id } = await tx.evaluationRound.create({
      data: {
        requestId,
        number: previous.number + 1,
        reason,
        note,
        criteria: { connect: criteria },
        candidates: { create: applicationIds.map((applicationId) => ({ applicationId })) },
      },
    });
    const round = await reload(tx, id);
    await auditRound(tx, user, round, 'CREATED', `${reason} : ${note}`);
    const { managerId, title } = await tx.recruitmentRequest.findUniqueOrThrow({ where: { id: requestId } });
    await notify(tx, user, {
      users: [managerId],
      roles: ['EVALUATION_COORDINATOR', 'RECRUITER', 'DRH'],
      type: 'COMPLEMENTARY_ROUND_OPENED',
      message: `Évaluation complémentaire pour « ${title} » : ${applicationIds.length} candidat(s).`,
      requestId,
      entityId: id,
    });
    return present(round);
  });
}
