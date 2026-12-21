import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma.js';

const password = process.env.SEED_PASSWORD;
if (!password) throw new Error('SEED_PASSWORD is missing from .env');

const users = [
  ['nassim', 'Nassim', 'Commercial', 'MANAGER', 'Département commercial'],
  ['samira', 'Samira', 'RH', 'DRH', 'Ressources humaines'],
  ['ines', 'Inès', 'Recrutement', 'RECRUITER', 'Ressources humaines'],
  ['karim', 'Karim', 'Coordination', 'EVALUATION_COORDINATOR', 'Ressources humaines'],
  ['mehdi', 'Mehdi', 'Architecture', 'EVALUATOR', 'Informatique'],
  ['lina', 'Lina', 'Données', 'EVALUATOR', 'Informatique'],
];

// Safe to run again: existing accounts are left untouched.
const passwordHash = await bcrypt.hash(password, 10);
for (const [login, firstName, lastName, role, department] of users) {
  const email = `${login}@doxa.test`;
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, passwordHash, firstName, lastName, role, department },
  });
  console.log(`${role.padEnd(24)} ${email}`);
}
await prisma.$disconnect();
