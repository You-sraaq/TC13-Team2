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

const auditData = ({ entityType, entityId, action, status, reason, actorId, requestId }) => ({
  entityType,
  entityId,
  action,
  status,
  reason,
  actorId,
  requestId,
  // Explicit date: inside a transaction, the database would give every entry the same one.
  createdAt: new Date(),
});

/** Always pass the transaction client, so the action and its trace are saved together. */
export const recordAudit = (tx, entry) => tx.auditLog.create({ data: auditData(entry) });

export const recordAudits = (tx, entries) => tx.auditLog.createMany({ data: entries.map(auditData) });

/** Entries about the given records, or attached to the given recruitment. */
export const getHistory = ({ entityIds, requestId, where = {} }) =>
  prisma.auditLog.findMany({
    where: { AND: [{ OR: [{ entityId: { in: entityIds } }, ...(requestId ? [{ requestId }] : [])] }, where] },
    select: auditFields,
    orderBy: { createdAt: 'asc' },
  });

export const getLastEntry = (entityType, entityId, actions) =>
  prisma.auditLog.findFirst({
    where: { entityType, entityId, action: { in: actions } },
    select: auditFields,
    orderBy: { createdAt: 'desc' },
  });
