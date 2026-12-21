/** Turns validated page, limit and sort values into Prisma arguments. */
export function pageArgs({ page, limit, sort }) {
  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  return {
    orderBy: [{ [field]: descending ? 'desc' : 'asc' }, { id: 'asc' }],
    skip: (page - 1) * limit,
    take: limit,
  };
}

export const pageInfo = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  pages: Math.ceil(total / limit),
});
