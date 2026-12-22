import { notFound } from '../../lib/errors.js';
import { pageInfo } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';

/**
 * Notifies users, given by id (`users`) or by role (`roles`), inside the caller's transaction.
 * The author of the action is never notified of it.
 */
export async function notify(tx, actor, { users = [], roles = [], type, message, requestId, entityId }) {
  const ids = new Set(users);
  if (roles.length) {
    const byRole = await tx.user.findMany({
      where: { role: { in: roles }, isActive: true },
      select: { id: true },
    });
    byRole.forEach(({ id }) => ids.add(id));
  }
  ids.delete(actor.id);
  if (!ids.size) return;
  await tx.notification.createMany({
    data: [...ids].map((userId) => ({ userId, type, message, requestId, entityId })),
  });
}

export async function listNotifications(user, { unread, page, limit }) {
  const where = { userId: user.id, ...(unread && { readAt: null }) };
  const [data, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      omit: { userId: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return { data, unreadCount, pagination: pageInfo({ page, limit }, total) };
}

export async function markRead(user, id) {
  const { count } = await prisma.notification.updateMany({
    where: { id, userId: user.id },
    data: { readAt: new Date() },
  });
  if (!count) throw notFound('Notification introuvable.');
}

export const markAllRead = (user) =>
  prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
