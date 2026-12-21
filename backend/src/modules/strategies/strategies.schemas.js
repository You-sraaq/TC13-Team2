import { SearchChannel } from '@prisma/client';
import { z } from 'zod';
import { text } from '../../lib/schemas.js';

export const strategySchema = z
  .strictObject({
    channels: z
      .array(z.enum(SearchChannel))
      .min(1)
      .refine((c) => new Set(c).size === c.length, "Un canal ne peut apparaître qu'une seule fois."),
    agencyName: text(150).nullish(),
    justification: text(3000),
  })
  .refine((s) => !s.channels.includes('AGENCY') || s.agencyName, {
    path: ['agencyName'],
    message: 'Indiquez le nom du cabinet.',
  })
  .refine((s) => s.channels.includes('AGENCY') || !s.agencyName, {
    path: ['agencyName'],
    message: 'Le nom du cabinet ne concerne que le canal AGENCY.',
  })
  .transform((s) => ({ ...s, agencyName: s.agencyName ?? null }));
