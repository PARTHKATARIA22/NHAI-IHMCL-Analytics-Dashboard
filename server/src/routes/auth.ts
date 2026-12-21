import { Router, type Request, type Response } from 'express';
import { env } from '../config/env.js';
import { getPool } from '../db/pool.js';
import { getSupabaseAdmin } from '../db/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import type { UserRole } from '../types/auth.js';

export const authRouter = Router();

const ALLOWED_ROLES: readonly UserRole[] = ['admin', 'ihmcl', 'toll_plaza'];

interface RegisterBody {
  email?: string;
  password?: string;
  fullName?: string;
  role?: string;
  adminBootstrapCode?: string;
}

authRouter.get('/bootstrap-status', async (_req: Request, res: Response) => {
  try {
    const db = getPool();
    const result = await db.query<{ admin_count: number }>(
      `SELECT COUNT(*)::int AS admin_count FROM user_profiles WHERE role = 'admin'`
    );
    const hasAdmin = (result.rows[0]?.admin_count ?? 0) > 0;
    res.json({
      hasAdmin,
      requiresBootstrapCode: hasAdmin && Boolean(env.adminBootstrapSecret),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to check bootstrap status.';
    res.status(500).json({ status: 'error', message });
  }
});

authRouter.post('/register', async (req: Request, res: Response) => {
  const { email, password, fullName, role, adminBootstrapCode } =
    (req.body ?? {}) as RegisterBody;

  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const cleanName = (fullName ?? '').trim();
  const requestedRole = (role ?? '').trim() as UserRole;

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ status: 'error', message: 'Please provide a valid email address.' });
    return;
  }

  if (!password || password.length < 6) {
    res.status(400).json({
      status: 'error',
      message: 'Password must be at least 6 characters long.',
    });
    return;
  }

  if (!cleanName) {
    res.status(400).json({ status: 'error', message: 'Full name is required.' });
    return;
  }

  if (!ALLOWED_ROLES.includes(requestedRole)) {
    res.status(400).json({
      status: 'error',
      message: 'Role must be one of: admin, ihmcl, toll_plaza.',
    });
    return;
  }

  const db = getPool();
  let createdAuthUserId: string | null = null;

  try {
    let isVerified = false;

    if (requestedRole === 'admin') {
      const adminCheck = await db.query<{ admin_count: number }>(
        `SELECT COUNT(*)::int AS admin_count FROM user_profiles WHERE role = 'admin'`
      );
      const adminCount = adminCheck.rows[0]?.admin_count ?? 0;

      if (adminCount === 0) {
        // First administrator bootstrap
        isVerified = true;
      } else if (
        env.adminBootstrapSecret &&
        adminBootstrapCode &&
        adminBootstrapCode === env.adminBootstrapSecret
      ) {
        isVerified = true;
      } else {
        res.status(403).json({
          status: 'error',
          code: 'ADMIN_REGISTRATION_RESTRICTED',
          message:
            'An administrator already exists. New admin accounts must be approved or promoted by an existing Admin.',
        });
        return;
      }
    }

    const existingEmail = await db.query<{ id: string }>(
      `SELECT id FROM user_profiles WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );
    if (existingEmail.rows.length > 0) {
      res.status(409).json({
        status: 'error',
        message: 'An account with this email already exists.',
      });
      return;
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: cleanName },
    });

    if (authError || !authData.user) {
      const status = authError?.message.toLowerCase().includes('already') ? 409 : 400;
      res.status(status).json({
        status: 'error',
        message: authError?.message || 'Failed to create Supabase Auth user.',
      });
      return;
    }

    createdAuthUserId = authData.user.id;

    const insertResult = await db.query<{
      id: string;
      email: string;
      full_name: string | null;
      role: UserRole;
      is_verified: boolean;
      can_view_dashboard: boolean;
      created_at: Date;
    }>(
      `INSERT INTO user_profiles (id, email, full_name, role, is_verified, can_view_dashboard)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING id, email, full_name, role, is_verified, can_view_dashboard, created_at`,
      [createdAuthUserId, normalizedEmail, cleanName, requestedRole, isVerified]
    );

    const profile = insertResult.rows[0];
    res.status(201).json({
      status: 'ok',
      message: isVerified
        ? 'Administrator account created and verified. You can sign in now.'
        : 'Registration submitted. An administrator must verify your account before you can access the portal.',
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role: profile.role,
        isVerified: profile.is_verified,
        canViewDashboard: profile.can_view_dashboard,
        createdAt: profile.created_at.toISOString(),
      },
    });
  } catch (err) {
    if (createdAuthUserId) {
      try {
        await getSupabaseAdmin().auth.admin.deleteUser(createdAuthUserId);
      } catch {
        // Best-effort rollback if profile insertion fails
      }
    }
    const message = err instanceof Error ? err.message : 'Registration failed.';
    res.status(500).json({ status: 'error', message });
  }
});

authRouter.get('/me', requireAuth, (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    user: req.user,
  });
});
