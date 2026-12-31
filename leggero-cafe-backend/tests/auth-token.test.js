import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuthToken,
  verifyAuthToken,
} from '../src/services/auth-token.service.js';

describe('auth token service', () => {
  it('creates and verifies a signed token', () => {
    const token = createAuthToken('user-1', { role_id: 'role-1' });
    const payload = verifyAuthToken(token);

    assert.equal(payload?.sub, 'user-1');
    assert.equal(payload?.role_id, 'role-1');
  });

  it('rejects tampered and malformed tokens', () => {
    const token = createAuthToken('user-1');
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;

    assert.equal(verifyAuthToken(tampered), null);
    assert.equal(verifyAuthToken('not-a-jwt'), null);
  });
});
