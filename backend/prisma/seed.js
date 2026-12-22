import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma.js';

const password = process.env.SEED_PASSWORD;
if (!password) throw new Error('SEED_PASSWORD is missing from .env');

const users = [
  [
    'nassim',
    'Nassim',
    'Commercial',
    'MANAGER',
    'Département commercial',
    [
      'Négociation B2B', 'Prospection commerciale', 'Salesforce', 'Excel',
    ],
  ],
  [
    'samira',
    'Samira',
    'RH',
    'DRH',
    'Ressources humaines',
    [
      'Droit du travail algérien', 'Gestion de la paie', 'GPEC', 'SIRH',
    ],
  ],
  [
    'ines',
    'Inès',
    'Recrutement',
    'RECRUITER',
    'Ressources humaines',
    [
      'Sourcing LinkedIn', 'Tri de CV', 'Entretien structuré', "Rédaction d'offres",
    ],
  ],
  [
    'karim',
    'Karim',
    'Coordination',
    'EVALUATION_COORDINATOR',
    'Ressources humaines',
    [
      'Google Agenda', 'Outlook', 'Excel', 'Trello',
    ],
  ],
  [
    'mehdi',
    'Mehdi',
    'Architecture',
    'EVALUATOR',
    'Informatique',
    [
      'Frontend', 'HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Tailwind CSS', 'Backend',
      'Node.js', 'Express', 'API REST', 'Docker', 'Git',
    ],
  ],
  [
    'lina',
    'Lina',
    'Données',
    'EVALUATOR',
    'Informatique',
    [
      'Data', 'Python', 'Pandas', 'scikit-learn', 'SQL', 'PostgreSQL', 'MongoDB', 'Power BI',
      'Excel', 'ETL',
    ],
  ],
  [
    'yacine',
    'Yacine',
    'Commerce',
    'EVALUATOR',
    'Commercial',
    [
      'Négociation B2B', 'Prospection téléphonique', 'Gestion de portefeuille clients',
      'Service après-vente', 'CRM', 'Salesforce', 'HubSpot', 'Excel',
    ],
  ],
  [
    'amel',
    'Amel',
    'Entretien',
    'EVALUATOR',
    'Ressources humaines',
    [
      'Entretien structuré', 'Méthode STAR', 'Droit du travail algérien', 'Français C1',
      'Anglais B2', 'Arabe',
    ],
  ],
];

// Safe to run again: only resets the password and skills of these demo accounts.
const passwordHash = await bcrypt.hash(password, 10);
for (const [login, firstName, lastName, role, department, skills] of users) {
  const email = `${login}@doxa.test`;
  await prisma.user.upsert({
    where: { email },
    update: { passwordHash, skills },
    create: { email, passwordHash, firstName, lastName, role, department, skills },
  });
  console.log(`${role.padEnd(24)} ${email}`);
}
await prisma.$disconnect();
