import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { env } from './config/env.js';
import { adminRouter } from './routes/admin.js';
import { analyticsRouter } from './routes/analytics.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { plazaTariffsRouter } from './routes/plazaTariffs.js';
import { portalRouter } from './routes/portal.js';
import { uploadRouter } from './routes/upload.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((origin) => origin.trim()),
      credentials: true,
    })
  );
  app.use(express.json());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/portal', portalRouter);
  app.use('/api/admin/plaza-tariffs', plazaTariffsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/upload', uploadRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ status: 'error', message: 'Route not found' });
  });

  return app;
}
