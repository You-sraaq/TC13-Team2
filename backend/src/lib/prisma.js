import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

export const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: env.DATABASE_URL,
    max: 10,
    // Neon suspends idle databases, so the first connection can take a few seconds.
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
  }),
  // The database is remote: Prisma's default limits (2 s and 5 s) are too tight.
  transactionOptions: { maxWait: 15_000, timeout: 20_000 },
});
