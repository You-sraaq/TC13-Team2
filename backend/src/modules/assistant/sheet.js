const MOTIFS = {
  depart: "Départ d'un collaborateur",
  creation: 'Création de poste',
  hausse_activite: "Augmentation de l'activité",
};
const WORK_MODES = { onsite: 'présentiel', hybrid: 'hybride', remote: 'télétravail' };
const MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
];

const cut = (value, max) => value.trim().slice(0, max).trim();

/** Reads "2027-04-01", "01/04/2027" or "1er avril 2027". Anything less precise gives null. */
export function parseDate(value) {
  const plain = (value ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  let parts = plain.match(/^(\d{4})-(\d{2})-(\d{2})$/)?.slice(1);
  parts ??= plain.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)?.slice(1).reverse();
  if (!parts) {
    const [, day, name, year] = plain.match(/^(?:le )?(\d{1,2})(?:er)? ([a-z]+) (\d{4})$/) ?? [];
    if (!MONTHS.includes(name)) return null;
    parts = [year, MONTHS.indexOf(name) + 1, day];
  }
  const [year, month, day] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

function toLocations({ headcount, locations, locationDistribution }) {
  if (locationDistribution) {
    return Object.entries(locationDistribution).map(([city, positions]) => ({ city: cut(city, 120), positions }));
  }
  // The chatbot requires the distribution when there are several cities.
  return locations.length === 1 ? [{ city: cut(locations[0], 120), positions: headcount }] : [];
}

/** Desirable skills become trainable: they must never exclude a candidate. */
function toSkills({ required, desirable, acquirable }) {
  const levels = new Map();
  for (const [names, level] of [
    [required, 'ESSENTIAL'],
    [desirable, 'TRAINABLE'],
    [acquirable, 'TRAINABLE'],
  ]) {
    for (const skill of names) {
      const name = cut(skill, 120);
      if (!levels.has(name.toLowerCase())) levels.set(name.toLowerCase(), { name, level });
    }
  }
  return [...levels.values()].slice(0, 50);
}

/** The reason for the request, then what our form has no field for, so that nothing is lost. */
function toJustification(sheet, startDate) {
  const { context, position, skills, profile, additionalInfo } = sheet;
  const reason = [MOTIFS[context.motif], context.motifDetail].filter(Boolean).join(' : ');
  const flexible = profile.experienceMinYears !== null && profile.experienceFlexible;
  const extras = [
    ['Département', context.department],
    ['Contrat', position.contractType],
    ['Mode de travail', WORK_MODES[position.workMode]],
    ['Prise de poste', startDate ? null : context.targetStartDate],
    ['Expérience', [profile.experienceLevelLabel, flexible && 'seuil indicatif'].filter(Boolean).join(', ')],
    ['Formation', profile.education],
    ['Outils', profile.tools.join(', ')],
    ['Langues', profile.languages.join(', ')],
    ['Compétences souhaitables', skills.desirable.join(', ')],
    ['Notes', additionalInfo.notes],
  ].filter(([, value]) => value);
  return cut([reason, '', ...extras.map(([label, value]) => `${label} : ${value}`)].join('\n'), 3000);
}

/** Turns the final sheet of the chatbot into the data of a recruitment request. */
export function toRequest(sheet) {
  const { context, position, missions, skills, profile, conditionalAnswers } = sheet;
  const desiredStartDate = parseDate(context.targetStartDate);
  // "No preference" and "not applicable" both mean that beginners are accepted.
  const noMinimum = conditionalAnswers?.experienceMinYears ? 0 : null;
  return {
    title: cut(position.title, 150),
    justification: toJustification(sheet, desiredStartDate),
    missions: missions.slice(0, 30).map((mission) => cut(mission, 500)),
    locations: toLocations(position),
    skills: toSkills(skills),
    minExperienceYears: profile.experienceMinYears ?? noMinimum,
    desiredStartDate,
  };
}
