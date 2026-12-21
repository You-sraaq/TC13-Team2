import { AppError, notFound } from '../../lib/errors.js';
import { pageArgs, pageInfo } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { updateIfStatus } from '../../lib/workflow.js';
import { recordAudit } from '../audit/audit.service.js';
import { profileInclude } from '../profiles/profiles.service.js';
import { findVisibleRequest, visibleTo } from '../requests/requests.access.js';
import { lockRecruitment } from '../requests/requests.lock.js';

const OFFER_NOT_FOUND = 'Offre introuvable.';

const include = {
  request: {
    select: {
      id: true,
      desiredStartDate: true,
      manager: { select: { id: true, firstName: true, lastName: true, department: true } },
      locations: { select: { city: true, positions: true }, orderBy: { city: 'asc' } },
    },
  },
  profile: { include: profileInclude },
};

/** Locations come from the request; the offer has no location of its own. */
const present = ({ request, ...offer }) => ({
  ...offer,
  manager: request.manager,
  desiredStartDate: request.desiredStartDate?.toISOString().slice(0, 10) ?? null,
  locations: request.locations,
  positions: request.locations.reduce((total, location) => total + location.positions, 0),
  // A newer profile has been approved since; saving the offer again links it to that version.
  isOutdated: offer.status === 'PUBLISHED' && offer.profile?.status === 'SUPERSEDED',
});

const approvedProfile = (tx, requestId) =>
  tx.jobProfile.findFirst({ where: { requestId, status: 'APPROVED' }, select: { id: true } });

async function finish(tx, user, id, action) {
  const offer = await tx.offer.findUniqueOrThrow({ where: { id }, include });
  await recordAudit(tx, {
    entityType: 'OFFER',
    entityId: id,
    action,
    status: offer.status,
    actorId: user.id,
  });
  return present(offer);
}

const changeOffer = (tx, user, id, from, data) =>
  updateIfStatus(tx.offer, {
    where: { id, request: visibleTo(user) },
    from,
    data,
    missing: OFFER_NOT_FOUND,
  });

export async function listOffers(user, { status, requestId, search, ...paging }) {
  const where = {
    request: visibleTo(user),
    status,
    requestId,
    title: search && { contains: search, mode: 'insensitive' },
  };
  const [rows, total] = await prisma.$transaction([
    prisma.offer.findMany({ where, include, ...pageArgs(paging) }),
    prisma.offer.count({ where }),
  ]);
  return { data: rows.map(present), pagination: pageInfo(paging, total) };
}

export async function getOffer(user, id) {
  const offer = await prisma.offer.findFirst({ where: { id, request: visibleTo(user) }, include });
  if (!offer) throw notFound(OFFER_NOT_FOUND);
  return present(offer);
}

export function saveOffer(user, requestId, data) {
  return prisma.$transaction(async (tx) => {
    await findVisibleRequest(user, requestId, { select: { id: true } }, tx);
    await lockRecruitment(tx, requestId);
    const offer = await tx.offer.findUnique({ where: { requestId } });
    if (!offer) {
      const created = await tx.offer.create({ data: { ...data, requestId } });
      return finish(tx, user, created.id, 'CREATED');
    }
    await changeOffer(tx, user, offer.id, ['DRAFT', 'PUBLISHED'], data);
    // Read again now that the row is locked: it may just have been published.
    const { status } = await tx.offer.findUniqueOrThrow({ where: { id: offer.id } });
    if (status === 'PUBLISHED') {
      const profile = await approvedProfile(tx, requestId);
      await tx.offer.update({ where: { id: offer.id }, data: { profileId: profile.id } });
    }
    return finish(tx, user, offer.id, 'UPDATED');
  });
}

export function publishOffer(user, id) {
  return prisma.$transaction(async (tx) => {
    await changeOffer(tx, user, id, ['DRAFT'], { status: 'PUBLISHED', publishedAt: new Date() });
    // Throwing rolls the status change back.
    const { requestId } = await tx.offer.findUniqueOrThrow({ where: { id } });
    const profile = await approvedProfile(tx, requestId);
    const strategy = await tx.searchStrategy.findFirst({ where: { requestId, status: 'APPROVED' } });
    const missing = [
      !profile && { field: 'profile', message: "La fiche de poste n'est pas encore validée par la DRH." },
      !strategy && { field: 'strategy', message: "La stratégie n'est pas encore validée par la DRH." },
    ].filter(Boolean);
    if (missing.length) {
      throw new AppError(422, 'NOT_READY_TO_PUBLISH', "L'offre ne peut pas encore être publiée.", missing);
    }
    await tx.offer.update({ where: { id }, data: { profileId: profile.id } });
    return finish(tx, user, id, 'PUBLISHED');
  });
}

export function closeOffer(user, id) {
  return prisma.$transaction(async (tx) => {
    await changeOffer(tx, user, id, ['PUBLISHED'], { status: 'CLOSED', closedAt: new Date() });
    return finish(tx, user, id, 'CLOSED');
  });
}
