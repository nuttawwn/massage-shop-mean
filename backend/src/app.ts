import express from 'express';
import cors from 'cors';
import { config } from './lib/config.js';
import { requireAuth } from './lib/auth.js';
import { errorHandler } from './lib/errors.js';
import { authRouter } from './routes/auth.js';
import { masterRouter } from './routes/master.js';
import { transactionsRouter } from './routes/transactions.js';
import { reportsRouter } from './routes/reports.js';
import { operationsRouter } from './routes/operations.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api', requireAuth, masterRouter); // /api/staff, /api/rooms, /api/services
  app.use('/api/transactions', requireAuth, transactionsRouter);
  app.use('/api/reports', requireAuth, reportsRouter);
  app.use('/api', requireAuth, operationsRouter); // /api/board, /api/daily-close

  app.use('/api', (_req, res) => res.status(404).json({ error: 'ไม่พบ API นี้' }));
  app.use(errorHandler);
  return app;
}
