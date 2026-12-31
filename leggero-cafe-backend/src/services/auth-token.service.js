import crypto from 'node:crypto';
import { env } from '../config/env.js';

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function sign(input) {
  return crypto.createHmac('sha256', env.AUTH_SECRET).update(input).digest('base64url');
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function createAuthToken(subject, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = encode({
    sub: String(subject),
    iat: now,
    exp: now + env.AUTH_TOKEN_TTL_SECONDS,
    ...claims,
  });
  const signingInput = `${HEADER}.${payload}`;
  return `${signingInput}.${sign(signingInput)}`;
}

export function verifyAuthToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, payload, signature] = parts;
  if (header !== HEADER) return null;

  const signingInput = `${header}.${payload}`;
  const expected = sign(signingInput);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (
      !decoded ||
      typeof decoded.sub !== 'string' ||
      !Number.isInteger(decoded.exp) ||
      decoded.exp <= now
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
