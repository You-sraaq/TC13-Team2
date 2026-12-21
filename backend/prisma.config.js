import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.js' },
  // Not env(): `prisma generate` runs on npm install, before .env exists.
  // Migrations need Neon's direct address; the API itself uses the pooled one.
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || '' },
});
