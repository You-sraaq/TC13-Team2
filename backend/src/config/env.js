import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_HOURS: z.coerce.number().positive().default(12),
  PORT: z.coerce.number().int().default(4000),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  // Manager chatbot. Empty: the form is the only way to write a request.
  CHATBOT_URL: z.union([z.literal(''), z.url()]).default(''),
  // Empty: documents are not sent to the AI service.
  AGENTIC_URL: z.union([z.literal(''), z.url()]).default(''),
  // The upload folder as the AI service sees it, when its path differs from ours (Docker).
  AGENTIC_UPLOAD_DIR: z.string().default(''),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment, check backend/.env:\n' + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
