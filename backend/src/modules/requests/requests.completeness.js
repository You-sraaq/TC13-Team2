const isPast = (date) => date.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10);

const rules = [
  ['justification', (r) => !r.justification, 'Expliquez pourquoi ce recrutement est nécessaire.'],
  ['missions', (r) => r.missions.length === 0, 'Indiquez au moins une mission.'],
  ['locations', (r) => r.locations.length === 0, 'Indiquez au moins une ville et son nombre de postes.'],
  [
    'minExperienceYears',
    (r) => r.minExperienceYears === null,
    "Indiquez le nombre d'années d'expérience minimum (0 si aucune).",
  ],
  ['desiredStartDate', (r) => !r.desiredStartDate, 'Indiquez la date de début souhaitée.'],
  [
    'desiredStartDate',
    (r) => r.desiredStartDate && isPast(r.desiredStartDate),
    'La date de début souhaitée est déjà passée.',
  ],
  [
    'skills',
    (r) => !r.skills.some((s) => s.level === 'ESSENTIAL'),
    'Indiquez au moins une compétence indispensable.',
  ],
];

/** What still prevents a request from being submitted. Empty when it is ready. */
export const findMissingFields = (request) =>
  rules.filter(([, isMissing]) => isMissing(request)).map(([field, , message]) => ({ field, message }));
