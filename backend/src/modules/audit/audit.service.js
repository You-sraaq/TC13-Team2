import { prisma } from '../../lib/prisma.js';

const auditFields = {
  id: true,
  action: true,
  status: true,
  reason: true,
  createdAt: true,
  actor: { select: { id: true, firstName: true, lastName: true, role: true } },
};

/** Always pass the transaction client, so the action and its trace are saved together. */
export const recordAudit = (tx, { entityType, entityId, action, status, reason, actorId }) =>
  tx.auditLog.create({ data: { entityType, entityId, action, status, reason, actorId } });

export const getHistory = (entityType, entityId) =>
  prisma.auditLog.findMany({
    where: { entityType, entityId },
    select: auditFields,
    orderBy: { createdAt: 'asc' },
  });

export const getLastEntry = (entityType, entityId, actions) =>
  prisma.auditLog.findFirst({
    where: { entityType, entityId, action: { in: actions } },
    select: auditFields,
    orderBy: { createdAt: 'desc' },
  });
