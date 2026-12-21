import { conflict } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import { findVisibleRequest } from '../requests/requests.access.js';
import { lockRecruitment } from '../requests/requests.lock.js';

const include = {
  criteria: { omit: { gridId: true }, orderBy: { position: 'asc' } },
  profile: { select: { id: true, version: true } },
};

/** While there is no grid, proposes one criterion per skill of the approved profile. */
export async function getGrid(user, requestId) {
  await findVisibleRequest(user, requestId, { select: { id: true } });
  const grid = await prisma.evaluationGrid.findUnique({ where: { requestId }, include });
  if (grid) return { grid, proposedCriteria: [] };
  const profile = await prisma.jobProfile.findFirst({
    where: { requestId, status: 'APPROVED' },
    select: { skills: { select: { name: true, level: true }, orderBy: [{ level: 'asc' }, { name: 'asc' }] } },
  });
  const proposedCriteria = (profile?.skills ?? []).map(({ name, level }) => ({
    name,
    level,
    weight: level === 'ESSENTIAL' ? 5 : 2,
  }));
  return { grid: null, proposedCriteria };
}

export function saveGrid(user, requestId, { criteria }) {
  return prisma.$transaction(async (tx) => {
    const request = await findVisibleRequest(user, requestId, { select: { status: true } }, tx);
    if (request.status !== 'APPROVED') {
      throw conflict('INVALID_STATUS', `Action impossible au statut ${request.status}.`);
    }
    await lockRecruitment(tx, requestId);
    const existing = await tx.evaluationGrid.findUnique({ where: { requestId } });
    if (existing?.lockedAt) {
      throw conflict('GRID_LOCKED', 'La grille est verrouillée depuis la planification du premier entretien.');
    }
    if (existing) await tx.criterion.deleteMany({ where: { gridId: existing.id } });
    const data = {
      updatedAt: new Date(),
      criteria: { create: criteria.map((criterion, position) => ({ ...criterion, position })) },
    };
    const grid = await tx.evaluationGrid.upsert({
      where: { requestId },
      create: { ...data, requestId },
      update: data,
      include,
    });
    await recordAudit(tx, {
      entityType: 'EVALUATION_GRID',
      entityId: grid.id,
      action: existing ? 'UPDATED' : 'CREATED',
      status: 'DRAFT',
      actorId: user.id,
      requestId,
    });
    return grid;
  });
}
