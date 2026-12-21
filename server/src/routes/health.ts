import { Router, type Request, type Response } from 'express';
import { checkDatabaseHealth } from '../db/pool.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req: Request, res: Response) => {
  try {
    const health = await checkDatabaseHealth();
    res.status(200).json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
      ...health,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown database connection error';
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
      message,
    });
  }
});
