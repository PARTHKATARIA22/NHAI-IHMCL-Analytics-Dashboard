import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { env } from '../config/env.js';

let supabaseAdminClient: SupabaseClient | null = null;
let supabaseVerifierClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured in server/.env.'
    );
  }

  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return supabaseAdminClient;
}

function getSupabaseVerifier(): SupabaseClient {
  const key = env.supabaseServiceRoleKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) must be configured in server/.env.'
    );
  }

  if (!supabaseVerifierClient) {
    supabaseVerifierClient = createClient(env.supabaseUrl, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return supabaseVerifierClient;
}

export async function verifySupabaseJwt(token: string): Promise<User> {
  const client = getSupabaseVerifier();
  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user) {
    throw new Error(error?.message || 'Invalid or expired access token.');
  }

  return data.user;
}
