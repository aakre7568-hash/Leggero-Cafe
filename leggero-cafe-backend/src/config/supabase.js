import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

export function isSupabaseConfigured() {
  return Boolean(env.SUPABASE_URL && (env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY));
}

function isServiceRoleKey(key) {
  if (!key) return false;
  return key.startsWith('eyJ') || key.startsWith('sb_secret_');
}

export const supabase =
  env.SUPABASE_URL && env.SUPABASE_ANON_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY)
    : null;

export const supabaseAdmin =
  env.SUPABASE_URL && isServiceRoleKey(env.SUPABASE_SERVICE_ROLE_KEY)
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      })
    : null;

export const pgPool = env.DATABASE_URL
  ? new Pool({
      connectionString: env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : null;
