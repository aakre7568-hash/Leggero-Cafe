import crypto from 'node:crypto';
import { supabase, supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';

const RESERVED_QUERY_PARAMS = new Set(['limit', 'offset', 'orderBy', 'order', 'select']);

function hashUserSecret(value) {
  const str = String(value ?? '').trim();
  if (!str) return null;
  if (str.startsWith('scrypt:')) return str;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(str, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyUserSecret(input, stored) {
  if (!stored) return false;
  const candidate = String(input ?? '');
  if (!stored.startsWith('scrypt:')) return false;
  const [, salt, originalHash] = stored.split(':');
  if (!salt || !originalHash || originalHash.length !== 128) return false;
  if (!/^[0-9a-f]+$/i.test(salt) || !/^[0-9a-f]+$/i.test(originalHash)) return false;
  try {
    const derived = crypto.scryptSync(candidate, salt, 64).toString('hex');
    const a = Buffer.from(derived, 'hex');
    const b = Buffer.from(originalHash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

async function assertUniqueUserPin(client, pin, excludeUserId = null) {
  const rawPin = String(pin ?? '').trim();
  if (!rawPin || rawPin.startsWith('scrypt:')) return;
  const { data: activeUsers, error } = await client
    .from('users')
    .select('id, pin_code_hash')
    .eq('is_active', true)
    .not('pin_code_hash', 'is', null);
  if (error) {
    throw new ApiError(502, 'Unable to verify PIN uniqueness', error);
  }
  const duplicate = (activeUsers || []).find(
    (candidate) =>
      candidate.id !== excludeUserId && verifyUserSecret(rawPin, candidate.pin_code_hash)
  );
  if (duplicate) {
    throw new ApiError(409, 'This POS PIN is already used by another active account');
  }
}

function normalizePayload(tableName, payload) {
  if (tableName !== 'users' || !payload || typeof payload !== 'object') return payload;
  const next = { ...payload };
  if ('password' in next) {
    if (String(next.password ?? '').trim()) next.password_hash = hashUserSecret(next.password);
    delete next.password;
  } else if ('password_hash' in next && String(next.password_hash ?? '').trim()) {
    next.password_hash = hashUserSecret(next.password_hash);
  }
  if ('pin_code' in next) {
    if (String(next.pin_code ?? '').trim()) next.pin_code_hash = hashUserSecret(next.pin_code);
    delete next.pin_code;
  } else if ('pin_code_hash' in next && String(next.pin_code_hash ?? '').trim()) {
    next.pin_code_hash = hashUserSecret(next.pin_code_hash);
  }
  return next;
}

function getClient() {
  const client = supabaseAdmin || supabase;
  if (!client) {
    throw new ApiError(500, 'Supabase client is not configured');
  }
  return client;
}

function normalizePhone(raw) {
  return String(raw ?? '').replace(/\D/g, '');
}

function phoneFromNotes(notes) {
  const match = String(notes ?? '').match(/(?:^|[·])\s*Phone:\s*([^·]+)/i);
  return match?.[1]?.trim() || '';
}

export async function assertDeliveryPhoneNotBlocked(client, order) {
  if (!['delivery', 'online'].includes(String(order?.order_type || '').toLowerCase())) {
    return;
  }

  const rawPhone = order.customer_phone ?? phoneFromNotes(order.notes);
  if (!String(rawPhone ?? '').trim()) return;
  const phone = normalizePhone(rawPhone);
  if (!/^\d{7,15}$/.test(phone)) {
    throw new ApiError(400, 'Delivery phone number must contain 7 to 15 digits');
  }

  const { data, error } = await client
    .from('blocked_phones')
    .select('phone, reason')
    .eq('phone', phone)
    .maybeSingle();

  if (error) {
    console.error('Delivery phone block lookup failed', error);
    throw new ApiError(503, 'Could not verify delivery phone block status');
  }
  if (data) {
    throw new ApiError(409, `Delivery phone number is blocked: ${data.reason}`);
  }
}

function applyPrimaryKey(query, primaryKey, keyValues) {
  if (Array.isArray(primaryKey)) {
    let q = query;
    for (const col of primaryKey) {
      q = q.eq(col, keyValues[col]);
    }
    return q;
  }
  return query.eq(primaryKey, keyValues[primaryKey]);
}

function handleSupabaseError(action, tableName, error) {
  if (error.code === 'P0001' && String(error.message).startsWith('Delivery phone number is blocked:')) {
    throw new ApiError(409, error.message, error);
  }
  if (error.code === '22023' && /phone number/i.test(String(error.message))) {
    throw new ApiError(400, error.message, error);
  }
  if (error.code === 'PGRST116') {
    throw new ApiError(404, `Record not found in ${tableName}`);
  }
  if (error.code === '23505') {
    throw new ApiError(409, `Duplicate record in ${tableName}: ${error.message}`, error);
  }
  if (
    error.code === '23502' ||
    error.code === '23503' ||
    error.code === '23514' ||
    error.code === '22P02' ||
    error.code === 'PGRST204'
  ) {
    throw new ApiError(400, `Invalid data for ${tableName}: ${error.message}`, error);
  }
  if (error.code === '42501') {
    throw new ApiError(403, `Permission denied on ${tableName}: ${error.message}`, error);
  }
  throw new ApiError(502, `Supabase ${action} failed on ${tableName}: ${error.message}`, error);
}

/**
 * Factory returning insert, list, getById, update, and remove operations
 * for a given table configuration backed by Supabase.
 */
export function createCrudService(tableConfig) {
  const { name: tableName, primaryKey, defaultOrder } = tableConfig;

  return {
    async list(queryParams = {}) {
      const client = getClient();
      const limit = Math.min(Math.max(Number.parseInt(queryParams.limit, 10) || 50, 1), 500);
      const offset = Math.max(Number.parseInt(queryParams.offset, 10) || 0, 0);
      const selectCols = queryParams.select || '*';
      const orderBy = queryParams.orderBy || defaultOrder;
      const ascending = String(queryParams.order || 'desc').toLowerCase() === 'asc';

      let query = client
        .from(tableName)
        .select(selectCols, { count: 'exact' })
        .range(offset, offset + limit - 1);

      for (const [key, value] of Object.entries(queryParams)) {
        if (!RESERVED_QUERY_PARAMS.has(key) && value !== undefined && value !== '') {
          query = query.eq(key, value);
        }
      }

      if (orderBy) {
        query = query.order(orderBy, { ascending });
      }

      const { data, error, count } = await query;
      if (error) handleSupabaseError('select', tableName, error);

      return { data, count, limit, offset };
    },

    async getById(keyValues) {
      const client = getClient();
      let query = client.from(tableName).select('*');
      query = applyPrimaryKey(query, primaryKey, keyValues);

      const { data, error } = await query.single();
      if (error) handleSupabaseError('select', tableName, error);
      return data;
    },

    async create(payload) {
      if (tableName === 'orders' && String(payload?.status || '').trim().toLowerCase() === 'cancelled') {
        throw new ApiError(409, 'Use the POS cancellation operation to cancel orders');
      }
      const client = getClient();
      if (tableName === 'users') {
        await assertUniqueUserPin(client, payload?.pin_code ?? payload?.pin_code_hash);
      }
      const normalized = normalizePayload(tableName, payload);
      if (tableName === 'orders') {
        await assertDeliveryPhoneNotBlocked(client, normalized);
      }
      const { data, error } = await client
        .from(tableName)
        .insert([normalized])
        .select()
        .single();

      if (error) handleSupabaseError('insert', tableName, error);
      return data;
    },

    async update(keyValues, payload) {
      if (tableName === 'orders' && String(payload?.status || '').trim().toLowerCase() === 'cancelled') {
        throw new ApiError(409, 'Use the POS cancellation operation to cancel orders');
      }
      const client = getClient();
      if (tableName === 'users') {
        await assertUniqueUserPin(
          client,
          payload?.pin_code ?? payload?.pin_code_hash,
          keyValues?.id || null
        );
      }
      const normalized = normalizePayload(tableName, payload);
      if (
        tableName === 'orders' &&
        (Object.prototype.hasOwnProperty.call(normalized, 'customer_phone') ||
          ['delivery', 'online'].includes(String(normalized.order_type || '').toLowerCase()))
      ) {
        let order = normalized;
        if (
          !Object.prototype.hasOwnProperty.call(normalized, 'order_type') ||
          !Object.prototype.hasOwnProperty.call(normalized, 'customer_phone')
        ) {
          const { data: existing, error } = await client
            .from('orders')
            .select('order_type, customer_phone, notes')
            .eq('id', keyValues.id)
            .maybeSingle();
          if (error) handleSupabaseError('select', tableName, error);
          if (!existing) throw new ApiError(404, 'Record not found in orders');
          order = { ...existing, ...normalized };
        }
        await assertDeliveryPhoneNotBlocked(client, order);
      }
      let query = client.from(tableName).update(normalized);
      query = applyPrimaryKey(query, primaryKey, keyValues);

      const { data, error } = await query.select().single();
      if (error) handleSupabaseError('update', tableName, error);
      return data;
    },

    async remove(keyValues) {
      if (tableName === 'orders') {
        if (!supabaseAdmin) {
          throw new ApiError(
            500,
            'SUPABASE_SERVICE_ROLE_KEY is missing or invalid. Set the Supabase secret/service-role key in the backend environment.'
          );
        }

        const orderId = Array.isArray(primaryKey)
          ? keyValues[primaryKey[0]]
          : keyValues[primaryKey];
        if (!orderId) throw new ApiError(400, 'Order ID is required');

        const { data, error } = await supabaseAdmin.rpc(
          'delete_order_with_operational_children',
          { p_order_id: orderId }
        );
        if (error?.code === 'P0002') throw new ApiError(404, 'Order not found');
        if (error?.code === 'PGRST202') {
          throw new ApiError(
            503,
            'Order deletion is not installed in the database. Apply migration 009_restore_order_delete_rpc.sql, then retry.',
            error
          );
        }
        if (error?.code === '42501') {
          throw new ApiError(
            503,
            'Supabase denied order deletion because of database permissions. Apply migration 011_fix_order_delete_rpc_owner.sql and verify the backend uses SUPABASE_SERVICE_ROLE_KEY.',
            error
          );
        }
        if (error) handleSupabaseError('delete', tableName, error);
        if (!data) throw new ApiError(502, 'Order deletion returned no record');
        return data;
      }

      const client = getClient();
      let query = client.from(tableName).delete();
      query = applyPrimaryKey(query, primaryKey, keyValues);

      const { data, error } = await query.select().single();
      if (error) handleSupabaseError('delete', tableName, error);
      return data;
    },
  };
}
