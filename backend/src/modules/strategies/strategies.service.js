import { prisma } from '../../lib/prisma.js';
import { updateIfStatus } from '../../lib/workflow.js';
import { getLastEntry, recordAudit } from '../audit/audit.service.js';
import { findVisibleRequest } from '../requests/requests.access.js';

const ENTITY = 'SEARCH_STRATEGY';
const EDITABLE = ['DRAFT', 'RETURNED'];
const DECISIONS = ['APPROVED', 'RETURNED'];

async function changeStrategy(tx, user, requestId, { from, data, action, reason }) {
  await updateIfStatus(tx.searchStrategy, {
    where: { requestId },
    from,
    data,
    missing: 'Stratégie de recherche introuvable.',
  });
  const strategy = await tx.searchStrategy.findUniqueOrThrow({ where: { requestId } });
  await recordAudit(tx, {
    entityType: ENTITY,
    entityId: strategy.id,
    action,
    status: strategy.status,
    reason,
    actorId: user.id,
  });
  return strategy;
}

const checkAccess = (tx, user, requestId) =>
  findVisibleRequest(user, requestId, { select: { id: true } }, tx);

/** Null when the recruiter has not proposed a strategy yet. */
export async function getStrategy(user, requestId) {
  const { strategy } = await findVisibleRequest(user, requestId, { select: { strategy: true } });
  if (!strategy) return null;
  return {
    ...strategy,
    lastDecision: DECISIONS.includes(strategy.status)
      ? await getLastEntry(ENTITY, strategy.id, DECISIONS)
      : null,
  };
}

export function saveStrategy(user, requestId, data) {
  return prisma.$transaction(async (tx) => {
    const { strategy } = await findVisibleRequest(user, requestId, { select: { strategy: true } }, tx);
    if (strategy) {
      return changeStrategy(tx, user, requestId, { from: EDITABLE, data, action: 'UPDATED' });
    }
    const created = await tx.searchStrategy.create({ data: { ...data, requestId } });
    await recordAudit(tx, {
      entityType: ENTITY,
      entityId: created.id,
      action: 'CREATED',
      status: created.status,
      actorId: user.id,
    });
    return created;
  });
}

export function submitStrategy(user, requestId) {
  return prisma.$transaction(async (tx) => {
    await checkAccess(tx, user, requestId);
    const change = { from: EDITABLE, data: { status: 'SUBMITTED' }, action: 'SUBMITTED' };
    return changeStrategy(tx, user, requestId, change);
  });
}

/** decision: APPROVED or RETURNED */
export function decideStrategy(user, requestId, decision, reason) {
  return prisma.$transaction(async (tx) => {
    await checkAccess(tx, user, requestId);
    const change = { from: ['SUBMITTED'], data: { status: decision }, action: decision, reason };
    return changeStrategy(tx, user, requestId, change);
  });
}
