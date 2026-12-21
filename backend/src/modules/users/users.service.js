import bcrypt from 'bcryptjs';
import { conflict } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

/** The only user fields that may leave the API. */
export const publicUser = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  department: true,
  skills: true,
  isActive: true,
  createdAt: true,
};

export async function listUsers({ role, isActive, search, page, limit }) {
  const contains = search && { contains: search, mode: 'insensitive' };
  const where = {
    role,
    isActive,
    ...(contains && { OR: [{ firstName: contains }, { lastName: contains }, { email: contains }] }),
  };
  const [data, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: publicUser,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);
  return { data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function createUser({ password, ...data }) {
  const passwordHash = await bcrypt.hash(password, 10);
  return prisma.user.create({ data: { ...data, passwordHash }, select: publicUser });
}

export async function updateUser(actor, id, { password, ...data }) {
  const losesAccess = data.isActive === false || (data.role && data.role !== actor.role);
  if (id === actor.id && losesAccess) {
    throw conflict('SELF_LOCKOUT', 'Vous ne pouvez pas retirer vos propres droits.');
  }
  if (password) data.passwordHash = await bcrypt.hash(password, 10);
  return prisma.user.update({ where: { id }, data, select: publicUser });
}
