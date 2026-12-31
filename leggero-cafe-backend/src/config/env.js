import 'dotenv/config';
import { isIP } from 'node:net';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  AUTH_SECRET: z.string().min(32).optional(),
  AUTH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().max(604800).default(28800),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_ANON_KEY: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  DATABASE_URL: z.string().optional().default(''),
  TRUSTED_PROXY_CIDRS: z.string().default(''),
}).superRefine((values, ctx) => {
  if (values.NODE_ENV === 'production' && !values.AUTH_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['AUTH_SECRET'],
      message: 'AUTH_SECRET is required in production',
    });
  }

  const trustedProxies = values.TRUSTED_PROXY_CIDRS.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const proxy of trustedProxies) {
    const [address, prefix, ...extra] = proxy.split('/');
    const version = isIP(address);
    const prefixLength = prefix === undefined ? null : Number(prefix);
    const maxPrefix = version === 4 ? 32 : 128;
    if (
      version === 0 ||
      extra.length > 0 ||
      (prefixLength !== null &&
        (!Number.isInteger(prefixLength) ||
          prefixLength < 1 ||
          prefixLength > maxPrefix))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUSTED_PROXY_CIDRS'],
        message: `Invalid trusted proxy address or CIDR: ${proxy}`,
      });
    }
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;

export const env = {
  ...data,
  AUTH_SECRET:
    data.AUTH_SECRET ||
    'development-only-leggero-cafe-secret-change-me',
};
