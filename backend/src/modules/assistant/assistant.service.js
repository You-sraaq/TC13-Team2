import { env } from '../../config/env.js';
import { callAi } from '../../lib/ai-client.js';
import { conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { createRequestIn, submitRequestIn } from '../requests/requests.service.js';
import { toRequest } from './sheet.js';

const PATH = '/api/recruitment-requests';
// The model may be retried several times before the chatbot answers.
const MODEL_TIMEOUT = 150_000;
const STATUSES = { in_progress: 'IN_PROGRESS', review: 'REVIEW', ready_for_drh: 'CONFIRMED' };

const include = { request: { select: { id: true, title: true, status: true } } };

const callChatbot = (user, path, options) =>
  callAi(env.CHATBOT_URL, PATH + path, { token: user.token, ...options });

async function findSession(user, id) {
  const session = await prisma.assistantSession.findFirst({ where: { id, managerId: user.id }, include });
  if (!session) throw notFound('Conversation introuvable.');
  return session;
}

const present = (session, remote, reply) => ({
  id: session.id,
  status: STATUSES[remote.status],
  ...(reply && { reply }),
  sheet: remote.draft,
  missingFields: remote.missingFields,
  request: session.request,
});

/**
 * Creates our request from a confirmed sheet, once only, and sends it to the DRH if nothing is
 * missing. Otherwise it stays a draft: the start date and experience are optional for the chatbot.
 */
function importSheet(user, id, sheet) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.assistantSession.updateMany({
      where: { id, importedAt: null },
      data: { importedAt: new Date() },
    });
    if (count) {
      const request = await createRequestIn(tx, user, toRequest(sheet));
      await tx.assistantSession.update({ where: { id }, data: { requestId: request.id } });
      if (!request.missingFields.length) await submitRequestIn(tx, user, request.id);
    }
    return tx.assistantSession.findUniqueOrThrow({ where: { id }, include });
  });
}

/** Managers can also confirm by writing it, so every answer may carry a confirmed sheet. */
async function sync(user, session, remote, reply) {
  const mustImport = remote.status === 'ready_for_drh' && !session.importedAt;
  const current = mustImport ? await importSheet(user, session.id, remote.finalSheet) : session;
  return present(current, remote, reply);
}

/** One change at a time: the chatbot would lose one of two simultaneous messages. */
const busy = new Set();
async function whileLocked(id, action) {
  if (busy.has(id)) throw conflict('ASSISTANT_BUSY', "L'assistant répond encore au message précédent.");
  busy.add(id);
  try {
    return await action();
  } finally {
    busy.delete(id);
  }
}

export async function startSession(user) {
  const { request: remote, reply } = await callChatbot(user, '/sessions', {
    method: 'POST',
    body: { department: user.department },
  });
  const session = await prisma.assistantSession.create({
    data: { id: remote.id, managerId: user.id },
    include,
  });
  return present(session, remote, reply);
}

export const listSessions = (user) =>
  prisma.assistantSession.findMany({
    where: { managerId: user.id },
    omit: { managerId: true, requestId: true },
    include,
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

/** Also finishes the import if it failed after the confirmation. */
export async function getSession(user, id) {
  const session = await findSession(user, id);
  const { request: remote } = await callChatbot(user, `/${id}`);
  return sync(user, session, remote);
}

export async function listMessages(user, id) {
  await findSession(user, id);
  const { messages } = await callChatbot(user, `/sessions/${id}/messages`);
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ id: m.id, role: m.role.toUpperCase(), content: m.content, createdAt: m.createdAt }));
}

export async function sendMessage(user, id, { message }) {
  const session = await findSession(user, id);
  return whileLocked(id, async () => {
    const { request: remote, reply } = await callChatbot(user, `/sessions/${id}/messages`, {
      method: 'POST',
      body: { message },
      timeout: MODEL_TIMEOUT,
    });
    return sync(user, session, remote, reply);
  });
}

export async function updateSheet(user, id, updates) {
  const session = await findSession(user, id);
  return whileLocked(id, async () => {
    const { request: remote, reply } = await callChatbot(user, `/${id}`, { method: 'PATCH', body: { updates } });
    return present(session, remote, reply);
  });
}

export async function confirmSheet(user, id) {
  const session = await findSession(user, id);
  return whileLocked(id, async () => {
    try {
      const { request: remote } = await callChatbot(user, `/${id}/confirm`, {
        method: 'POST',
        body: { confirmed: true },
      });
      return await sync(user, session, remote);
    } catch (error) {
      // Confirmed earlier, but maybe not imported: reading the session finishes the job.
      if (error.code === 'ALREADY_CONFIRMED') return getSession(user, id);
      throw error;
    }
  });
}
