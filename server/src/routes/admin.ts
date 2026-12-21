import { Router, type Request, type Response } from 'express';
import { getPool } from '../db/pool.js';
import { getSupabaseAdmin } from '../db/supabase.js';
import {
  loadUserProfileWithScope,
  requireAuth,
  requireRole,
  requireVerified,
} from '../middleware/auth.js';
import type { AssignedPlaza, AssignedStretch, UserRole } from '../types/auth.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireVerified, requireRole('admin'));

interface UserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_verified: boolean;
  can_view_dashboard: boolean;
  created_at: Date;
}

adminRouter.get('/users', async (req: Request, res: Response) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const roleFilter = typeof req.query.role === 'string' ? req.query.role : 'all';

  try {
    const db = getPool();
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (statusFilter === 'pending') {
      conditions.push('is_verified = FALSE');
    } else if (statusFilter === 'verified') {
      conditions.push('is_verified = TRUE');
    }

    if (roleFilter === 'admin' || roleFilter === 'ihmcl' || roleFilter === 'toll_plaza') {
      params.push(roleFilter);
      conditions.push(`role = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [usersResult, stretchAccessResult, plazaAccessResult] = await Promise.all([
      db.query<UserRow>(
        `SELECT id, email, full_name, role, is_verified, can_view_dashboard, created_at
         FROM user_profiles
         ${whereClause}
         ORDER BY is_verified ASC, created_at DESC`,
        params
      ),
      db.query<{
        user_id: string;
        id: number;
        stretch_code: string;
        stretch_name: string | null;
      }>(
        `SELECT usa.user_id, s.id, s.stretch_code, s.stretch_name
         FROM user_stretch_access usa
         JOIN stretches s ON s.id = usa.stretch_id
         ORDER BY s.stretch_code`
      ),
      db.query<{
        user_id: string;
        plaza_id: number;
        stretch_id: number;
        stretch_code: string;
        plaza_order: number;
        plaza_name: string;
      }>(
        `SELECT upa.user_id, p.plaza_id, p.stretch_id, s.stretch_code, p.plaza_order, p.plaza_name
         FROM user_plaza_access upa
         JOIN plazas p ON p.plaza_id = upa.plaza_id
         JOIN stretches s ON s.id = p.stretch_id
         ORDER BY s.stretch_code, p.plaza_order`
      ),
    ]);

    const stretchesByUser = new Map<string, AssignedStretch[]>();
    for (const row of stretchAccessResult.rows) {
      const list = stretchesByUser.get(row.user_id) ?? [];
      list.push({
        id: row.id,
        stretchCode: row.stretch_code,
        stretchName: row.stretch_name,
      });
      stretchesByUser.set(row.user_id, list);
    }

    const plazasByUser = new Map<string, AssignedPlaza[]>();
    for (const row of plazaAccessResult.rows) {
      const list = plazasByUser.get(row.user_id) ?? [];
      list.push({
        plazaId: row.plaza_id,
        stretchId: row.stretch_id,
        stretchCode: row.stretch_code,
        plazaOrder: row.plaza_order,
        plazaName: row.plaza_name,
      });
      plazasByUser.set(row.user_id, list);
    }

    const users = usersResult.rows.map((row) => {
      const assignedStretches = stretchesByUser.get(row.id) ?? [];
      const assignedPlazas = plazasByUser.get(row.id) ?? [];
      return {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
        isVerified: row.is_verified,
        canViewDashboard: row.can_view_dashboard,
        createdAt: row.created_at.toISOString(),
        assignedStretchIds: assignedStretches.map((s) => s.id),
        assignedPlazaIds: assignedPlazas.map((p) => p.plazaId),
        assignedStretches,
        assignedPlazas,
      };
    });

    res.json({ status: 'ok', users });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch users.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.patch('/users/:id/verify', async (req: Request, res: Response) => {
  const targetUserId = req.params.id;
  const { isVerified } = (req.body ?? {}) as { isVerified?: boolean };

  if (typeof isVerified !== 'boolean') {
    res.status(400).json({ status: 'error', message: 'isVerified boolean is required.' });
    return;
  }

  if (targetUserId === req.user?.id && !isVerified) {
    res.status(400).json({
      status: 'error',
      message: 'You cannot suspend or unverify your own active admin account.',
    });
    return;
  }

  try {
    const db = getPool();
    const updateResult = await db.query<{ id: string }>(
      `UPDATE user_profiles SET is_verified = $1 WHERE id = $2 RETURNING id`,
      [isVerified, targetUserId]
    );

    if (updateResult.rows.length === 0) {
      res.status(404).json({ status: 'error', message: 'User not found.' });
      return;
    }

    const user = await loadUserProfileWithScope(targetUserId);
    res.json({ status: 'ok', user });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update verification status.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.patch('/users/:id/permissions', async (req: Request, res: Response) => {
  const targetUserId = req.params.id;
  const { canViewDashboard, role } = (req.body ?? {}) as {
    canViewDashboard?: boolean;
    role?: UserRole;
  };

  if (canViewDashboard === undefined && role === undefined) {
    res.status(400).json({
      status: 'error',
      message: 'Provide canViewDashboard and/or role to update.',
    });
    return;
  }

  if (role !== undefined && !['admin', 'ihmcl', 'toll_plaza'].includes(role)) {
    res.status(400).json({
      status: 'error',
      message: 'Invalid role. Must be admin, ihmcl, or toll_plaza.',
    });
    return;
  }

  if (targetUserId === req.user?.id && role !== undefined && role !== 'admin') {
    res.status(400).json({
      status: 'error',
      message: 'You cannot demote your own admin account.',
    });
    return;
  }

  try {
    const db = getPool();
    const fields: string[] = [];
    const values: unknown[] = [];

    if (typeof canViewDashboard === 'boolean') {
      values.push(canViewDashboard);
      fields.push(`can_view_dashboard = $${values.length}`);
    }

    if (role !== undefined) {
      values.push(role);
      fields.push(`role = $${values.length}`);
    }

    values.push(targetUserId);
    const updateResult = await db.query<{ id: string }>(
      `UPDATE user_profiles
       SET ${fields.join(', ')}
       WHERE id = $${values.length}
       RETURNING id`,
      values
    );

    if (updateResult.rows.length === 0) {
      res.status(404).json({ status: 'error', message: 'User not found.' });
      return;
    }

    const user = await loadUserProfileWithScope(targetUserId);
    res.json({ status: 'ok', user });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update user permissions.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.put('/users/:id/access', async (req: Request, res: Response) => {
  const targetUserId = req.params.id;
  const { stretchIds, plazaIds } = (req.body ?? {}) as {
    stretchIds?: unknown;
    plazaIds?: unknown;
  };

  if (!Array.isArray(stretchIds) || !Array.isArray(plazaIds)) {
    res.status(400).json({
      status: 'error',
      message: 'stretchIds and plazaIds arrays are required.',
    });
    return;
  }

  const cleanStretchIds = [...new Set(stretchIds.map(Number).filter(Number.isInteger))];
  const cleanPlazaIds = [...new Set(plazaIds.map(Number).filter(Number.isInteger))];

  const db = getPool();
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const userResult = await client.query<{ id: string; role: UserRole }>(
      `SELECT id, role FROM user_profiles WHERE id = $1`,
      [targetUserId]
    );

    if (userResult.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ status: 'error', message: 'User not found.' });
      return;
    }

    if (userResult.rows[0].role !== 'toll_plaza') {
      await client.query('ROLLBACK');
      res.status(400).json({
        status: 'error',
        message: 'Stretch and plaza scoping applies only to toll_plaza users.',
      });
      return;
    }

    await client.query(`DELETE FROM user_stretch_access WHERE user_id = $1`, [targetUserId]);
    await client.query(`DELETE FROM user_plaza_access WHERE user_id = $1`, [targetUserId]);

    if (cleanStretchIds.length > 0) {
      await client.query(
        `INSERT INTO user_stretch_access (user_id, stretch_id)
         SELECT $1, id FROM stretches WHERE id = ANY($2::int[])
         ON CONFLICT DO NOTHING`,
        [targetUserId, cleanStretchIds]
      );
    }

    if (cleanPlazaIds.length > 0) {
      await client.query(
        `INSERT INTO user_plaza_access (user_id, plaza_id)
         SELECT $1, plaza_id FROM plazas WHERE plaza_id = ANY($2::int[])
         ON CONFLICT DO NOTHING`,
        [targetUserId, cleanPlazaIds]
      );
    }

    await client.query('COMMIT');

    const updatedUser = await loadUserProfileWithScope(targetUserId);
    res.json({ status: 'ok', user: updatedUser });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Unable to update access scope.';
    res.status(500).json({ status: 'error', message });
  } finally {
    client.release();
  }
});

adminRouter.delete('/users/:id', async (req: Request, res: Response) => {
  const targetUserId = req.params.id;

  if (targetUserId === req.user?.id) {
    res.status(400).json({
      status: 'error',
      message: 'You cannot delete your own active admin account.',
    });
    return;
  }

  try {
    const db = getPool();
    const existing = await db.query<{ id: string }>(
      `SELECT id FROM user_profiles WHERE id = $1`,
      [targetUserId]
    );

    if (existing.rows.length === 0) {
      res.status(404).json({ status: 'error', message: 'User not found.' });
      return;
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
    if (error && !error.message.toLowerCase().includes('not found')) {
      res.status(500).json({ status: 'error', message: error.message });
      return;
    }

    // Ensure profile is removed even if auth record was already missing
    await db.query(`DELETE FROM user_profiles WHERE id = $1`, [targetUserId]);
    res.json({ status: 'ok', deletedUserId: targetUserId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to delete user.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.get('/locations', async (_req: Request, res: Response) => {
  try {
    const db = getPool();
    const [stretchesResult, plazasResult] = await Promise.all([
      db.query<{
        id: number;
        stretch_code: string;
        stretch_name: string | null;
        created_at: Date;
      }>(
        `SELECT id, stretch_code, stretch_name, created_at
         FROM stretches
         ORDER BY stretch_code`
      ),
      db.query<{
        plaza_id: number;
        stretch_id: number;
        stretch_code: string;
        plaza_order: number;
        plaza_name: string;
      }>(
        `SELECT p.plaza_id, p.stretch_id, s.stretch_code, p.plaza_order, p.plaza_name
         FROM plazas p
         JOIN stretches s ON s.id = p.stretch_id
         ORDER BY s.stretch_code, p.plaza_order`
      ),
    ]);

    res.json({
      status: 'ok',
      stretches: stretchesResult.rows.map((s) => ({
        id: s.id,
        stretchCode: s.stretch_code,
        stretchName: s.stretch_name,
        createdAt: s.created_at.toISOString(),
      })),
      plazas: plazasResult.rows.map((p) => ({
        plazaId: p.plaza_id,
        stretchId: p.stretch_id,
        stretchCode: p.stretch_code,
        plazaOrder: p.plaza_order,
        plazaName: p.plaza_name,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch stretches and plazas.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.post('/stretches', async (req: Request, res: Response) => {
  const { stretchCode, stretchName } = (req.body ?? {}) as {
    stretchCode?: string;
    stretchName?: string;
  };

  const code = (stretchCode ?? '').trim().toUpperCase();
  const name = (stretchName ?? '').trim() || null;

  if (!code) {
    res.status(400).json({ status: 'error', message: 'stretchCode is required.' });
    return;
  }

  try {
    const db = getPool();
    const result = await db.query<{
      id: number;
      stretch_code: string;
      stretch_name: string | null;
      created_at: Date;
    }>(
      `INSERT INTO stretches (stretch_code, stretch_name)
       VALUES ($1, $2)
       ON CONFLICT (stretch_code) DO UPDATE
       SET stretch_name = COALESCE(EXCLUDED.stretch_name, stretches.stretch_name)
       RETURNING id, stretch_code, stretch_name, created_at`,
      [code, name]
    );

    const row = result.rows[0];
    res.status(201).json({
      status: 'ok',
      stretch: {
        id: row.id,
        stretchCode: row.stretch_code,
        stretchName: row.stretch_name,
        createdAt: row.created_at.toISOString(),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save stretch.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.post('/plazas', async (req: Request, res: Response) => {
  const { plazaId, stretchId, plazaOrder, plazaName } = (req.body ?? {}) as {
    plazaId?: number;
    stretchId?: number;
    plazaOrder?: number;
    plazaName?: string;
  };

  const parsedPlazaId = Number(plazaId);
  const parsedStretchId = Number(stretchId);
  const parsedOrder = Number(plazaOrder);
  const cleanName = (plazaName ?? '').trim();

  if (
    !Number.isInteger(parsedPlazaId) ||
    parsedPlazaId <= 0 ||
    !Number.isInteger(parsedStretchId) ||
    parsedStretchId <= 0 ||
    !Number.isInteger(parsedOrder) ||
    parsedOrder <= 0 ||
    !cleanName
  ) {
    res.status(400).json({
      status: 'error',
      message: 'Valid integer plazaId, stretchId, plazaOrder, and plazaName are required.',
    });
    return;
  }

  try {
    const db = getPool();
    const result = await db.query<{
      plaza_id: number;
      stretch_id: number;
      plaza_order: number;
      plaza_name: string;
    }>(
      `INSERT INTO plazas (plaza_id, stretch_id, plaza_order, plaza_name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (plaza_id) DO UPDATE
       SET stretch_id = EXCLUDED.stretch_id,
           plaza_order = EXCLUDED.plaza_order,
           plaza_name = EXCLUDED.plaza_name
       RETURNING plaza_id, stretch_id, plaza_order, plaza_name`,
      [parsedPlazaId, parsedStretchId, parsedOrder, cleanName]
    );

    const row = result.rows[0];
    res.status(201).json({
      status: 'ok',
      plaza: {
        plazaId: row.plaza_id,
        stretchId: row.stretch_id,
        plazaOrder: row.plaza_order,
        plazaName: row.plaza_name,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save plaza.';
    res.status(500).json({ status: 'error', message });
  }
});

adminRouter.post('/locations/seed-sample', async (_req: Request, res: Response) => {
  const db = getPool();
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const stretchRes = await client.query<{ id: number; stretch_code: string }>(
      `INSERT INTO stretches (stretch_code, stretch_name)
       VALUES
         ('AJE-1', 'Amritsar - Jamnagar Economic Corridor (Package 1)'),
         ('AJE-2', 'Amritsar - Jamnagar Economic Corridor (Package 2)')
       ON CONFLICT (stretch_code) DO UPDATE
       SET stretch_name = COALESCE(stretches.stretch_name, EXCLUDED.stretch_name)
       RETURNING id, stretch_code`
    );

    const stretchMap = new Map(stretchRes.rows.map((r) => [r.stretch_code, r.id]));
    const aje1Id = stretchMap.get('AJE-1');
    const aje2Id = stretchMap.get('AJE-2');

    const samplePlazas = [
      { plazaId: 536123, stretchId: aje1Id, order: 1, name: 'Sangariya Toll Plaza' },
      { plazaId: 536772, stretchId: aje1Id, order: 2, name: '14SSW' },
      { plazaId: 536124, stretchId: aje1Id, order: 3, name: 'Chohilanwali Toll Plaza' },
      { plazaId: 546007, stretchId: aje1Id, order: 4, name: 'Jaitpur' },
      { plazaId: 536724, stretchId: aje2Id, order: 1, name: 'Dadal G' },
      { plazaId: 536722, stretchId: aje2Id, order: 2, name: 'TP21 Deora' },
      { plazaId: 536487, stretchId: aje2Id, order: 3, name: 'Jajoosan' },
      { plazaId: 536486, stretchId: aje2Id, order: 4, name: 'TP23 Mokhupura' },
    ];

    for (const p of samplePlazas) {
      if (!p.stretchId) continue;
      await client.query(
        `INSERT INTO plazas (plaza_id, stretch_id, plaza_order, plaza_name)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (plaza_id) DO NOTHING`,
        [p.plazaId, p.stretchId, p.order, p.name]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ status: 'ok', message: 'Sample stretches and plazas seeded.' });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Unable to seed sample locations.';
    res.status(500).json({ status: 'error', message });
  } finally {
    client.release();
  }
});
