import { extractText, getDocumentProxy } from 'unpdf';
import { AppError } from './errors.js';

export const PAGE_SEPARATOR = '\f';

const clean = (page) =>
  page
    .normalize('NFC')
    .replace(/\0/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
    .trim();

/** Extracts the text of a PDF, pages separated by a form feed. Empty for a scanned document. */
export async function readPdf(buffer, fileName) {
  const invalid = () =>
    new AppError(400, 'INVALID_PDF', `« ${fileName} » n'est pas un PDF lisible.`, [{ field: fileName }]);
  // The content decides, not the extension.
  if (!buffer.subarray(0, 1024).includes('%PDF-')) throw invalid();
  try {
    // unpdf takes ownership of the memory it receives, so it gets a copy.
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map(clean).join(PAGE_SEPARATOR).trim();
  } catch {
    throw invalid();
  }
}
