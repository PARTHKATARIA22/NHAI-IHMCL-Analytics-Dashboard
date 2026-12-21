import { closePool, getPool } from '../db/pool.js';
import { getSupabaseAdmin } from '../db/supabase.js';
import type { UserRole } from '../types/auth.js';

const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'Ihmcl@123';

interface DemoAccount {
  email: string;
  fullName: string;
  role: UserRole;
  isVerified: boolean;
  canViewDashboard: boolean;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: 'admin@ihmcl.com',
    fullName: 'IHMCL System Admin',
    role: 'admin',
    isVerified: true,
    canViewDashboard: true,
  },
  {
    email: 'ihmcl@ihmcl.com',
    fullName: 'IHMCL Data Operator',
    role: 'ihmcl',
    isVerified: true,
    canViewDashboard: true,
  },
  {
    email: 'tollplaza@ihmcl.com',
    fullName: 'AJE-1 Toll Plaza Operator',
    role: 'toll_plaza',
    isVerified: true,
    canViewDashboard: true,
  },
];

async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  const supabaseAdmin = getSupabaseAdmin();
  let page = 1;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw new Error(error.message);
    const found = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) return found.id;
    if (data.users.length < 200) return null;
    page++;
  }
}

async function seedDemoUsers() {
  const supabaseAdmin = getSupabaseAdmin();
  const db = getPool();

  for (const account of DEMO_ACCOUNTS) {
    let userId = await findAuthUserIdByEmail(account.email);

    if (userId) {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: account.fullName },
      });
      if (error) throw new Error(`Failed updating ${account.email}: ${error.message}`);
      console.log(`Updated auth user: ${account.email}`);
    } else {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: account.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: account.fullName },
      });
      if (error || !data.user) {
        throw new Error(`Failed creating ${account.email}: ${error?.message}`);
      }
      userId = data.user.id;
      console.log(`Created auth user: ${account.email}`);
    }

    await db.query(
      `INSERT INTO user_profiles (id, email, full_name, role, is_verified, can_view_dashboard)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE
       SET email = EXCLUDED.email,
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           is_verified = EXCLUDED.is_verified,
           can_view_dashboard = EXCLUDED.can_view_dashboard`,
      [
        userId,
        account.email,
        account.fullName,
        account.role,
        account.isVerified,
        account.canViewDashboard,
      ]
    );

    // Ensure AJE-1 stretch exists and assign it to tollplaza@ihmcl.com
    if (account.role === 'toll_plaza') {
      const stretchRes = await db.query<{ id: number }>(
        `INSERT INTO stretches (stretch_code, stretch_name)
         VALUES ('AJE-1', 'Amritsar - Jamnagar Economic Corridor (Package 1)')
         ON CONFLICT (stretch_code) DO UPDATE
         SET stretch_code = EXCLUDED.stretch_code
         RETURNING id`
      );
      const aje1Id = stretchRes.rows[0]?.id;
      if (aje1Id) {
        await db.query(
          `INSERT INTO user_stretch_access (user_id, stretch_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [userId, aje1Id]
        );
      }
    }
  }

  console.log('\nDemo accounts ready:');
  for (const account of DEMO_ACCOUNTS) {
    console.log(`  ${account.role.padEnd(10)} -> ${account.email} / ${DEMO_PASSWORD}`);
  }
}

seedDemoUsers()
  .catch((err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
