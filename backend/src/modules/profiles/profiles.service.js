import { AppError, conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { updateIfStatus } from '../../lib/workflow.js';
import { getLastEntry, recordAudit } from '../audit/audit.service.js';
import { notify } from '../notifications/notifications.service.js';
import { findVisibleRequest } from '../requests/requests.access.js';
import { lockRecruitment } from '../requests/requests.lock.js';

const ENTITY = 'JOB_PROFILE';
const EDITABLE = ['DRAFT', 'RETURNED'];
const DECISIONS = ['APPROVED', 'RETURNED'];
const PROFILE_NOT_FOUND = 'Fiche de poste introuvable.';

export const profileInclude = {
  skills: { select: { id: true, name: true, level: true }, orderBy: [{ level: 'asc' }, { name: 'asc' }] },
};

const rules = [
  ['missions', (p) => p.missions.length === 0, 'Indiquez au moins une mission.'],
  ['qualifications', (p) => p.qualifications.length === 0, 'Indiquez au moins une qualification.'],
  [
    'skills',
    (p) => !p.skills.some((s) => s.level === 'ESSENTIAL'),
    'Indiquez au moins une compétence indispensable.',
  ],
];
const findMissingFields = (profile) =>
  rules.filter(([, isMissing]) => isMissing(profile)).map(([field, , message]) => ({ field, message }));

const present = (profile) => ({
  ...profile,
  missingFields: EDITABLE.includes(profile.status) ? findMissingFields(profile) : [],
});

const audit = (tx, user, profile, action, reason) =>
  recordAudit(tx, {
    entityType: ENTITY,
    entityId: profile.id,
    action,
    status: profile.status,
    reason,
    actorId: user.id,
  });

async function createVersion(tx, user, requestId, version, source) {
  const { title, missions, minExperienceYears, qualifications = [], skills } = source;
  const profile = await tx.jobProfile.create({
    data: {
      requestId,
      version,
      title,
      missions,
      minExperienceYears,
      qualifications,
      skills: { create: skills.map(({ name, level }) => ({ name, level })) },
    },
    include: profileInclude,
  });
  await audit(tx, user, profile, 'CREATED');
  return profile;
}

/** Called when the DRH approves a request, inside the same transaction. */
export const createFirstProfile = (tx, user, request) => createVersion(tx, user, request.id, 1, request);

/** The latest version, ready to be changed: refused once candidates are evaluated against it. */
async function lockLatest(tx, user, requestId) {
  await findVisibleRequest(user, requestId, { select: { id: true } }, tx);
  await lockRecruitment(tx, requestId);
  const grid = await tx.evaluationGrid.findUnique({ where: { requestId }, select: { lockedAt: true } });
  if (grid?.lockedAt) {
    throw conflict('GRID_LOCKED', "La fiche de poste ne peut plus changer : l'évaluation a commencé.");
  }
  const profile = await tx.jobProfile.findFirst({
    where: { requestId },
    orderBy: { version: 'desc' },
    include: profileInclude,
  });
  if (!profile) throw notFound(PROFILE_NOT_FOUND);
  return profile;
}

const reload = (tx, id) => tx.jobProfile.findUniqueOrThrow({ where: { id }, include: profileInclude });

const changeProfile = (tx, id, from, data) =>
  updateIfStatus(tx.jobProfile, { where: { id }, from, data, missing: PROFILE_NOT_FOUND });

export async function listVersions(user, requestId) {
  await findVisibleRequest(user, requestId, { select: { id: true } });
  const versions = await prisma.jobProfile.findMany({
    where: { requestId },
    orderBy: { version: 'desc' },
    include: profileInclude,
  });
  return versions.map(present);
}

/** `latest` is the version being worked on, `approved` is the one in force. */
export async function getProfile(user, requestId) {
  const versions = await listVersions(user, requestId);
  const latest = versions[0] ?? null;
  return {
    latest: latest && {
      ...latest,
      lastDecision: DECISIONS.includes(latest.status)
        ? await getLastEntry(ENTITY, latest.id, DECISIONS)
        : null,
    },
    approved: versions.find((p) => p.status === 'APPROVED') ?? null,
  };
}

export function updateProfile(user, requestId, { skills, ...data }) {
  return prisma.$transaction(async (tx) => {
    const { id } = await lockLatest(tx, user, requestId);
    await changeProfile(tx, id, EDITABLE, data);
    if (skills) {
      await tx.profileSkill.deleteMany({ where: { profileId: id } });
      await tx.profileSkill.createMany({ data: skills.map((skill) => ({ ...skill, profileId: id })) });
    }
    const profile = await reload(tx, id);
    await audit(tx, user, profile, 'UPDATED');
    return present(profile);
  });
}

export function submitProfile(user, requestId) {
  return prisma.$transaction(async (tx) => {
    const { id } = await lockLatest(tx, user, requestId);
    await changeProfile(tx, id, EDITABLE, { status: 'SUBMITTED' });
    // Checked on the locked row; throwing rolls the status change back.
    const profile = await reload(tx, id);
    const missing = findMissingFields(profile);
    if (missing.length) {
      throw new AppError(422, 'INCOMPLETE_PROFILE', 'La fiche de poste est incomplète.', missing);
    }
    await audit(tx, user, profile, 'SUBMITTED');
    await notify(tx, user, {
      roles: ['DRH'],
      type: 'PROFILE_SUBMITTED',
      message: `Fiche de poste à valider : « ${profile.title} » (version ${profile.version}).`,
      requestId,
      entityId: id,
    });
    return present(profile);
  });
}

/** decision: APPROVED or RETURNED */
export function decideProfile(user, requestId, decision, reason) {
  return prisma.$transaction(async (tx) => {
    const { id } = await lockLatest(tx, user, requestId);
    await changeProfile(tx, id, ['SUBMITTED'], { status: decision });
    if (decision === 'APPROVED') {
      const previous = await tx.jobProfile.findFirst({
        where: { requestId, status: 'APPROVED', id: { not: id } },
      });
      if (previous) {
        const superseded = await tx.jobProfile.update({
          where: { id: previous.id },
          data: { status: 'SUPERSEDED' },
        });
        await audit(tx, user, superseded, 'SUPERSEDED');
      }
    }
    const profile = await reload(tx, id);
    await audit(tx, user, profile, decision, reason);
    await notify(tx, user, {
      roles: ['RECRUITER'],
      type: `PROFILE_${decision}`,
      message: `Fiche de poste « ${profile.title} » ${decision === 'APPROVED' ? 'validée' : 'à corriger'}.`,
      requestId,
      entityId: id,
    });
    return present(profile);
  });
}

/** Two simultaneous calls cannot both succeed: (requestId, version) is unique. */
export function createNewVersion(user, requestId) {
  return prisma.$transaction(async (tx) => {
    const latest = await lockLatest(tx, user, requestId);
    if (latest.status !== 'APPROVED') {
      throw conflict('VERSION_IN_PROGRESS', `La version ${latest.version} n'est pas encore validée.`);
    }
    return present(await createVersion(tx, user, requestId, latest.version + 1, latest));
  });
}
