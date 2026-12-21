import { prisma } from '../../lib/prisma.js';

const auditFields = {
  id: true,
  entityType: true,
  entityId: true,
  action: true,
  status: true,
  reason: true,
  createdAt: true,
  actor: { select: { id: true, firstName: true, lastName: true, role: true } },
};

/** Always pass the transaction client, so the action and its trace are saved together. */
export const recordAudit = (tx, { entityType, entityId, action, status, reason, actorId }) =>
  tx.auditLog.create({
    // Explicit date: inside a transaction, the database would give every entry the same one.
    data: { entityType, entityId, action, status, reason, actorId, createdAt: new Date() },
  });

export const getHistory = (entityIds) =>
  prisma.auditLog.findMany({
    where: { entityId: { in: entityIds } },
    select: auditFields,
    orderBy: { createdAt: 'asc' },
  });

export const getLastEntry = (entityType, entityId, actions) =>
  prisma.auditLog.findFirst({
    where: { entityType, entityId, action: { in: actions } },
    select: auditFields,
    orderBy: { createdAt: 'desc' },
  });
