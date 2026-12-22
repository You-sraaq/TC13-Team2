import { AppError, conflict } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { findVisibleApplication } from '../applications/applications.access.js';
import { recordAudit, recordAudits } from '../audit/audit.service.js';
import { agreementOf, presentMediation } from '../evaluation/results.js';
import { notify } from '../notifications/notifications.service.js';
import { findVisibleRequest } from '../requests/requests.access.js';
import { lockRecruitment } from '../requests/requests.lock.js';

const currentRound = {
  include: {
    round: { select: { id: true, number: true, status: true } },
    opinions: {
      omit: { roundCandidateId: true, authorId: true },
      include: { author: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { side: 'asc' },
    },
  },
  orderBy: { round: { number: 'desc' } },
  take: 1,
};

const present = ({ id, status, hiredLocation, rounds: [entry] }) => ({
  applicationId: id,
  status,
  hiredLocation,
  round: entry?.round ?? null,
  recommendation: entry?.recommendation ?? null,
  recruiterComment: entry?.recruiterComment ?? null,
  opinions: entry?.opinions ?? [],
  mediation: entry ? presentMediation(entry) : null,
  agreement: agreementOf(entry?.opinions ?? []),
});

const select = {
  id: true,
  status: true,
  hiredLocation: { select: { id: true, city: true } },
  rounds: currentRound,
  offer: {
    select: { requestId: true, title: true, request: { select: { managerId: true } } },
  },
};

export async function getDecision(user, id) {
  const application = await findVisibleApplication(user, id, { select });
  const [entry] = application.rounds;
  // Like the results, the recruiter's recommendation is only shown to the manager once sent.
  if (user.role === 'MANAGER' && entry?.round.status === 'OPEN') {
    return present({ ...application, rounds: [{ ...entry, recommendation: null, recruiterComment: null }] });
  }
  return present(application);
}

/** Locks the recruitment and checks that the candidate is waiting for a final decision. */
async function lockUndecided(tx, user, id) {
  const { offer } = await findVisibleApplication(user, id, { select }, tx);
  await lockRecruitment(tx, offer.requestId);
  const application = await findVisibleApplication(user, id, { select }, tx);
  if (application.status !== 'PRESELECTED') {
    throw conflict('INVALID_STATUS', `Action impossible au statut ${application.status}.`);
  }
  if (application.rounds[0]?.round.status !== 'SUBMITTED') {
    throw conflict('SUMMARY_NOT_SUBMITTED', "La synthèse du recruteur n'est pas encore envoyée.");
  }
  return application;
}

const audit = (tx, user, application, action, status, reason) =>
  recordAudit(tx, {
    entityType: 'APPLICATION',
    entityId: application.id,
    action,
    status,
    reason,
    actorId: user.id,
    requestId: application.offer.requestId,
  });

const reload = async (tx, id) => present(await tx.application.findUniqueOrThrow({ where: { id }, select }));

/** The DRH and the manager each give one opinion, and may change it until the decision. */
export function giveOpinion(user, id, { verdict, comment }) {
  return prisma.$transaction(async (tx) => {
    const application = await lockUndecided(tx, user, id);
    const roundCandidateId = application.rounds[0].id;
    const side = user.role;
    const data = { verdict, comment, authorId: user.id };
    await tx.finalOpinion.upsert({
      where: { roundCandidateId_side: { roundCandidateId, side } },
      create: { roundCandidateId, side, ...data },
      update: data,
    });
    await audit(tx, user, application, 'OPINION_GIVEN', application.status, `${verdict} : ${comment}`);
    const decision = await reload(tx, id);
    const { offer } = application;
    if (decision.agreement !== 'WAITING') {
      const agreed = decision.agreement.startsWith('AGREED');
      await notify(tx, user, {
        users: [offer.request.managerId],
        roles: ['DRH'],
        type: agreed ? 'OPINIONS_AGREE' : 'OPINIONS_DIFFER',
        message: agreed
          ? `Les deux avis concordent sur un candidat pour « ${offer.title} ».`
          : `Les avis ne concordent pas sur un candidat pour « ${offer.title} ».`,
        requestId: offer.requestId,
        entityId: id,
      });
    }
    return decision;
  });
}

/** Saves the advice of the mediator agent. It informs both sides and never counts as a vote. */
export function saveMediation(user, id, { verdict, arguments: text }) {
  return prisma.$transaction(async (tx) => {
    const application = await lockUndecided(tx, user, id);
    const [entry] = application.rounds;
    if (!['DISAGREEMENT', 'INSUFFICIENT_INFO'].includes(agreementOf(entry.opinions))) {
      throw conflict('NO_DISAGREEMENT', "Les avis ne sont pas en désaccord : la médiation n'est pas utile.");
    }
    await tx.roundCandidate.update({
      where: { id: entry.id },
      data: { mediationVerdict: verdict, mediationArguments: text, mediatedAt: new Date() },
    });
    await audit(tx, user, application, 'MEDIATED', application.status, `Avis de l'agent : ${verdict}`);
    const { offer } = application;
    await notify(tx, user, {
      users: [offer.request.managerId],
      roles: ['DRH'],
      type: 'MEDIATION_AVAILABLE',
      message: `L'agent médiateur a donné son avis sur un candidat pour « ${offer.title} ».`,
      requestId: offer.requestId,
      entityId: id,
    });
    return reload(tx, id);
  });
}

async function checkLocation(tx, requestId, locationId) {
  if (!locationId) {
    throw new AppError(422, 'LOCATION_REQUIRED', 'Indiquez la ville du poste.', [{ field: 'locationId' }]);
  }
  const location = await tx.requestLocation.findFirst({
    where: { id: locationId, requestId },
    include: { _count: { select: { hired: true } } },
  });
  if (!location) throw new AppError(404, 'NOT_FOUND', 'Cette ville ne fait pas partie de la demande.');
  if (location._count.hired >= location.positions) {
    throw conflict('NO_POST_LEFT', `Tous les postes de ${location.city} sont déjà pourvus.`);
  }
}

/** The DRH records the decision, only when both opinions agree with it. */
export function recordDecision(user, id, { decision, locationId, reason }) {
  return prisma.$transaction(async (tx) => {
    const application = await lockUndecided(tx, user, id);
    const accepted = decision === 'ACCEPTED';
    const agreement = agreementOf(application.rounds[0].opinions);
    if (agreement !== (accepted ? 'AGREED_TO_ACCEPT' : 'AGREED_TO_REFUSE')) {
      throw new AppError(
        409,
        'NOT_AGREED',
        'La DRH et le manager doivent être tous les deux favorables à cette décision.',
        { agreement },
      );
    }
    const { requestId, title, request } = application.offer;
    if (accepted) await checkLocation(tx, requestId, locationId);
    await tx.application.update({
      where: { id },
      data: { status: decision, hiredLocationId: accepted ? locationId : null },
    });
    await audit(tx, user, application, decision, decision, reason);
    await notify(tx, user, {
      users: [request.managerId],
      roles: ['RECRUITER'],
      type: 'DECISION_RECORDED',
      message: `Décision finale enregistrée pour un candidat à « ${title} ».`,
      requestId,
      entityId: id,
    });
    return reload(tx, id);
  });
}

/** Ends the recruitment: refuses who is left, cancels interviews and ends the evaluators' access. */
export async function closeRecruitment(user, id, { reason }) {
  return prisma.$transaction(async (tx) => {
    const request = await findVisibleRequest(user, id, { include: { offer: true, locations: true } }, tx);
    if (request.status !== 'APPROVED') {
      throw conflict('INVALID_STATUS', `Action impossible au statut ${request.status}.`);
    }
    await lockRecruitment(tx, id);
    const ofRequest = { offer: { requestId: id } };
    const hired = await tx.application.count({ where: { ...ofRequest, status: 'ACCEPTED' } });
    const positions = request.locations.reduce((total, location) => total + location.positions, 0);
    if (hired < positions && !reason) {
      throw new AppError(422, 'REASON_REQUIRED', `${positions - hired} poste(s) non pourvu(s) : indiquez la raison.`, [
        { field: 'reason' },
      ]);
    }
    const left = await tx.application.findMany({
      where: { ...ofRequest, status: { in: ['RECEIVED', 'PRESELECTED'] } },
      select: { id: true },
    });
    const now = new Date();
    await tx.application.updateMany({
      where: { id: { in: left.map((a) => a.id) } },
      data: { status: 'REFUSED', updatedAt: now },
    });
    await recordAudits(
      tx,
      left.map((application) => ({
        entityType: 'APPLICATION',
        entityId: application.id,
        action: 'REFUSED',
        status: 'REFUSED',
        reason: 'Clôture du recrutement',
        actorId: user.id,
        requestId: id,
      })),
    );
    await tx.interview.updateMany({
      where: { round: { requestId: id }, status: { in: ['PROPOSED', 'CONFIRMED', 'TO_RESCHEDULE'] } },
      data: { status: 'CANCELLED', candidateNotifiedAt: null, updatedAt: now },
    });
    await tx.offer.updateMany({
      where: { requestId: id, status: { not: 'CLOSED' } },
      data: { status: 'CLOSED', closedAt: now },
    });
    await tx.recruitmentRequest.update({ where: { id }, data: { closedAt: now } });
    await recordAudit(tx, {
      entityType: 'RECRUITMENT_REQUEST',
      entityId: id,
      action: 'CLOSED',
      status: 'CLOSED',
      reason,
      actorId: user.id,
      requestId: id,
    });
    await notify(tx, user, {
      users: [request.managerId],
      roles: ['RECRUITER', 'EVALUATION_COORDINATOR'],
      type: 'RECRUITMENT_CLOSED',
      message: `Le recrutement « ${request.title} » est clôturé : ${hired} poste(s) pourvu(s) sur ${positions}.`,
      requestId: id,
      entityId: id,
    });
    return { requestId: id, closedAt: now, hired, positions, refusedAtClosing: left.length };
  });
}
