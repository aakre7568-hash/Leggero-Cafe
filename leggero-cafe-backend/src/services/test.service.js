import { supabase } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';

const TABLE_NAME = 'test';

function getClient() {
  if (!supabase) {
    throw new ApiError(500, 'Supabase client is not configured');
  }
  return supabase;
}

export async function insertTestName(name) {
  const client = getClient();
  const { data, error } = await client
    .from(TABLE_NAME)
    .insert([{ name }])
    .select()
    .single();

  if (error) {
    throw new ApiError(502, `Supabase insert failed: ${error.message}`, error);
  }

  return data;
}

export async function listTestNames() {
  const client = getClient();
  const { data, error } = await client
    .from(TABLE_NAME)
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new ApiError(502, `Supabase query failed: ${error.message}`, error);
  }

  return data;
}
