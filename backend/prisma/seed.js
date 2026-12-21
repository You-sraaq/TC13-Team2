import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma.js';

const password = process.env.SEED_PASSWORD;
if (!password) throw new Error('SEED_PASSWORD is missing from .env');

const users = [
  ['nassim', 'Nassim', 'Commercial', 'MANAGER', 'Département commercial'],
  ['samira', 'Samira', 'RH', 'DRH', 'Ressources humaines'],
  ['ines', 'Inès', 'Recrutement', 'RECRUITER', 'Ressources humaines'],
  ['karim', 'Karim', 'Coordination', 'EVALUATION_COORDINATOR', 'Ressources humaines'],
  ['mehdi', 'Mehdi', 'Architecture', 'EVALUATOR', 'Informatique', ['Architecture logicielle', 'Python']],
  ['lina', 'Lina', 'Données', 'EVALUATOR', 'Informatique', ['Bases de données', 'Power BI']],
];

// Safe to run again: only resets the password and skills of these demo accounts.
const passwordHash = await bcrypt.hash(password, 10);
for (const [login, firstName, lastName, role, department, skills = []] of users) {
  const email = `${login}@doxa.test`;
  await prisma.user.upsert({
    where: { email },
    update: { passwordHash, skills },
    create: { email, passwordHash, firstName, lastName, role, department, skills },
  });
  console.log(`${role.padEnd(24)} ${email}`);
}
await prisma.$disconnect();
