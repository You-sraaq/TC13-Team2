import { createHash } from 'node:crypto';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { pageInfo } from '../../lib/pagination.js';
import { readPdf } from '../../lib/pdf.js';
import { prisma } from '../../lib/prisma.js';
import { deleteFile, storeFile } from '../../lib/storage.js';
import { excerpt, normalize } from '../../lib/text.js';
import { getHistory, recordAudit } from '../audit/audit.service.js';
import { lockRecruitment } from '../requests/requests.lock.js';
import { findVisibleApplication, visibleApplications } from './applications.access.js';

export const documentFields = {
  id: true,
  type: true,
  fileName: true,
  size: true,
  isReadable: true,
  indexedAt: true,
  createdAt: true,
};

const include = {
  candidate: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
  offer: { select: { id: true, title: true, requestId: true, requiredDocuments: true } },
  hiredLocation: { select: { id: true, city: true } },
  documents: { select: documentFields, orderBy: { type: 'asc' } },
  suggestions: { orderBy: { stage: 'asc' } },
  managerOpinion: true,
};

function present(user, application) {
  const { offerId, candidateId, hiredLocationId, suggestions, managerOpinion, documents, offer, ...rest } =
    application;
  const { requiredDocuments, ...offerSummary } = offer;
  const provided = documents.map((d) => d.type);
  return {
    ...rest,
    offer: offerSummary,
    documents,
    missingDocuments: requiredDocuments.filter((type) => !provided.includes(type)),
    // Evaluators judge without being influenced by earlier opinions.
    ...(user.role !== 'EVALUATOR' && {
      suggestions: suggestions.map(({ applicationId, ...suggestion }) => suggestion),
      managerOpinion,
    }),
  };
}

const orderings = {
  receivedAt: (direction) => [{ receivedAt: direction }, { id: 'asc' }],
  lastName: (direction) => [
    { candidate: { lastName: direction } },
    { candidate: { firstName: direction } },
    { id: 'asc' },
  ],
};

export async function listApplications(user, offerId, query) {
  const { status, search, stage, verdict, sort, page, limit } = query;
  const phrase = search && normalize(search.replace(/\s+/g, ' '));
  const where = {
    AND: [
      visibleApplications(user),
      { offerId, status },
      stage || verdict ? { suggestions: { some: { stage, verdict } } } : {},
      phrase
        ? {
            OR: [
              { documents: { some: { searchText: { contains: phrase } } } },
              {
                AND: search.split(/\s+/).map((word) => ({
                  OR: [
                    { candidate: { firstName: { contains: word, mode: 'insensitive' } } },
                    { candidate: { lastName: { contains: word, mode: 'insensitive' } } },
                  ],
                })),
              },
            ],
          }
        : {},
    ],
  };
  const descending = sort.startsWith('-');
  const orderBy = orderings[sort.replace('-', '')](descending ? 'desc' : 'asc');
  const [rows, total, byStatus] = await prisma.$transaction([
    prisma.application.findMany({ where, include, orderBy, skip: (page - 1) * limit, take: limit }),
    prisma.application.count({ where }),
    prisma.application.groupBy({
      by: ['status'],
      where: { AND: [visibleApplications(user), { offerId }] },
      orderBy: { status: 'asc' },
      _count: true,
    }),
  ]);
  const matches = phrase ? await findMatches(rows, phrase) : null;
  return {
    data: rows.map((row) => ({
      ...present(user, row),
      ...(matches && { matches: matches.get(row.id) ?? [] }),
    })),
    counts: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    pagination: pageInfo({ page, limit }, total),
  };
}

/** The passage found in each document of the page, by application. */
async function findMatches(rows, phrase) {
  const documents = await prisma.document.findMany({
    where: { applicationId: { in: rows.map((r) => r.id) }, searchText: { contains: phrase } },
    select: { id: true, applicationId: true, type: true, text: true, searchText: true },
  });
  const matches = new Map();
  for (const { id, applicationId, type, text, searchText } of documents) {
    const list = matches.get(applicationId) ?? [];
    list.push({ documentId: id, type, excerpt: excerpt(text, searchText, phrase) });
    matches.set(applicationId, list);
  }
  return matches;
}

export const getApplication = async (user, id) =>
  present(user, await findVisibleApplication(user, id, { include }));

/** Everything done to one application, including who opened its documents. */
export async function getApplicationHistory(user, id) {
  const { documents, interviews } = await findVisibleApplication(user, id, {
    select: { documents: { select: { id: true } }, interviews: { select: { id: true } } },
  });
  return getHistory({ entityIds: [id, ...documents.map((d) => d.id), ...interviews.map((i) => i.id)] });
}

/** Reads and stores the files first, so a slow PDF never holds a database transaction. */
async function withStoredFiles(uploads, save) {
  const files = [];
  try {
    for (const { type, fileName, buffer } of uploads) {
      const text = await readPdf(buffer, fileName);
      files.push({
        type,
        fileName,
        text,
        searchText: normalize(text),
        isReadable: text.length > 0,
        size: buffer.length,
        sha256: createHash('sha256').update(buffer).digest('hex'),
        storageKey: await storeFile(buffer),
      });
    }
    return await save(files);
  } catch (error) {
    await Promise.all(files.map((file) => deleteFile(file.storageKey)));
    throw error;
  }
}

async function resolveCandidate(tx, { candidateId, ...details }) {
  if (candidateId) {
    const candidate = await tx.candidate.findUnique({ where: { id: candidateId } });
    if (!candidate) throw notFound('Candidat introuvable.');
    return candidate;
  }
  // The same email is the same person, who may apply to several offers.
  const known = details.email && (await tx.candidate.findUnique({ where: { email: details.email } }));
  return known || tx.candidate.create({ data: details });
}

export async function createApplication(user, offerId, candidateData, uploads) {
  if (!uploads.some((file) => file.type === 'CV')) {
    throw new AppError(400, 'CV_REQUIRED', 'Le CV est obligatoire.', [{ field: 'CV' }]);
  }
  const offer = await prisma.offer.findUnique({ where: { id: offerId }, select: { requestId: true } });
  if (!offer) throw notFound('Offre introuvable.');
  return withStoredFiles(uploads, (files) =>
    prisma.$transaction(async (tx) => {
      await lockRecruitment(tx, offer.requestId);
      const { status } = await tx.offer.findUniqueOrThrow({ where: { id: offerId } });
      if (status !== 'PUBLISHED') throw conflict('OFFER_NOT_OPEN', "L'offre n'est pas publiée.");
      const candidate = await resolveCandidate(tx, candidateData);
      const key = { offerId, candidateId: candidate.id };
      if (await tx.application.findUnique({ where: { offerId_candidateId: key } })) {
        throw conflict('ALREADY_APPLIED', 'Ce candidat a déjà postulé à cette offre.');
      }
      const application = await tx.application.create({
        data: { ...key, documents: { create: files } },
        include,
      });
      await recordAudit(tx, {
        entityType: 'APPLICATION',
        entityId: application.id,
        action: 'CREATED',
        status: application.status,
        actorId: user.id,
        requestId: offer.requestId,
      });
      return present(user, application);
    }),
  );
}

/** Adds documents. A document of the same type replaces the previous one. */
export async function addDocuments(user, id, uploads) {
  if (!uploads.length) throw new AppError(400, 'NO_FILE', 'Aucun fichier reçu.');
  const found = await findVisibleApplication(user, id, { include: { offer: true } });
  const { requestId } = found.offer;
  const replaced = [];
  const result = await withStoredFiles(uploads, (files) =>
    prisma.$transaction(async (tx) => {
      await lockRecruitment(tx, requestId);
      const { status, rounds } = await tx.application.findUniqueOrThrow({
        where: { id },
        select: { status: true, rounds: { select: { id: true } } },
      });
      const types = files.map((file) => file.type);
      const old = await tx.document.findMany({ where: { applicationId: id, type: { in: types } } });
      if (old.length && rounds.length) {
        throw conflict('EVALUATION_STARTED', 'Un document déjà évalué ne peut plus être remplacé.');
      }
      await tx.document.deleteMany({ where: { id: { in: old.map((d) => d.id) } } });
      replaced.push(...old.map((d) => d.storageKey));
      for (const file of files) {
        const document = await tx.document.create({ data: { ...file, applicationId: id } });
        await recordAudit(tx, {
          entityType: 'DOCUMENT',
          entityId: document.id,
          action: old.some((d) => d.type === file.type) ? 'UPDATED' : 'CREATED',
          status,
          actorId: user.id,
          requestId,
        });
      }
      return present(user, await tx.application.findUniqueOrThrow({ where: { id }, include }));
    }),
  );
  await Promise.all(replaced.map(deleteFile));
  return result;
}

export async function updateCandidate(id, data) {
  const { count } = await prisma.candidate.updateMany({ where: { id }, data });
  if (!count) throw notFound('Candidat introuvable.');
  return prisma.candidate.findUniqueOrThrow({ where: { id } });
}

export async function getCandidate(id) {
  const candidate = await prisma.candidate.findUnique({
    where: { id },
    include: {
      applications: {
        select: { id: true, status: true, receivedAt: true, offer: { select: { id: true, title: true } } },
        orderBy: { receivedAt: 'desc' },
      },
    },
  });
  if (!candidate) throw notFound('Candidat introuvable.');
  return candidate;
}

