import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { visibleApplications } from '../applications/applications.access.js';
import { visibleInterviews } from '../interviews/interviews.service.js';
import { visibleTo } from '../requests/requests.access.js';

const toCounts = (groups) => Object.fromEntries(groups.map((g) => [g.status, g._count]));
const groupByStatus = { by: ['status'], orderBy: { status: 'asc' }, _count: true };

const router = Router();

/** Counts of what the user may see, by status. */
router.get('/', requireAuth, async (req, res) => {
  const { user } = req;
  const interviews = visibleInterviews(user);
  const [requests, offers, applications, byInterview, upcomingInterviews, unread] = await prisma.$transaction([
    prisma.recruitmentRequest.groupBy({ ...groupByStatus, where: { AND: [visibleTo(user), { closedAt: null }] } }),
    prisma.offer.groupBy({ ...groupByStatus, where: { request: visibleTo(user) } }),
    prisma.application.groupBy({ ...groupByStatus, where: visibleApplications(user) }),
    prisma.interview.groupBy({ ...groupByStatus, where: interviews }),
    prisma.interview.count({
      where: { AND: [interviews, { status: { in: ['PROPOSED', 'CONFIRMED'] }, startsAt: { gt: new Date() } }] },
    }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  res.json({
    data: {
      openRequests: toCounts(requests),
      offers: toCounts(offers),
      applications: toCounts(applications),
      interviews: toCounts(byInterview),
      upcomingInterviews,
      unreadNotifications: unread,
    },
  });
});

export default router;
