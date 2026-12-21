import { AppError, conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getHistory, getLastEntry, recordAudit } from '../audit/audit.service.js';
import { findMissingFields } from './requests.completeness.js';

const ENTITY = 'RECRUITMENT_REQUEST';
const EDITABLE = ['DRAFT', 'RETURNED'];
const DRH_DECISIONS = ['APPROVED', 'RETURNED', 'REFUSED'];

const include = {
  manager: { select: { id: true, firstName: true, lastName: true, department: true } },
  locations: { select: { id: true, city: true, positions: true }, orderBy: { city: 'asc' } },
  skills: { select: { id: true, name: true, level: true }, orderBy: [{ level: 'asc' }, { name: 'asc' }] },
};

/** Which requests each role may see. Anything outside this filter answers 404. */
function visibleTo(user) {
  switch (user.role) {
    case 'MANAGER':
      return { managerId: user.id };
    case 'DRH':
      return { status: { not: 'DRAFT' } };
    case 'RECRUITER':
      return { status: 'APPROVED' };
    default:
      return { id: { in: [] } };
  }
}

const present = ({ managerId, ...request }) => ({
  ...request,
  positions: request.locations.reduce((total, location) => total + location.positions, 0),
  desiredStartDate: request.desiredStartDate?.toISOString().slice(0, 10) ?? null,
});

const presentWithMissing = (request) => ({
  ...present(request),
  missingFields: EDITABLE.includes(request.status) ? findMissingFields(request) : [],
});

async function findVisible(user, id) {
  const request = await prisma.recruitmentRequest.findFirst({
    where: { AND: [{ id }, visibleTo(user)] },
    include,
  });
  if (!request) throw notFound('Demande introuvable.');
  return request;
}

/**
 * Changes a request only if it is visible to the user and still in one of the `from` statuses.
 * The conditional update locks the row, so of two simultaneous actions only the first succeeds.
 */
async function updateIfStatus(tx, user, id, from, data) {
  const { count } = await tx.recruitmentRequest.updateMany({
    where: { AND: [{ id }, visibleTo(user), { status: { in: from } }] },
    data: { ...data, updatedAt: new Date() },
  });
  if (count === 1) return;
  const current = await tx.recruitmentRequest.findFirst({
    where: { AND: [{ id }, visibleTo(user)] },
    select: { status: true },
  });
  if (!current) throw notFound('Demande introuvable.');
  throw conflict('INVALID_STATUS', `Action impossible : la demande est au statut ${current.status}.`);
}

export async function listRequests(user, { status, managerId, search, sort, page, limit }) {
  const where = {
    AND: [
      visibleTo(user),
      { status, managerId, title: search && { contains: search, mode: 'insensitive' } },
    ],
  };
  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  const [rows, total] = await prisma.$transaction([
    prisma.recruitmentRequest.findMany({
      where,
      include,
      orderBy: [{ [field]: descending ? 'desc' : 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.recruitmentRequest.count({ where }),
  ]);
  return { data: rows.map(present), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function getRequest(user, id) {
  const request = await findVisible(user, id);
  const decided = DRH_DECISIONS.includes(request.status);
  return {
    ...presentWithMissing(request),
    // Lets the manager see at once why a request was returned or refused.
    lastDecision: decided ? await getLastEntry(ENTITY, id, DRH_DECISIONS) : null,
  };
}

export async function getRequestHistory(user, id) {
  await findVisible(user, id);
  return getHistory(ENTITY, id);
}

export function createRequest(user, { locations = [], skills = [], ...data }) {
  return prisma.$transaction(async (tx) => {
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
  });
}

export function updateRequest(user, id, { locations, skills, ...data }) {
  return prisma.$transaction(async (tx) => {
    await updateIfStatus(tx, user, id, EDITABLE, data);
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
    await updateIfStatus(tx, user, id, ['DRAFT'], {});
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

export function submitRequest(user, id) {
  return prisma.$transaction(async (tx) => {
    await updateIfStatus(tx, user, id, EDITABLE, { status: 'SUBMITTED', submittedAt: new Date() });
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
    return present(request);
  });
}

/** decision: APPROVED, RETURNED or REFUSED */
export function decideRequest(user, id, decision, reason) {
  return prisma.$transaction(async (tx) => {
    await updateIfStatus(tx, user, id, ['SUBMITTED'], { status: decision });
    await recordAudit(tx, {
      entityType: ENTITY,
      entityId: id,
      action: decision,
      status: decision,
      reason,
      actorId: user.id,
    });
    return present(await tx.recruitmentRequest.findUniqueOrThrow({ where: { id }, include }));
  });
}
