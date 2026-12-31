import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequireAuth } from '../src/middlewares/auth.middleware.js';
import { createAuthToken } from '../src/services/auth-token.service.js';

function createClient(rows, errors = {}) {
  return {
    from(table) {
      const query = {
        select() {
          return query;
        },
        eq() {
          return query;
        },
        async maybeSingle() {
          return { data: rows[table] ?? null, error: errors[table] ?? null };
        },
      };
      return query;
    },
  };
}

async function authenticate(client, token) {
  const req = { get: () => `Bearer ${token}` };
  let error;
  await createRequireAuth(client)(req, null, (nextError) => {
    error = nextError;
  });
  return { auth: req.auth, error };
}

describe('authentication middleware', () => {
  it('uses the current database role instead of the token role', async () => {
    const userId = '00000000-0000-4000-8000-000000000001';
    const token = createAuthToken(userId, { role_name: 'Admin', role_id: 'old-role' });
    const result = await authenticate(
      createClient({
        users: { id: userId, is_active: true, role_id: 'current-role' },
        roles: { name: 'Waiter' },
      }),
      token
    );

    assert.equal(result.error, undefined);
    assert.equal(result.auth.role_name, 'Waiter');
    assert.equal(result.auth.role_id, 'current-role');
  });

  it('rejects tokens for disabled users', async () => {
    const userId = '00000000-0000-4000-8000-000000000002';
    const token = createAuthToken(userId, { role_name: 'Admin' });
    const result = await authenticate(
      createClient({ users: { id: userId, is_active: false, role_id: 'role-1' } }),
      token
    );

    assert.equal(result.auth, undefined);
    assert.equal(result.error?.statusCode, 401);
  });

  it('fails closed when the identity service cannot be reached', async () => {
    const token = createAuthToken('00000000-0000-4000-8000-000000000003', {
      role_name: 'Admin',
    });
    const result = await authenticate(createClient({}, { users: new Error('offline') }), token);

    assert.equal(result.auth, undefined);
    assert.equal(result.error?.statusCode, 503);
  });
});
