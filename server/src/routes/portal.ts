import { Router, type Request, type Response } from 'express';
import { getPool } from '../db/pool.js';
import { requireAuth, requireVerified } from '../middleware/auth.js';

export const portalRouter = Router();

portalRouter.use(requireAuth, requireVerified);

/**
 * Verified-only endpoint used in Phase 2 to verify that unverified users are
 * blocked by backend RBAC and verified toll_plaza users only see their assigned scope.
 */
portalRouter.get('/status', async (req: Request, res: Response) => {
  const user = req.user!;
  const db = getPool();

  try {
    let effectivePlazas = user.assignedPlazas;

    if (user.role === 'toll_plaza' && user.assignedStretchIds.length > 0) {
      const result = await db.query<{
        plaza_id: number;
        stretch_id: number;
        stretch_code: string;
        plaza_order: number;
        plaza_name: string;
      }>(
        `SELECT DISTINCT p.plaza_id, p.stretch_id, s.stretch_code, p.plaza_order, p.plaza_name
         FROM plazas p
         JOIN stretches s ON s.id = p.stretch_id
         WHERE p.stretch_id = ANY($1::int[])
            OR p.plaza_id = ANY($2::int[])
         ORDER BY s.stretch_code, p.plaza_order`,
        [user.assignedStretchIds, user.assignedPlazaIds]
      );

      effectivePlazas = result.rows.map((row) => ({
        plazaId: row.plaza_id,
        stretchId: row.stretch_id,
        stretchCode: row.stretch_code,
        plazaOrder: row.plaza_order,
        plazaName: row.plaza_name,
      }));
    }

    res.json({
      status: 'ok',
      verified: true,
      role: user.role,
      canViewDashboard: user.role === 'admin' || user.canViewDashboard,
      assignedStretches: user.assignedStretches,
      assignedPlazas: user.assignedPlazas,
      effectivePlazas,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch portal status.';
    res.status(500).json({ status: 'error', message });
  }
});
