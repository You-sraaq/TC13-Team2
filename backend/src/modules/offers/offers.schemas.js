import { DocumentType, OfferStatus } from '@prisma/client';
import { z } from 'zod';
import { pageSchema, sortSchema, text } from '../../lib/schemas.js';

export const offerSchema = z.strictObject({
  title: text(150),
  content: text(10_000),
  conditions: text(3000),
  requiredDocuments: z
    .array(z.enum(DocumentType))
    .refine((d) => new Set(d).size === d.length, "Un document ne peut apparaître qu'une seule fois.")
    .refine((d) => d.includes('CV'), 'Le CV est toujours obligatoire.')
    .default(['CV']),
});

export const listOffersSchema = z.object({
  status: z.enum(OfferStatus).optional(),
  requestId: z.uuid().optional(),
  search: text(150).optional(),
  sort: sortSchema(['createdAt', 'updatedAt', 'publishedAt', 'title'], '-updatedAt'),
  ...pageSchema,
});
