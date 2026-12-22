import { AppError } from '../../lib/errors.js';
import { pageArgs, pageInfo } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { updateIfStatus } from '../../lib/workflow.js';
import { getHistory, getLastEntry, recordAudit } from '../audit/audit.service.js';
import { notify } from '../notifications/notifications.service.js';
import { createFirstProfile } from '../profiles/profiles.service.js';
import { findVisibleRequest, REQUEST_NOT_FOUND, visibleTo } from './requests.access.js';
import { findMissingFields } from './requests.completeness.js';

const ENTITY = 'RECRUITMENT_REQUEST';
const EDITABLE = ['DRAFT', 'RETURNED'];
const SEES_CANDIDATES = ['DRH', 'RECRUITER'];
const CANDIDATE_ENTITIES = ['APPLICATION', 'DOCUMENT', 'INTERVIEW', 'EVALUATION'];
const DECISION_LABELS = {
  APPROVED: 'est approuvée',
  RETURNED: "est à compléter (elle n'est pas refusée)",
  REFUSED: 'est refusée',
};
const DRH_DECISIONS = ['APPROVED', 'RETURNED', 'REFUSED'];

const include = {
  manager: { select: { id: true, firstName: true, lastName: true, department: true } },
  locations: { select: { id: true, city: true, positions: true }, orderBy: { city: 'asc' } },
  skills: { select: { id: true, name: true, level: true }, orderBy: [{ level: 'asc' }, { name: 'asc' }] },
};

const present = ({ managerId, ...request }) => ({
  ...request,
  positions: request.locations.reduce((total, location) => total + location.positions, 0),
  desiredStartDate: request.desiredStartDate?.toISOString().slice(0, 10) ?? null,
});

const presentWithMissing = (request) => ({
  ...present(request),
  missingFields: EDITABLE.includes(request.status) ? findMissingFields(request) : [],
});

const changeRequest = (tx, user, id, from, data) =>
  updateIfStatus(tx.recruitmentRequest, {
    where: { AND: [{ id }, visibleTo(user)] },
    from,
    data,
    missing: REQUEST_NOT_FOUND,
  });

export async function listRequests(user, { status, managerId, search, ...paging }) {
  const where = {
    AND: [
      visibleTo(user),
      { status, managerId, title: search && { contains: search, mode: 'insensitive' } },
    ],
  };
  const [rows, total] = await prisma.$transaction([
    prisma.recruitmentRequest.findMany({ where, include, ...pageArgs(paging) }),
    prisma.recruitmentRequest.count({ where }),
  ]);
  return { data: rows.map(present), pagination: pageInfo(paging, total) };
}

export async function getRequest(user, id) {
  const request = await findVisibleRequest(user, id, { include });
  const decided = DRH_DECISIONS.includes(request.status);
  return {
    ...presentWithMissing(request),
    // Lets the manager see at once why a request was returned or refused.
    lastDecision: decided ? await getLastEntry(ENTITY, id, DRH_DECISIONS) : null,
  };
}

/** The whole recruitment, from the request to the final decisions. */
export async function getRequestHistory(user, id) {
  const onlyId = { select: { id: true } };
  const { profiles, strategy, offer } = await findVisibleRequest(user, id, {
    select: { profiles: onlyId, strategy: onlyId, offer: onlyId },
  });
  return getHistory({
    entityIds: [id, ...profiles.map((p) => p.id), strategy?.id, offer?.id].filter(Boolean),
    requestId: id,
    where: {
      // Who opened which document is in the history of each application.
      action: { not: 'VIEWED' },
      // Reasons given about candidates are not for everyone.
      ...(!SEES_CANDIDATES.includes(user.role) && { entityType: { notIn: CANDIDATE_ENTITIES } }),
    },
  });
}

export async function createRequestIn(tx, user, { locations = [], skills = [], ...data }) {
  const request = await tx.recruitmentRequest.create({
    data: { ...data, managerId: user.id, locations: { create: locations }, skills: { create: skills } },
    include,
  });
  await recordAudit(tx, {
    entityType: ENTITY,
    entityId: request.id,
    action: 'CREATED',
    status: request.status,
    actorId: user.id,
  });
  return presentWithMissing(request);
}

export const createRequest = (user, data) =>
  prisma.$transaction((tx) => createRequestIn(tx, user, data));

export function updateRequest(user, id, { locations, skills, ...data }) {
  return prisma.$transaction(async (tx) => {
    await changeRequest(tx, user, id, EDITABLE, data);
    if (locations) {
      await tx.requestLocation.deleteMany({ where: { requestId: id } });
      await tx.requestLocation.createMany({
        data: locations.map((location) => ({ ...location, requestId: id })),
      });
    }
    if (skills) {
      await tx.requestSkill.deleteMany({ where: { requestId: id } });
      await tx.requestSkill.createMany({ data: skills.map((skill) => ({ ...skill, requestId: id })) });
    }
    const request = await tx.recruitmentRequest.findUniqueOrThrow({ where: { id }, include });
    await recordAudit(tx, {
      entityType: ENTITY,
      entityId: id,
      action: 'UPDATED',
      status: request.status,
      actorId: user.id,
    });
    return presentWithMissing(request);
  });
}

/** Drafts have never been submitted, so nobody else has seen them. */
export function deleteDraft(user, id) {
  return prisma.$transaction(async (tx) => {
    await changeRequest(tx, user, id, ['DRAFT'], {});
    await tx.recruitmentRequest.delete({ where: { id } });
    await recordAudit(tx, {
      entityType: ENTITY,
      entityId: id,
      action: 'DELETED',
      status: 'DRAFT',
      actorId: user.id,
    });
  });
}

export async function submitRequestIn(tx, user, id) {
  await changeRequest(tx, user, id, EDITABLE, { status: 'SUBMITTED', submittedAt: new Date() });
  // Checked on the locked row; throwing rolls the status change back.
  const request = await tx.recruitmentRequest.findUniqueOrThrow({ where: { id }, include });
  const missing = findMissingFields(request);
  if (missing.length) {
    throw new AppError(422, 'INCOMPLETE_REQUEST', 'La demande est incomplète.', missing);
  }
  await recordAudit(tx, {
    entityType: ENTITY,
    entityId: id,
    action: 'SUBMITTED',
    status: 'SUBMITTED',
    actorId: user.id,
  });
  await notify(tx, user, {
    roles: ['DRH'],
    type: 'REQUEST_SUBMITTED',
    message: `Nouvelle demande à examiner : « ${request.title} ».`,
    requestId: id,
    entityId: id,
  });
  return present(request);
}

export const submitRequest = (user, id) =>
  prisma.$transaction((tx) => submitRequestIn(tx, user, id));

/** decision: APPROVED, RETURNED or REFUSED */
export function decideRequest(user, id, decision, reason) {
  return prisma.$transaction(async (tx) => {
    await changeRequest(tx, user, id, ['SUBMITTED'], { status: decision });
    await recordAudit(tx, {
      entityType: ENTITY,
      entityId: id,
      action: decision,
      status: decision,
      reason,
      actorId: user.id,
    });
    const request = await tx.recruitmentRequest.findUniqueOrThrow({ where: { id }, include });
    if (decision === 'APPROVED') await createFirstProfile(tx, user, request);
    await notify(tx, user, {
      users: [request.managerId],
      roles: decision === 'APPROVED' ? ['RECRUITER'] : [],
      type: `REQUEST_${decision}`,
      message: `La demande « ${request.title} » ${DECISION_LABELS[decision]}.`,
      requestId: id,
      entityId: id,
    });
    return present(request);
  });
}
