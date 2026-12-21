import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { AppError } from './lib/errors.js';
import { prisma } from './lib/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import authRoutes from './modules/auth/auth.routes.js';
import offersRoutes from './modules/offers/offers.routes.js';
import requestsRoutes from './modules/requests/requests.routes.js';
import usersRoutes from './modules/users/users.routes.js';

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    console.error(error);
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Base de données indisponible.');
  }
  res.json({ data: { status: 'ok', database: 'ok' } });
});
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/requests', requestsRoutes);
app.use('/api/offers', offersRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
