import { AppError, conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { recordAudit, recordAudits } from '../audit/audit.service.js';
import { notify } from '../notifications/notifications.service.js';
import { lockRecruitment } from '../requests/requests.lock.js';
import { findVisibleApplication } from './applications.access.js';

async function findOffer(offerId) {
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { requestId: true, title: true },
  });
  if (!offer) throw notFound('Offre introuvable.');
  return offer;
}

async function checkAllBelong(tx, offerId, ids) {
  const applications = await tx.application.findMany({
    where: { id: { in: ids }, offerId },
    select: { id: true, status: true, rounds: { select: { id: true } } },
  });
  const known = new Set(applications.map((a) => a.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) {
    throw new AppError(404, 'NOT_FOUND', "Des candidatures n'appartiennent pas à cette offre.", unknown);
  }
  return applications;
}

/**
 * Preselects or refuses one or many applications, all or none. The recruiter may change their mind
 * until an interview is scheduled; both decisions then stay in the history.
 */
export async function decidePreselection(user, offerId, { applicationIds, decision, reason }) {
  const { requestId, title } = await findOffer(offerId);
  return prisma.$transaction(async (tx) => {
    await lockRecruitment(tx, requestId);
    const applications = await checkAllBelong(tx, offerId, applicationIds);
    const blocked = applications.filter((a) => a.rounds.length || a.status === decision);
    if (blocked.length) {
      throw new AppError(
        409,
        'PRESELECTION_NOT_POSSIBLE',
        "Certaines candidatures sont déjà à ce statut, ou leur évaluation a commencé.",
        blocked.map(({ id, status, rounds }) => ({
          applicationId: id,
          status,
          evaluationStarted: rounds.length > 0,
        })),
      );
    }
    await tx.application.updateMany({
      where: { id: { in: applicationIds } },
      data: { status: decision, updatedAt: new Date() },
    });
    await recordAudits(
      tx,
      applicationIds.map((id) => ({
        entityType: 'APPLICATION',
        entityId: id,
        action: decision,
        status: decision,
        reason,
        actorId: user.id,
        requestId,
      })),
    );
    if (decision === 'PRESELECTED') {
      await notify(tx, user, {
        roles: ['EVALUATION_COORDINATOR'],
        type: 'APPLICATIONS_PRESELECTED',
        message: `${applicationIds.length} candidature(s) à évaluer pour « ${title} ».`,
        requestId,
        entityId: offerId,
      });
    }
    return { updated: applicationIds.length, status: decision };
  });
}

/** Saved by the AI agents with the recruiter's token. Never changes the status of an application. */
export async function saveSuggestions(offerId, { stage, suggestions }) {
  const { requestId } = await findOffer(offerId);
  return prisma.$transaction(async (tx) => {
    await lockRecruitment(tx, requestId);
    const ids = suggestions.map((s) => s.applicationId);
    await checkAllBelong(tx, offerId, ids);
    await tx.preselectionSuggestion.deleteMany({ where: { stage, applicationId: { in: ids } } });
    const { count } = await tx.preselectionSuggestion.createMany({
      data: suggestions.map((suggestion) => ({ ...suggestion, stage })),
    });
    return { saved: count };
  });
}

export async function askManagerOpinion(user, id, { question }) {
  const { offer } = await findVisibleApplication(user, id, {
    select: { offer: { select: { requestId: true, title: true, request: { select: { managerId: true } } } } },
  });
  return prisma.$transaction(async (tx) => {
    await lockRecruitment(tx, offer.requestId);
    const { status, managerOpinion } = await tx.application.findUniqueOrThrow({
      where: { id },
      select: { status: true, managerOpinion: true },
    });
    if (managerOpinion) throw conflict('ALREADY_ASKED', "L'avis du manager a déjà été demandé.");
    const opinion = await tx.managerOpinion.create({ data: { applicationId: id, question } });
    await recordAudit(tx, {
      entityType: 'APPLICATION',
      entityId: id,
      action: 'OPINION_REQUESTED',
      status,
      reason: question,
      actorId: user.id,
      requestId: offer.requestId,
    });
    await notify(tx, user, {
      users: [offer.request.managerId],
      type: 'OPINION_REQUESTED',
      message: `Votre avis est demandé sur une candidature pour « ${offer.title} ».`,
      requestId: offer.requestId,
      entityId: id,
    });
    return opinion;
  });
}

export async function answerManagerOpinion(user, id, { verdict, comment }) {
  const { offer } = await findVisibleApplication(user, id, {
    select: { offer: { select: { requestId: true, title: true } } },
  });
  return prisma.$transaction(async (tx) => {
    await lockRecruitment(tx, offer.requestId);
    const { status, managerOpinion } = await tx.application.findUniqueOrThrow({
      where: { id },
      select: { status: true, managerOpinion: true },
    });
    if (!managerOpinion) throw conflict('NOT_ASKED', "Aucun avis n'a été demandé sur cette candidature.");
    const opinion = await tx.managerOpinion.update({
      where: { applicationId: id },
      data: { verdict, comment, answeredAt: new Date() },
    });
    await recordAudit(tx, {
      entityType: 'APPLICATION',
      entityId: id,
      action: 'OPINION_GIVEN',
      status,
      reason: `${verdict} : ${comment}`,
      actorId: user.id,
      requestId: offer.requestId,
    });
    await notify(tx, user, {
      roles: ['RECRUITER'],
      type: 'OPINION_GIVEN',
      message: `Le manager a donné son avis sur une candidature pour « ${offer.title} ».`,
      requestId: offer.requestId,
      entityId: id,
    });
    return opinion;
  });
}
