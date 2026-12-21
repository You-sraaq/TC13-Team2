import { conflict, notFound } from './errors.js';

/**
 * Updates one record only if it matches `where` and is still in one of the `from` statuses.
 * The conditional update locks the row, so of two simultaneous actions only the first succeeds.
 */
export async function updateIfStatus(delegate, { where, from, data = {}, missing }) {
  const { count } = await delegate.updateMany({
    where: { AND: [where, { status: { in: from } }] },
    data: { ...data, updatedAt: new Date() },
  });
  if (count > 0) return;
  const current = await delegate.findFirst({ where, select: { status: true } });
  if (!current) throw notFound(missing);
  throw conflict('INVALID_STATUS', `Action impossible au statut ${current.status}.`);
}
