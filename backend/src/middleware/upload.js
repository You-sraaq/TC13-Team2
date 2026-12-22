import { DocumentType } from '@prisma/client';
import multer from 'multer';
import { AppError } from '../lib/errors.js';

const MAX_SIZE_MB = 10;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE_MB * 1024 * 1024, files: 5 },
}).fields(Object.values(DocumentType).map((name) => ({ name, maxCount: 1 })));

/**
 * Reads a multipart form whose file fields are named after the document types (CV, COVER_LETTER...).
 * Exposes req.uploads as [{ type, fileName, buffer }].
 */
export function uploadDocuments(req, res, next) {
  upload(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(
        error.code === 'LIMIT_FILE_SIZE'
          ? new AppError(413, 'FILE_TOO_LARGE', `Un fichier dépasse ${MAX_SIZE_MB} Mo.`)
          : new AppError(400, 'INVALID_UPLOAD', 'Envoi de fichiers invalide.', [
              { field: error.field, message: `Champs acceptés : ${Object.values(DocumentType).join(', ')}.` },
            ]),
      );
    }
    if (error) return next(new AppError(400, 'INVALID_UPLOAD', 'Envoi de fichiers invalide.'));
    req.uploads = Object.entries(req.files ?? {}).map(([type, [file]]) => ({
      type,
      // Browsers send UTF-8 names, which multer reads as latin1.
      fileName: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 200),
      buffer: file.buffer,
    }));
    next();
  });
}
