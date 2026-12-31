import crypto from 'node:crypto';
import { Router } from 'express';
import { supabase, supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';
import { createAuthToken } from '../services/auth-token.service.js';
import { runLoginAttempt } from '../services/login-security.service.js';
import { requireAuth } from '../middlewares/auth.middleware.js';

const router = Router();

function getClient() {
  const client = supabaseAdmin || supabase;
  if (!client) {
    throw new ApiError(500, 'Supabase client is not configured');
  }
  return client;
}

export function hashSecret(value) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(value), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifySecret(input, stored) {
  if (!stored) return false;
  const candidate = String(input ?? '');
  if (stored.startsWith('scrypt:')) {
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
  return false;
}

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function sanitizeUser(user, roleName = null) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    full_name: user.full_name,
    phone: user.phone,
    avatar_url: user.avatar_url,
    role_id: user.role_id,
    role_name: roleName,
    has_pin: Boolean(user.pin_code_hash),
    default_branch_id: user.default_branch_id,
    is_active: user.is_active,
    last_login_at: user.last_login_at,
  };
}

router.post('/login', async (req, res, next) => {
  try {
    const login = await runLoginAttempt(req, 'staff_password', async ({ client, setUserId }) => {
      const identifier = String(req.body?.identifier || req.body?.email || req.body?.username || '').trim();
      const password = String(req.body?.password || '');

      if (!identifier || !password) {
        throw new ApiError(400, 'Email/username and password are required');
      }

      const pattern = escapeLikePattern(identifier);
      let { data: users, error } = await client
        .from('users')
        .select('*')
        .ilike('email', pattern)
        .limit(1);

      if (!error && (!users || users.length === 0)) {
        const usernameResult = await client
          .from('users')
          .select('*')
          .ilike('username', pattern)
          .limit(1);
        users = usernameResult.data;
        error = usernameResult.error;
      }

      if (error) {
        throw new ApiError(502, `Login lookup failed: ${error.message}`, error);
      }

      const user = users && users[0] ? users[0] : null;
      if (!user) {
        throw new ApiError(401, 'Invalid email/username or password');
      }
      setUserId(user.id);

      if (user.is_active === false) {
        throw new ApiError(403, 'This account is inactive. Contact an administrator.');
      }

      if (!user.password_hash) {
        throw new ApiError(
          401,
          'No password has been set for this account yet. Set a password first.'
        );
      }

      if (!verifySecret(password, user.password_hash)) {
        throw new ApiError(401, 'Invalid email/username or password');
      }

      const now = new Date().toISOString();
      await client.from('users').update({ last_login_at: now }).eq('id', user.id);

      let roleName = null;
      if (user.role_id) {
        const { data: role } = await client
          .from('roles')
          .select('name')
          .eq('id', user.role_id)
          .single();
        roleName = role?.name || null;
      }

      const token = createAuthToken(user.id, {
        role_id: user.role_id || null,
        role_name: roleName,
      });

      return {
        token,
        user: sanitizeUser({ ...user, last_login_at: now }, roleName),
      };
    });

    res.status(200).json({ success: true, ...login });
  } catch (err) {
    next(err);
  }
});

router.post('/pin', async (req, res, next) => {
  try {
    const login = await runLoginAttempt(req, 'staff_pin', async ({ client, setUserId }) => {
      const identifier = String(req.body?.identifier || req.body?.email || req.body?.username || '').trim();
      const pin = String(req.body?.pin || '').trim();

      if (!identifier) {
        throw new ApiError(400, 'Email or username is required');
      }
      if (!pin || pin.length < 4) {
        throw new ApiError(400, 'Enter a valid 4+ digit POS PIN');
      }

      const pattern = escapeLikePattern(identifier);
      let { data: users, error } = await client
        .from('users')
        .select('*')
        .eq('is_active', true)
        .not('pin_code_hash', 'is', null)
        .ilike('email', pattern)
        .limit(1);

      if (!error && (!users || users.length === 0)) {
        const usernameResult = await client
          .from('users')
          .select('*')
          .eq('is_active', true)
          .not('pin_code_hash', 'is', null)
          .ilike('username', pattern)
          .limit(1);
        users = usernameResult.data;
        error = usernameResult.error;
      }

      if (error) {
        throw new ApiError(502, `PIN account lookup failed: ${error.message}`, error);
      }
      const matched = users?.[0];
      if (!matched) {
        throw new ApiError(401, 'Invalid email/username or POS PIN');
      }
      if (!verifySecret(pin, matched.pin_code_hash)) {
        throw new ApiError(401, 'Invalid email/username or POS PIN');
      }
      setUserId(matched.id);

      const now = new Date().toISOString();
      await client.from('users').update({ last_login_at: now }).eq('id', matched.id);

      let roleName = null;
      if (matched.role_id) {
        const { data: role } = await client
          .from('roles')
          .select('name')
          .eq('id', matched.role_id)
          .single();
        roleName = role?.name || null;
      }

      const token = createAuthToken(matched.id, {
        role_id: matched.role_id || null,
        role_name: roleName,
      });

      return {
        token,
        user: sanitizeUser({ ...matched, last_login_at: now }, roleName),
      };
    });

    res.status(200).json({ success: true, ...login });
  } catch (err) {
    next(err);
  }
});

router.post('/customer/signup', async (req, res, next) => {
  try {
    const signup = await runLoginAttempt(req, 'customer_signup', async ({ client, setCustomerId }) => {
      const fullName = String(req.body?.full_name || '').trim();
      const phone = String(req.body?.phone || '').trim();
      const email = String(req.body?.email || '').trim();
      const password = String(req.body?.password || '');

      if (!fullName || !phone || password.length < 6) {
        throw new ApiError(400, 'Full name, phone, and a 6+ character password are required');
      }

      const { data: existing } = await client
        .from('customers')
        .select('id')
        .or(`phone.eq.${phone}${email ? `,email.eq.${email}` : ''}`)
        .limit(1);
      if (existing?.length) {
        throw new ApiError(409, 'A customer account already exists with this phone or email');
      }

      const { data: customer, error } = await client
        .from('customers')
        .insert({
          full_name: fullName,
          phone,
          email: email || null,
          password_hash: hashSecret(password),
          is_active: true,
        })
        .select('*')
        .single();

      if (error) {
        throw new ApiError(error.code === '23505' ? 409 : 502, 'Unable to create customer account', error);
      }
      setCustomerId(customer.id);

      const token = createAuthToken(`customer:${customer.id}`, { customer_id: customer.id });
      return {
        token,
        customer: {
          id: customer.id,
          full_name: customer.full_name,
          phone: customer.phone,
          email: customer.email,
        },
      };
    });
    res.status(201).json({ success: true, ...signup });
  } catch (err) {
    next(err);
  }
});

router.post('/customer/login', async (req, res, next) => {
  try {
    const login = await runLoginAttempt(req, 'customer_password', async ({ client, setCustomerId }) => {
      const identifier = String(req.body?.identifier || '').trim();
      const password = String(req.body?.password || '');
      if (!identifier || !password) {
        throw new ApiError(400, 'Phone/email and password are required');
      }

      const { data: customers, error } = await client
        .from('customers')
        .select('*')
        .or(`phone.eq.${identifier},email.eq.${identifier}`)
        .limit(1);

      if (error) {
        throw new ApiError(502, 'Customer login lookup failed', error);
      }
      const customer = customers?.[0];
      if (!customer) {
        throw new ApiError(401, 'Invalid customer credentials');
      }
      setCustomerId(customer.id);
      if (customer.is_active === false) {
        throw new ApiError(401, 'Invalid customer credentials');
      }
      if (!verifySecret(password, customer.password_hash)) {
        throw new ApiError(401, 'Invalid customer credentials');
      }

      await client
        .from('customers')
        .update({ last_login_at: new Date().toISOString() })
        .eq('id', customer.id);

      const token = createAuthToken(`customer:${customer.id}`, { customer_id: customer.id });
      return {
        token,
        customer: {
          id: customer.id,
          full_name: customer.full_name,
          phone: customer.phone,
          email: customer.email,
        },
      };
    });
    res.status(200).json({ success: true, ...login });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const client = getClient();
    const { data: user, error } = await client
      .from('users')
      .select('*')
      .eq('id', req.auth.sub)
      .single();

    if (error) {
      throw new ApiError(error.code === 'PGRST116' ? 404 : 502, 'Unable to load authenticated user', error);
    }
    if (!user || user.is_active === false) {
      throw new ApiError(401, 'Authenticated account is unavailable');
    }

    let roleName = null;
    if (user.role_id) {
      const { data: role } = await client
        .from('roles')
        .select('name')
        .eq('id', user.role_id)
        .single();
      roleName = role?.name || null;
    }

    res.status(200).json({
      success: true,
      user: sanitizeUser(user, roleName),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/account', requireAuth, async (req, res, next) => {
  try {
    const client = getClient();
    const { data: user, error } = await client
      .from('users')
      .select('*')
      .eq('id', req.auth.sub)
      .single();

    if (error) {
      throw new ApiError(error.code === 'PGRST116' ? 404 : 502, 'Unable to load account', error);
    }
    if (!user || user.is_active === false) {
      throw new ApiError(401, 'Account is unavailable');
    }

    const payload = req.body || {};
    const updates = {};
    for (const field of ['full_name', 'email', 'phone', 'username']) {
      if (typeof payload[field] === 'string') {
        updates[field] = payload[field].trim();
      }
    }

    if ('full_name' in updates && !updates.full_name) {
      throw new ApiError(400, 'Full name is required');
    }
    if ('username' in updates && !updates.username) {
      throw new ApiError(400, 'Username is required');
    }
    if ('email' in updates && !updates.email) {
      throw new ApiError(400, 'Email is required');
    }

    if (payload.password) {
      if (!payload.current_password || !verifySecret(payload.current_password, user.password_hash)) {
        throw new ApiError(400, 'Current password is incorrect');
      }
      updates.password_hash = hashSecret(payload.password);
    }

    if (payload.pin !== undefined) {
      const nextPin = String(payload.pin || '').trim();
      if (nextPin && (nextPin.length < 4 || nextPin.length > 6 || !/^\d+$/.test(nextPin))) {
        throw new ApiError(400, 'PIN must contain 4 to 6 digits');
      }
      const isFirstPinSetup = !user.pin_code_hash && Boolean(nextPin);
      if (!isFirstPinSetup) {
        if (!payload.current_pin) {
          throw new ApiError(400, 'Current PIN is required');
        }
        if (!verifySecret(payload.current_pin, user.pin_code_hash)) {
          throw new ApiError(400, 'Current PIN is incorrect');
        }
      }
      if (nextPin) {
        const { data: activeUsers, error: pinLookupError } = await client
          .from('users')
          .select('id, pin_code_hash')
          .eq('is_active', true)
          .not('pin_code_hash', 'is', null);
        if (pinLookupError) {
          throw new ApiError(502, 'Unable to verify PIN uniqueness', pinLookupError);
        }
        const duplicate = (activeUsers || []).find(
          (candidate) => candidate.id !== user.id && verifySecret(nextPin, candidate.pin_code_hash)
        );
        if (duplicate) {
          throw new ApiError(409, 'This POS PIN is already used by another active account');
        }
      }
      updates.pin_code_hash = nextPin ? hashSecret(nextPin) : null;
    }

    if (Object.keys(updates).length === 0) {
      throw new ApiError(400, 'No account changes provided');
    }

    const { data: updated, error: updateError } = await client
      .from('users')
      .update(updates)
      .eq('id', user.id)
      .select('*')
      .single();

    if (updateError) {
      throw new ApiError(updateError.code === '23505' ? 409 : 502, 'Unable to update account', updateError);
    }

    let roleName = null;
    if (updated.role_id) {
      const { data: role } = await client
        .from('roles')
        .select('name')
        .eq('id', updated.role_id)
        .single();
      roleName = role?.name || null;
    }

    res.status(200).json({
      success: true,
      user: sanitizeUser(updated, roleName),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
