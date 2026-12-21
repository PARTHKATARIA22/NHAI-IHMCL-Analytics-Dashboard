import type { NextFunction, Request, Response } from 'express';
import { getPool } from '../db/pool.js';
import { verifySupabaseJwt } from '../db/supabase.js';
import type {
  AssignedPlaza,
  AssignedStretch,
  AuthenticatedUser,
  UserRole,
} from '../types/auth.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_verified: boolean;
  can_view_dashboard: boolean;
  created_at: Date | string;
}

export async function loadUserProfileWithScope(
  userId: string
): Promise<AuthenticatedUser | null> {
  const db = getPool();

  const profileResult = await db.query<ProfileRow>(
    `SELECT id, email, full_name, role, is_verified, can_view_dashboard, created_at
     FROM user_profiles
     WHERE id = $1`,
    [userId]
  );

  const profile = profileResult.rows[0];
  if (!profile) {
    return null;
  }

  const [stretchesResult, plazasResult] = await Promise.all([
    db.query<{ id: number; stretch_code: string; stretch_name: string | null }>(
      `SELECT s.id, s.stretch_code, s.stretch_name
       FROM user_stretch_access usa
       JOIN stretches s ON s.id = usa.stretch_id
       WHERE usa.user_id = $1
       ORDER BY s.stretch_code`,
      [userId]
    ),
    db.query<{
      plaza_id: number;
      stretch_id: number;
      stretch_code: string;
      plaza_order: number;
      plaza_name: string;
    }>(
      `SELECT p.plaza_id, p.stretch_id, s.stretch_code, p.plaza_order, p.plaza_name
       FROM user_plaza_access upa
       JOIN plazas p ON p.plaza_id = upa.plaza_id
       JOIN stretches s ON s.id = p.stretch_id
       WHERE upa.user_id = $1
       ORDER BY s.stretch_code, p.plaza_order`,
      [userId]
    ),
  ]);

  const assignedStretches: AssignedStretch[] = stretchesResult.rows.map((row) => ({
    id: row.id,
    stretchCode: row.stretch_code,
    stretchName: row.stretch_name,
  }));

  const assignedPlazas: AssignedPlaza[] = plazasResult.rows.map((row) => ({
    plazaId: row.plaza_id,
    stretchId: row.stretch_id,
    stretchCode: row.stretch_code,
    plazaOrder: row.plaza_order,
    plazaName: row.plaza_name,
  }));

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    isVerified: profile.is_verified,
    canViewDashboard: profile.can_view_dashboard,
    createdAt:
      profile.created_at instanceof Date
        ? profile.created_at.toISOString()
        : String(profile.created_at),
    assignedStretchIds: assignedStretches.map((s) => s.id),
    assignedPlazaIds: assignedPlazas.map((p) => p.plazaId),
    assignedStretches,
    assignedPlazas,
  };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      status: 'error',
      code: 'MISSING_TOKEN',
      message: 'Authorization Bearer token is required.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      status: 'error',
      code: 'MISSING_TOKEN',
      message: 'Authorization Bearer token is empty.',
    });
    return;
  }

  try {
    const authUser = await verifySupabaseJwt(token);
    const profile = await loadUserProfileWithScope(authUser.id);

    if (!profile) {
      res.status(403).json({
        status: 'error',
        code: 'PROFILE_NOT_FOUND',
        message: 'User profile record was not found. Please register through the portal.',
      });
      return;
    }

    req.user = profile;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication failed.';
    res.status(401).json({
      status: 'error',
      code: 'INVALID_TOKEN',
      message,
    });
  }
}

export function requireVerified(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      status: 'error',
      code: 'UNAUTHENTICATED',
      message: 'Authentication required.',
    });
    return;
  }

  if (!req.user.isVerified) {
    res.status(403).json({
      status: 'error',
      code: 'ACCOUNT_NOT_VERIFIED',
      message: 'Your account is pending administrator verification.',
    });
    return;
  }

  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        status: 'error',
        code: 'UNAUTHENTICATED',
        message: 'Authentication required.',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        status: 'error',
        code: 'FORBIDDEN_ROLE',
        message: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }

    next();
  };
}

export function requireDashboardAccess(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      status: 'error',
      code: 'UNAUTHENTICATED',
      message: 'Authentication required.',
    });
    return;
  }

  if (req.user.role !== 'admin' && !req.user.canViewDashboard) {
    res.status(403).json({
      status: 'error',
      code: 'DASHBOARD_DISABLED',
      message: 'Dashboard visibility is currently disabled for your account.',
    });
    return;
  }

  next();
}
