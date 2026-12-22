// Fills the app with three demo recruitments, played through the API by the seeded accounts, so
// every rule, history line and notification is real. Running it again starts them over.
// Usage: npm run db:demo (after npm run db:seed). Nobody should use the app while it runs.
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { deleteFile } from '../src/lib/storage.js';
import { signToken } from '../src/modules/auth/token.js';
import { createRequest } from '../src/modules/requests/requests.service.js';

// Fixed ids, so that the demo recruitments can always be found and started over.
const IDS = {
  client: 'de300000-0000-4000-8000-000000000001',
  data: 'de300000-0000-4000-8000-000000000002',
  web: 'de300000-0000-4000-8000-000000000003',
};
const CANDIDATE_DOMAIN = '@exemple.test';
const EVALUATORS = ['yacine', 'amel', 'lina', 'mehdi'];
const HOUR = 3_600_000;

/** A date in Algeria (UTC+1), counted in days from today. */
function day(offset, hour = 9, minute = 0) {
  const today = new Date(Date.now() + HOUR);
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset, hour - 1, minute),
  );
}

// ----- Calls to the API, as each person -----

let base;
const people = {};

async function api(who, method, path, body) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: {
      authorization: `Bearer ${people[who].token}`,
      ...(body && !form && { 'content-type': 'application/json' }),
    },
    body: form ? body : body && JSON.stringify(body),
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new Error(`${method} ${path} as ${who}: ${response.status} ${JSON.stringify(result?.error)}`);
  }
  return result?.data;
}

async function loadPeople() {
  for (const name of ['nassim', 'samira', 'ines', 'karim', ...EVALUATORS]) {
    const user = await prisma.user.findUnique({
      where: { email: `${name}@doxa.test` },
    });
    if (!user?.isActive) throw new Error(`Account ${name}@doxa.test is missing: run npm run db:seed first.`);
    people[name] = { ...user, token: signToken(user.id) };
  }
}

// ----- Timeline -----
// The story happens in a few minutes. Afterwards, every row written during a step is moved to the
// date of that step, so that the history reads as weeks of work.

const steps = [];
let skew = 0;
let pause = 0;

/** Difference between the database clock and ours: rows get times from both. */
async function measureClock() {
  const samples = [];
  for (let i = 0; i < 3; i++) {
    const before = Date.now();
    const [{ now }] = await prisma.$queryRaw`SELECT clock_timestamp() AS now`;
    samples.push(now.getTime() - (before + Date.now()) / 2);
  }
  skew = Math.round(samples.sort((a, b) => a - b)[1]);
  pause = Math.abs(skew) + 300;
}

/** Starts a step of the story, at the given date. */
async function step(when) {
  steps.push({ start: Date.now() + Math.max(skew, 0) + 50, when });
  await sleep(pause);
}

// Interviews can only be booked in the future: they are booked there, then moved back with
// the free slots they use.
const moves = [];
const slotMoves = [];

// ----- Starting over -----

async function reset() {
  const requestIds = Object.values(IDS);
  const applications = await prisma.application.findMany({
    where: { offer: { requestId: { in: requestIds } } },
    select: { id: true, documents: { select: { storageKey: true } } },
  });
  const applicationIds = applications.map((a) => a.id);
  const inRequests = { requestId: { in: requestIds } };
  const ofApplications = { applicationId: { in: applicationIds } };
  await prisma.$transaction(
    async (tx) => {
      await tx.evaluation.deleteMany({
        where: { assignment: { interview: ofApplications } },
      });
      await tx.interview.deleteMany({ where: ofApplications });
      await tx.evaluationRound.deleteMany({ where: inRequests });
      await tx.document.deleteMany({ where: ofApplications });
      await tx.application.deleteMany({
        where: { id: { in: applicationIds } },
      });
      await tx.candidate.deleteMany({
        where: {
          email: { endsWith: CANDIDATE_DOMAIN },
          applications: { none: {} },
        },
      });
      await tx.offer.deleteMany({ where: inRequests });
      await tx.evaluationGrid.deleteMany({ where: inRequests });
      await tx.searchStrategy.deleteMany({ where: inRequests });
      await tx.jobProfile.deleteMany({ where: inRequests });
      const related = {
        OR: [inRequests, { entityId: { in: [...requestIds, ...applicationIds] } }],
      };
      await tx.auditLog.deleteMany({ where: related });
      await tx.notification.deleteMany({ where: related });
      await tx.recruitmentRequest.deleteMany({
        where: { id: { in: requestIds } },
      });
      // The free slots of the demo evaluators, around the dates of the story.
      await tx.availability.deleteMany({
        where: {
          evaluator: { email: { in: EVALUATORS.map((e) => `${e}@doxa.test`) } },
          startsAt: { gte: day(-70), lt: day(8) },
        },
      });
    },
    { maxWait: 15_000, timeout: 60_000 },
  );
  await Promise.all(applications.flatMap((a) => a.documents.map((d) => deleteFile(d.storageKey))));
  return applications.length;
}

// ----- Helpers for the story -----

async function newRequest(id, data, when) {
  await step(when);
  await createRequest(people.nassim, { id, ...data });
  await api('nassim', 'POST', `/requests/${id}/submit`);
}

/** Approval, job profile, search strategy, published offer. */
async function prepareOffer(id, { qualifications, strategy, offer }, startDay) {
  await step(day(startDay, 10, 15));
  const { locations } = await api('samira', 'POST', `/requests/${id}/approve`);
  await step(day(startDay + 1, 11));
  await api('ines', 'PATCH', `/requests/${id}/profile`, { qualifications });
  await api('ines', 'POST', `/requests/${id}/profile/submit`);
  await step(day(startDay + 1, 15, 30));
  await api('samira', 'POST', `/requests/${id}/profile/approve`);
  await step(day(startDay + 2, 10));
  await api('ines', 'PUT', `/requests/${id}/strategy`, strategy);
  await api('ines', 'POST', `/requests/${id}/strategy/submit`);
  await step(day(startDay + 2, 14, 30));
  await api('samira', 'POST', `/requests/${id}/strategy/approve`);
  await step(day(startDay + 3, 9, 30));
  const { id: offerId } = await api('ines', 'PUT', `/requests/${id}/offer`, offer);
  await api('ines', 'POST', `/offers/${offerId}/publish`);
  return { offerId, locations };
}

async function apply(offerId, [file, firstName, lastName, phone]) {
  const form = new FormData();
  const email = `${firstName}.${lastName}`
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, '-')
    .toLowerCase();
  form.append('firstName', firstName);
  form.append('lastName', lastName);
  form.append('email', email + CANDIDATE_DOMAIN);
  form.append('phone', phone);
  const pdf = await readFile(new URL(`demo-cvs/${file}.pdf`, import.meta.url));
  form.append('CV', new Blob([pdf], { type: 'application/pdf' }), `CV ${firstName} ${lastName}.pdf`);
  return (await api('ines', 'POST', `/offers/${offerId}/applications`, form)).id;
}

/** A free day in the future for each [day, day of the story it is moved to]. */
async function freeDays(who, days) {
  await api(who, 'POST', '/availability', {
    slots: days.map(([d]) => ({ startsAt: day(d, 8), endsAt: day(d, 18) })),
  });
  for (const [d, actual] of days)
    slotMoves.push({
      who,
      startsAt: day(d, 8),
      by: day(d, 8) - day(actual, 8),
    });
}

/** Books an interview in the future, confirmed by the candidate, to be moved back to `actual`. */
async function interview(applicationId, { type, at, actual, evaluators, place, preparation, questions }) {
  const created = await api('karim', 'POST', '/interviews', {
    applicationId,
    type,
    startsAt: at,
    durationMinutes: 60,
    place,
    preparation,
    suggestedQuestions: questions,
    evaluators: evaluators.map(([who, criterionIds]) => ({
      evaluatorId: people[who].id,
      criterionIds,
    })),
  });
  moves.push({ interviewId: created.id, by: at - actual });
  return created.id;
}

async function confirmWithCandidate(interviewId) {
  await api('karim', 'POST', `/interviews/${interviewId}/candidate-notified`);
  await api('karim', 'POST', `/interviews/${interviewId}/candidate-reply`, {
    reply: 'CONFIRMED',
  });
}

/** scores: { criterionName: [value, comment] } */
async function evaluate(who, interviewId, criteria, comment, scores) {
  await api(who, 'PUT', `/interviews/${interviewId}/evaluation`, {
    comment,
    scores: Object.entries(scores).map(([name, [value, note]]) => ({
      criterionId: criteria[name],
      value,
      comment: note,
    })),
  });
  await api(who, 'POST', `/interviews/${interviewId}/evaluation/submit`);
}

const opinion = (who, applicationId, verdict, comment) =>
  api(who, 'PUT', `/applications/${applicationId}/final-opinion`, {
    verdict,
    comment,
  });

async function saveGrid(id, criteria) {
  const grid = await api('nassim', 'PUT', `/requests/${id}/grid`, {
    criteria: criteria.map(([name, level, weight]) => ({
      name,
      level,
      weight,
    })),
  });
  return Object.fromEntries(grid.criteria.map((c) => [c.name, c.id]));
}

// ----- Recruitment 2: data analyst, finished -----

async function dataAnalyst() {
  const id = IDS.data;
  await newRequest(
    id,
    {
      title: 'Analyste de données commerciales',
      justification:
        'La direction commerciale suit ses ventes dans des fichiers Excel envoyés par chaque agence. Un analyste est nécessaire pour centraliser les données, construire les tableaux de bord et automatiser les rapports mensuels.',
      missions: [
        'Centraliser les données de vente des agences dans PostgreSQL',
        'Construire et maintenir les tableaux de bord Power BI de la direction',
        'Automatiser les rapports mensuels',
        'Présenter les résultats aux responsables commerciaux',
      ],
      locations: [{ city: 'Oran', positions: 1 }],
      minExperienceYears: 2,
      desiredStartDate: day(30),
      skills: [
        { name: 'SQL', level: 'ESSENTIAL' },
        { name: 'Power BI', level: 'ESSENTIAL' },
        { name: 'Français professionnel', level: 'ESSENTIAL' },
        { name: 'Python', level: 'TRAINABLE' },
      ],
    },
    day(-62, 9, 10),
  );
  const { offerId, locations } = await prepareOffer(
    id,
    {
      qualifications: ['Bac+5 en statistique, informatique décisionnelle ou équivalent'],
      strategy: {
        channels: ['JOB_PLATFORM', 'PROFESSIONAL_NETWORK'],
        justification: 'Profil technique rare en interne : annonce sur les sites emploi et sur LinkedIn.',
      },
      offer: {
        title: 'Analyste de données commerciales (H/F) - Oran',
        content:
          "Rattaché(e) à la direction commerciale, vous centralisez les données de vente des agences, construisez les tableaux de bord Power BI et automatisez les rapports mensuels.\n\nProfil : 2 ans d'expérience minimum, maîtrise de SQL et de Power BI. Python est un plus : une formation est prévue.",
        conditions: 'CDI, poste basé à Oran, prise de poste dans le mois.',
        requiredDocuments: ['CV'],
      },
    },
    -61,
  );

  const people2 = [
    ['imene-larbi', 'Imène', 'Larbi', '+213 551 20 41 87', -57],
    ['farid-meziane', 'Farid', 'Meziane', '+213 661 34 09 52', -57],
    ['hocine-brahimi', 'Hocine', 'Brahimi', '+213 770 12 56 33', -55],
    ['selma-kaci', 'Selma', 'Kaci', '+213 552 87 14 60', -54],
    ['rania-saidi', 'Rania', 'Saidi', '+213 698 41 22 75', -53],
  ];
  const a = {};
  for (const [file, first, last, phone, when] of people2) {
    await step(day(when, 10 + Object.keys(a).length));
    a[first] = await apply(offerId, [file, first, last, phone]);
  }

  await step(day(-51, 10));
  await api('ines', 'POST', `/offers/${offerId}/preselection`, {
    applicationIds: [a.Imène, a.Farid, a.Selma],
    decision: 'PRESELECTED',
    reason: 'Expérience en analyse de données et outils attendus (SQL, reporting).',
  });
  await api('ines', 'POST', `/offers/${offerId}/preselection`, {
    applicationIds: [a.Hocine, a.Rania],
    decision: 'REFUSED',
    reason: "Moins de 2 ans d'expérience en analyse de données.",
  });

  await step(day(-50, 9));
  const k = await saveGrid(id, [
    ['SQL', 'ESSENTIAL', 5],
    ['Power BI', 'ESSENTIAL', 4],
    ['Français professionnel', 'ESSENTIAL', 3],
    ['Python', 'TRAINABLE', 2],
  ]);
  await step(day(-50, 11));
  await freeDays('lina', [
    [3, -47],
    [5, -40],
  ]);
  await freeDays('amel', [[4, -46]]);
  const tech = {};
  const hr = {};
  for (const [i, name] of ['Imène', 'Farid', 'Selma'].entries()) {
    tech[name] = await interview(a[name], {
      type: 'TECHNICAL',
      at: day(3, 9 + i),
      actual: day(-47, 9 + i),
      evaluators: [['lina', [k.SQL, k['Power BI'], k.Python]]],
      place: 'Siège Oran - salle 3',
      questions: ['Écrivez une requête SQL qui donne le chiffre d’affaires par agence et par mois.'],
    });
    hr[name] = await interview(a[name], {
      type: 'HR',
      at: day(4, 9 + i),
      actual: day(-46, 9 + i),
      evaluators: [['amel', [k['Français professionnel']]]],
      place: 'Siège Oran - salle 1',
    });
  }
  await step(day(-49, 10));
  await Promise.all([...Object.values(tech), ...Object.values(hr)].map(confirmWithCandidate));

  await step(day(-47, 17));
  await Promise.all([
    evaluate('lina', tech.Imène, k, 'Très solide en SQL et en Power BI. Python encore débutant.', {
      SQL: [5, 'Requêtes avec jointures et fenêtres sans aide.'],
      'Power BI': [5, 'Tableaux de bord clairs, mesures DAX maîtrisées.'],
      Python: [2, 'Notions de Pandas seulement.'],
    }),
    evaluate('lina', tech.Farid, k, 'Bonnes bases techniques, moins à l’aise en visualisation.', {
      SQL: [4, 'Bon niveau.'],
      'Power BI': [3, 'Utilisation simple.'],
      Python: [3, 'Scripts de traitement simples.'],
    }),
    evaluate('lina', tech.Selma, k, 'Profil plutôt statistique, SQL à renforcer.', {
      SQL: [3, 'Requêtes simples seulement.'],
      'Power BI': [3, 'Connaît l’outil sans pratique régulière.'],
      Python: [2, 'Pas de pratique.'],
    }),
  ]);
  await step(day(-46, 17));
  await Promise.all([
    evaluate('amel', hr.Imène, k, 'Présente ses analyses avec clarté.', {
      'Français professionnel': [4, 'Expression claire.'],
    }),
    evaluate('amel', hr.Farid, k, 'Réservé, mais précis.', {
      'Français professionnel': [3, 'Correct.'],
    }),
    evaluate('amel', hr.Selma, k, 'Excellente communication.', {
      'Français professionnel': [5, 'Très à l’aise à l’oral.'],
    }),
  ]);

  await step(day(-45, 10));
  await api('ines', 'PUT', `/requests/${id}/summary`, {
    summary: 'Imène Larbi se détache nettement en SQL et Power BI. Son niveau en Python reste à confirmer.',
    candidates: [
      {
        applicationId: a.Imène,
        recommendation: 'ACCEPT',
        comment: 'Meilleur profil technique.',
      },
      {
        applicationId: a.Farid,
        recommendation: 'REFUSE',
        comment: 'Visualisation insuffisante.',
      },
      {
        applicationId: a.Selma,
        recommendation: 'REFUSE',
        comment: 'SQL insuffisant pour le poste.',
      },
    ],
  });
  await api('ines', 'POST', `/requests/${id}/summary/submit`);

  await step(day(-44, 11));
  await Promise.all([
    opinion('samira', a.Imène, 'ACCEPT', 'Le meilleur profil, Python peut être appris.'),
    opinion('samira', a.Farid, 'REFUSE', 'En retrait sur Power BI.'),
    opinion('samira', a.Selma, 'REFUSE', 'Niveau SQL trop juste.'),
  ]);
  await step(day(-44, 16));
  await Promise.all([
    opinion(
      'nassim',
      a.Imène,
      'REFUSE',
      'Les rapports mensuels doivent être automatisés en Python dès le départ.',
    ),
    opinion('nassim', a.Farid, 'REFUSE', 'D’accord avec la synthèse.'),
    opinion('nassim', a.Selma, 'REFUSE', 'D’accord avec la synthèse.'),
  ]);

  await step(day(-43, 10));
  await Promise.all(
    ['Farid', 'Selma'].map((name) =>
      api('samira', 'POST', `/applications/${a[name]}/decision`, {
        decision: 'REFUSED',
        reason: 'Avis défavorables de la DRH et du manager.',
      }),
    ),
  );
  await step(day(-43, 11));
  await api('samira', 'POST', `/requests/${id}/rounds`, {
    reason: 'DISAGREEMENT',
    note: 'Désaccord sur le niveau en Python : un entretien technique complémentaire est demandé.',
    applicationIds: [a.Imène],
    criterionIds: [k.Python],
  });
  await step(day(-42, 10));
  const extra = await interview(a.Imène, {
    type: 'TEST',
    at: day(5, 10),
    actual: day(-40, 10),
    evaluators: [['lina', [k.Python]]],
    place: 'Siège Oran - salle 3',
    preparation: 'Exercice pratique : automatiser un rapport mensuel avec Pandas.',
  });
  await step(day(-42, 14));
  await confirmWithCandidate(extra);
  await step(day(-40, 16));
  await evaluate('lina', extra, k, 'Exercice réussi : progression nette depuis le premier entretien.', {
    Python: [4, 'Rapport automatisé avec Pandas en une heure.'],
  });
  await step(day(-39, 10));
  await api('ines', 'PUT', `/requests/${id}/summary`, {
    summary: 'Le test pratique confirme un niveau suffisant en Python.',
    candidates: [
      {
        applicationId: a.Imène,
        recommendation: 'ACCEPT',
        comment: 'Test Python réussi.',
      },
    ],
  });
  await api('ines', 'POST', `/requests/${id}/summary/submit`);
  await step(day(-38, 11));
  await Promise.all([
    opinion('nassim', a.Imène, 'ACCEPT', 'Le test lève mon doute.'),
    opinion('samira', a.Imène, 'ACCEPT', 'Confirmé.'),
  ]);
  await step(day(-37, 10));
  await api('samira', 'POST', `/applications/${a.Imène}/decision`, {
    decision: 'ACCEPTED',
    locationId: locations[0].id,
    reason: 'Avis favorables après l’évaluation complémentaire.',
  });
  await step(day(-37, 11));
  await api('samira', 'POST', `/requests/${id}/close`, {
    reason: 'Poste pourvu.',
  });
}

// ----- Recruitment 1: customer account managers, waiting for the final decisions -----

async function accountManagers() {
  const id = IDS.client;
  await newRequest(
    id,
    {
      title: 'Chargé(e) de clientèle B2B',
      justification:
        "Ouverture de l'agence commerciale de l'Ouest : le portefeuille d'entreprises clientes d'Oran et de Tlemcen a augmenté de 40 % en un an. Deux postes à Oran et un poste à Tlemcen sont nécessaires pour suivre ces comptes.",
      missions: [
        "Suivre un portefeuille d'entreprises clientes",
        'Négocier les renouvellements et les nouveaux contrats de service',
        'Traiter les réclamations et assurer la satisfaction des clients',
        'Mettre à jour le suivi commercial dans Salesforce',
      ],
      locations: [
        { city: 'Oran', positions: 2 },
        { city: 'Tlemcen', positions: 1 },
      ],
      minExperienceYears: 2,
      desiredStartDate: day(45),
      skills: [
        { name: 'Négociation B2B', level: 'ESSENTIAL' },
        { name: 'Relation client', level: 'ESSENTIAL' },
        { name: 'Français professionnel', level: 'ESSENTIAL' },
        { name: 'Salesforce', level: 'TRAINABLE' },
      ],
    },
    day(-26, 9),
  );
  const { offerId } = await prepareOffer(
    id,
    {
      qualifications: ['Bac+3 en commerce, marketing ou gestion'],
      strategy: {
        channels: ['INTERNAL', 'JOB_PLATFORM', 'PROFESSIONAL_NETWORK'],
        justification:
          "Mobilité interne d'abord pour les conseillers des agences, puis annonce sur les sites emploi et LinkedIn pour Oran et Tlemcen.",
      },
      offer: {
        title: 'Chargé(e) de clientèle B2B (H/F) - Oran et Tlemcen',
        content:
          "Au sein de notre nouvelle agence de l'Ouest, vous suivez un portefeuille d'entreprises clientes, négociez les contrats de service et assurez leur satisfaction.\n\nProfil : 2 ans d'expérience minimum en relation client, à l'aise en négociation et en français professionnel. Salesforce est un plus.",
        conditions: 'CDI, 2 postes à Oran et 1 poste à Tlemcen, prise de poste sous deux mois.',
        requiredDocuments: ['CV'],
      },
    },
    -25,
  );

  const list = [
    ['amina-bouzid', 'Amina', 'Bouzid', '+213 550 18 22 47', -21],
    ['walid-ait-ahmed', 'Walid', 'Ait Ahmed', '+213 772 64 10 05', -21],
    ['yanis-mansouri', 'Yanis', 'Mansouri', '+213 661 75 31 90', -20],
    ['lamia-ferhat', 'Lamia', 'Ferhat', '+213 555 02 98 14', -19],
    ['sofia-hadjadj', 'Sofia', 'Hadjadj', '+213 698 23 51 66', -18],
    ['omar-djebbar', 'Omar', 'Djebbar', '+213 770 40 87 21', -17],
    ['rachid-belkacem', 'Rachid', 'Belkacem', '+213 552 91 33 08', -16],
    ['nadia-cherif', 'Nadia', 'Cherif', '+213 662 57 14 39', -15],
  ];
  const a = {};
  for (const [file, first, last, phone, when] of list) {
    await step(day(when, 11 + (Object.keys(a).length % 2) * 4));
    a[first] = await apply(offerId, [file, first, last, phone]);
  }

  // Example of what the preselection agents will write.
  await step(day(-14, 9));
  const suggest = (name, verdict, score, reasons, quote) => ({
    applicationId: a[name],
    verdict,
    score,
    reasons,
    quotes: quote ? [{ page: 1, quote }] : [],
  });
  await api('ines', 'POST', `/offers/${offerId}/suggestions`, {
    stage: 'FIELD',
    suggestions: [
      suggest(
        'Amina',
        'KEEP',
        92,
        '4 ans de relation client B2B, négociation et Salesforce.',
        "Gestion d'un portefeuille de 120 entreprises clientes",
      ),
      suggest(
        'Yanis',
        'KEEP',
        85,
        '3 ans de vente aux entreprises et de négociation.',
        'Négociation des conditions tarifaires avec les directions achats',
      ),
      suggest(
        'Sofia',
        'KEEP',
        88,
        '5 ans de clientèle professionnelle en banque, basée à Tlemcen.',
        'Suivi de 200 commerçants et PME : comptes, crédits et réclamations',
      ),
      suggest(
        'Rachid',
        'KEEP',
        61,
        'Bon relationnel, mais expérience surtout auprès des particuliers.',
        'Gestion des réclamations des clients particuliers',
      ),
      suggest(
        'Nadia',
        'KEEP',
        66,
        '2 ans en contact avec des clients entreprises, peu de négociation.',
        'Préparation des devis et suivi des commandes de 80 clients professionnels',
      ),
      suggest('Walid', 'REJECT', 24, "Stage de 3 mois seulement : moins de 2 ans d'expérience."),
      suggest('Lamia', 'REJECT', 15, 'Parcours en comptabilité, sans relation client.'),
      suggest('Omar', 'REJECT', 38, 'Vente aux particuliers seulement, 1 an d’expérience.'),
    ],
  });
  await step(day(-14, 10, 30));
  await api('ines', 'POST', `/applications/${a.Rachid}/manager-opinion`, {
    question: 'Expérience surtout auprès des particuliers : souhaitez-vous le rencontrer ?',
  });
  await step(day(-13, 11));
  await api('nassim', 'PUT', `/applications/${a.Rachid}/manager-opinion`, {
    verdict: 'FAVORABLE',
    comment: 'Très bon relationnel, à vérifier en entretien sur la négociation.',
  });
  await step(day(-12, 10));
  await api('ines', 'POST', `/offers/${offerId}/preselection`, {
    applicationIds: ['Amina', 'Yanis', 'Sofia', 'Rachid', 'Nadia'].map((n) => a[n]),
    decision: 'PRESELECTED',
    reason: 'Expérience de la relation client et compétences attendues.',
  });
  for (const [name, reason] of [
    ['Walid', "Moins de 2 ans d'expérience professionnelle."],
    ['Lamia', 'Expérience sans lien avec la relation client.'],
    ['Omar', 'Expérience limitée à la vente aux particuliers.'],
  ]) {
    await api('ines', 'POST', `/offers/${offerId}/preselection`, {
      applicationIds: [a[name]],
      decision: 'REFUSED',
      reason,
    });
  }

  await step(day(-11, 9));
  const k = await saveGrid(id, [
    ['Négociation B2B', 'ESSENTIAL', 5],
    ['Relation client', 'ESSENTIAL', 4],
    ['Français professionnel', 'ESSENTIAL', 3],
    ['Salesforce', 'TRAINABLE', 1],
  ]);
  await step(day(-11, 14));
  await freeDays('amel', [[1, -8]]);
  await freeDays('yacine', [[2, -7]]);
  const names = ['Amina', 'Yanis', 'Sofia', 'Rachid', 'Nadia'];
  const place = (name) =>
    ['Sofia', 'Nadia'].includes(name) ? 'Visioconférence (Tlemcen)' : 'Agence Oran - salle 2';
  const hr = {};
  const sales = {};
  for (const [i, name] of names.entries()) {
    hr[name] = await interview(a[name], {
      type: 'HR',
      at: day(1, 9 + i),
      actual: day(-8, 9 + i),
      evaluators: [['amel', [k['Français professionnel'], k['Relation client']]]],
      place: place(name),
      questions: ['Racontez une réclamation difficile que vous avez réglée (méthode STAR).'],
    });
    sales[name] = await interview(a[name], {
      type: 'TECHNICAL',
      at: day(2, 9 + i),
      actual: day(-7, 9 + i),
      evaluators: [['yacine', [k['Négociation B2B'], k['Relation client'], k.Salesforce]]],
      place: place(name),
      preparation: 'Jeu de rôle : renégocier un contrat de service avec un client qui menace de partir.',
    });
  }
  await step(day(-10, 10));
  await Promise.all([...Object.values(hr), ...Object.values(sales)].map(confirmWithCandidate));

  // Yacine cannot attend one interview: it is moved to later the same day.
  await step(day(-9, 9));
  await api('yacine', 'POST', '/interviews/withdraw', {
    interviewIds: [sales.Nadia],
    reason: 'Rendez-vous client urgent à Mostaganem à cette heure-là.',
  });
  await step(day(-9, 10));
  await api('karim', 'POST', `/interviews/${sales.Nadia}/reschedule`, {
    startsAt: day(2, 15),
    reason: "Désistement de l'évaluateur sur le créneau initial.",
    evaluators: [
      {
        evaluatorId: people.yacine.id,
        criterionIds: [k['Négociation B2B'], k['Relation client'], k.Salesforce],
      },
    ],
  });
  await step(day(-9, 14));
  await confirmWithCandidate(sales.Nadia);

  const hrScores = {
    Amina: [4, 5, 'Posée et précise, très orientée client.'],
    Yanis: [4, 4, 'Dynamique, réponses concrètes.'],
    Sofia: [5, 5, 'Excellente expression, beaucoup d’exemples vécus.'],
    Rachid: [5, 5, 'Excellent relationnel et français irréprochable.'],
    Nadia: [4, 4, 'Sérieuse et organisée.'],
  };
  await step(day(-8, 17));
  await Promise.all(
    names.map((name) => {
      const [french, relation, comment] = hrScores[name];
      return evaluate('amel', hr[name], k, comment, {
        'Français professionnel': [french, 'Évalué pendant l’entretien.'],
        'Relation client': [relation, 'Réponse à la question STAR.'],
      });
    }),
  );
  const salesScores = {
    Amina: [5, 5, 5, 'A renégocié le contrat sans céder sur le prix.'],
    Yanis: [5, 4, 3, 'Très bon négociateur, CRM HubSpot plutôt que Salesforce.'],
    Sofia: [4, 5, 3, 'Solide, un peu prudente dans la négociation.'],
    Rachid: [2, 4, 2, 'Bon contact, mais a cédé trop vite pendant le jeu de rôle.'],
    Nadia: [3, 4, 3, 'Correcte, manque encore d’assurance face au client.'],
  };
  await step(day(-7, 17, 30));
  await Promise.all(
    names.map((name) => {
      const [negotiation, relation, crm, comment] = salesScores[name];
      return evaluate('yacine', sales[name], k, comment, {
        'Négociation B2B': [negotiation, 'Jeu de rôle de renégociation.'],
        'Relation client': [relation, 'Écoute et reformulation.'],
        Salesforce: [crm, 'Questions sur le suivi des opportunités.'],
      });
    }),
  );

  await step(day(-5, 10));
  await api('ines', 'PUT', `/requests/${id}/summary`, {
    summary:
      'Amina Bouzid, Sofia Hadjadj et Yanis Mansouri ont les meilleurs résultats. Rachid Belkacem a un excellent relationnel mais doit progresser en négociation. Nadia Cherif est un profil correct, en retrait.',
    candidates: [
      {
        applicationId: a.Amina,
        recommendation: 'ACCEPT',
        comment: 'Meilleure note en négociation, Oran.',
      },
      {
        applicationId: a.Sofia,
        recommendation: 'ACCEPT',
        comment: 'Très solide, habite à Tlemcen.',
      },
      {
        applicationId: a.Yanis,
        recommendation: 'ACCEPT',
        comment: 'Excellent négociateur, Oran.',
      },
      {
        applicationId: a.Rachid,
        recommendation: 'INSUFFICIENT_INFO',
        comment: 'Négociation à confirmer.',
      },
      {
        applicationId: a.Nadia,
        recommendation: 'REFUSE',
        comment: 'En retrait par rapport aux autres.',
      },
    ],
  });
  await step(day(-5, 11));
  await api('ines', 'POST', `/requests/${id}/summary/submit`);

  await step(day(-3, 10));
  await Promise.all([
    opinion('samira', a.Amina, 'ACCEPT', 'Excellent dossier.'),
    opinion('samira', a.Yanis, 'ACCEPT', 'Très bon négociateur.'),
    opinion('samira', a.Sofia, 'ACCEPT', 'Idéale pour Tlemcen.'),
    opinion(
      'samira',
      a.Rachid,
      'ACCEPT',
      'Le relationnel compte plus que tout, la négociation se travaille.',
    ),
  ]);
  await step(day(-2, 15));
  await Promise.all([
    opinion('nassim', a.Amina, 'ACCEPT', 'D’accord.'),
    opinion('nassim', a.Yanis, 'ACCEPT', 'D’accord.'),
    opinion('nassim', a.Sofia, 'ACCEPT', 'D’accord.'),
    opinion(
      'nassim',
      a.Rachid,
      'REFUSE',
      'Il a cédé trop vite pendant le jeu de rôle : nos clients négocient durement.',
    ),
  ]);
}

// ----- Recruitment 3: web developer, waiting for the DRH -----

async function webDeveloper() {
  await newRequest(
    IDS.web,
    {
      title: 'Développeur(se) web full stack',
      justification:
        "Les entreprises clientes demandent un espace en ligne pour suivre leurs contrats et leurs factures. Un développeur est nécessaire pour construire ce portail clients avec l'équipe informatique.",
      missions: [
        'Développer le portail clients en React et Node.js',
        'Concevoir les API REST et la base PostgreSQL',
        'Écrire les tests et déployer avec Docker',
      ],
      locations: [{ city: 'Oran', positions: 1 }],
      minExperienceYears: 3,
      desiredStartDate: day(60),
      skills: [
        { name: 'React', level: 'ESSENTIAL' },
        { name: 'Node.js', level: 'ESSENTIAL' },
        { name: 'PostgreSQL', level: 'ESSENTIAL' },
        { name: 'Docker', level: 'TRAINABLE' },
      ],
    },
    day(-1, 16),
  );
}

// ----- Dates -----

/** Moves every row written during a step to the date of that step. */
async function moveToTimeline(end, tx) {
  const ranges = steps.map((s, i) => ({
    s: new Date(s.start).toISOString().slice(0, -1),
    e: new Date(steps[i + 1]?.start ?? end).toISOString().slice(0, -1),
    d: Math.round(s.when.getTime() - s.start),
  }));
  const columns = await tx.$queryRaw`
    SELECT table_name AS "table", column_name AS "column" FROM information_schema.columns
    WHERE table_schema = current_schema() AND data_type LIKE 'timestamp%'
      AND table_name NOT IN ('User', '_prisma_migrations', 'Availability')`;
  for (const { table, column } of columns) {
    await tx.$executeRawUnsafe(
      `UPDATE "${table}" t SET "${column}" = t."${column}" + m.d * interval '1 millisecond'
       FROM jsonb_to_recordset($1::jsonb) AS m(s timestamp, e timestamp, d bigint)
       WHERE t."${column}" >= m.s AND t."${column}" < m.e`,
      JSON.stringify(ranges),
    );
  }
}

async function moveInterviews(tx) {
  for (const { interviewId, by } of moves) {
    await tx.$executeRaw`
      UPDATE "Interview" SET "startsAt" = "startsAt" - ${by} * interval '1 millisecond',
        "endsAt" = "endsAt" - ${by} * interval '1 millisecond'
      WHERE id = ${interviewId}::uuid`;
    // A rescheduled interview keeps its old time in the history.
    const traces = await tx.auditLog.findMany({
      where: { entityId: interviewId, reason: { contains: 'ancien créneau' } },
    });
    for (const trace of traces) {
      const reason = trace.reason.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/, (iso) =>
        new Date(new Date(iso) - by).toISOString(),
      );
      await tx.auditLog.update({ where: { id: trace.id }, data: { reason } });
    }
  }
  for (const { who, startsAt, by } of slotMoves) {
    await tx.$executeRaw`
      UPDATE "Availability" SET "startsAt" = "startsAt" - ${by} * interval '1 millisecond',
        "endsAt" = "endsAt" - ${by} * interval '1 millisecond'
      WHERE "evaluatorId" = ${people[who].id}::uuid AND "startsAt" = ${startsAt}`;
  }
}

// ----- Main -----

async function main() {
  await loadPeople();
  const removed = await reset();
  console.log(`Previous demo removed (${removed} applications).`);
  await measureClock();
  const server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
  try {
    console.log('Recruitment 2/3: data analyst (finished)…');
    await dataAnalyst();
    console.log('Recruitment 1/3: customer account managers (waiting for the final decisions)…');
    await accountManagers();
    console.log('Recruitment 3/3: web developer (waiting for the DRH)…');
    await webDeveloper();
  } finally {
    server.close();
  }
  const end = Date.now() + Math.max(skew, 0) + 50;
  await prisma.$transaction(
    async (tx) => {
      await moveToTimeline(end, tx);
      await moveInterviews(tx);
      await tx.recruitmentRequest.update({
        where: { id: IDS.data },
        data: { desiredStartDate: day(-30) },
      });
      // What is older than the last days has been read.
      await tx.$executeRaw`
        UPDATE "Notification" SET "readAt" = "createdAt" + interval '2 hours'
        WHERE "readAt" IS NULL AND "createdAt" < ${day(-4)} AND "requestId" = ANY(${Object.values(IDS)}::uuid[])`;
    },
    { maxWait: 15_000, timeout: 120_000 },
  );
  // Free slots for the coming days, to plan interviews during the presentation.
  for (const who of ['amel', 'yacine', 'lina', 'mehdi']) {
    await addFreeDays(who);
  }
  console.log('Demo ready. Log in as samira@doxa.test (DRH) to make the final decisions.');
}

async function addFreeDays(who) {
  const free = [1, 2, 3].map((d) => ({
    startsAt: day(d, 8),
    endsAt: day(d, 18),
  }));
  const taken = await prisma.availability.findFirst({
    where: {
      evaluatorId: people[who].id,
      OR: free.map((s) => ({
        startsAt: { lt: s.endsAt },
        endsAt: { gt: s.startsAt },
      })),
    },
  });
  if (!taken)
    await prisma.availability.createMany({
      data: free.map((s) => ({ ...s, evaluatorId: people[who].id })),
    });
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
