import { AppError } from '../lib/errors.js';

/**
 * Validates request parts and exposes the parsed result on req.valid.
 * Usage: validate({ body: schema, query: schema, params: schema })
 */
export const validate = (schemas) => (req, res, next) => {
  const valid = {};
  const details = [];
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) valid[part] = result.data;
    else {
      for (const issue of result.error.issues) {
        details.push({ in: part, field: issue.path.join('.'), message: issue.message });
      }
    }
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Données invalides.', details);
  req.valid = valid;
  next();
};
