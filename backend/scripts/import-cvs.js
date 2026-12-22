import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { readPdf } from '../src/lib/pdf.js';
import { prisma } from '../src/lib/prisma.js';
import { createApplication } from '../src/modules/applications/applications.service.js';

// Adds every PDF of a folder to a published offer, one application per file.
// Usage: npm run import:cvs -- "C:/path/to/cvs" <offerId>
const [folder, offerId] = process.argv.slice(2);
if (!folder || !offerId) {
  console.error('Usage: npm run import:cvs -- "<folder>" <offerId>');
  process.exit(1);
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const looksLikeName = (line) => /^[\p{L}'’ -]{4,60}$/u.test(line) && /^\S+( \S+){1,3}$/.test(line);

/** Best effort: the first line shaped like a name. Recruiters can correct it afterwards. */
function identify(text, fileName) {
  const line = text.split(/[\n\f]/, 15).map((l) => l.trim()).find(looksLikeName);
  const [firstName, ...rest] = line ? line.split(' ') : ['Candidat', path.parse(fileName).name];
  return { firstName, lastName: rest.join(' '), email: text.match(EMAIL)?.[0].toLowerCase() };
}

const recruiter = await prisma.user.findFirst({ where: { role: 'RECRUITER', isActive: true } });
if (!recruiter) throw new Error('No active recruiter account. Run npm run db:seed first.');

/** The same file was already added to this offer. */
async function isKnown(buffer) {
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  return Boolean(await prisma.document.findFirst({ where: { sha256, application: { offerId } } }));
}

const files = (await readdir(folder)).filter((f) => f.toLowerCase().endsWith('.pdf')).sort();
const result = { added: 0, already: 0, unnamed: 0, failed: 0 };
for (const [index, fileName] of files.entries()) {
  try {
    const buffer = await readFile(path.join(folder, fileName));
    if (await isKnown(buffer)) {
      result.already++;
      continue;
    }
    const candidate = identify(await readPdf(buffer, fileName), fileName);
    await createApplication(recruiter, offerId, candidate, [{ type: 'CV', fileName, buffer }]);
    result.added++;
    if (candidate.firstName === 'Candidat') result.unnamed++;
  } catch (error) {
    if (error.code === 'ALREADY_APPLIED') result.already++;
    else {
      result.failed++;
      console.error(`${fileName}: ${error.message}`);
      if (['OFFER_NOT_OPEN', 'RECRUITMENT_CLOSED', 'NOT_FOUND'].includes(error.code)) break;
    }
  }
  if ((index + 1) % 25 === 0) console.log(`${index + 1}/${files.length}`);
}
console.log(`${files.length} PDF: ${result.added} added (${result.unnamed} without a name found), ${result.already} already there, ${result.failed} failed.`);
await prisma.$disconnect();
