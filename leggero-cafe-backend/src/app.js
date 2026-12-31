import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { notFoundHandler, errorHandler } from './middlewares/error.middleware.js';

const app = express();
const trustedProxyCidrs = env.TRUSTED_PROXY_CIDRS.split(',')
  .map((entry) => entry.trim())
  .filter(Boolean);
if (trustedProxyCidrs.length > 0) {
  app.set('trust proxy', trustedProxyCidrs);
}

// Security & HTTP middleware
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);

      const configuredOrigins = env.CORS_ORIGIN.split(',').map((entry) => entry.trim()).filter(Boolean);
      if (configuredOrigins.includes(origin)) return callback(null, true);

      try {
        const url = new URL(origin);
        const isLocalhost =
          url.hostname === 'localhost' ||
          url.hostname === '127.0.0.1' ||
          url.hostname === '[::1]' ||
          url.hostname === '::1';
        const isPrivateLan =
          /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
        if (isLocalhost || isPrivateLan) return callback(null, true);
      } catch {
        // Fall through to deny below.
      }
      return callback(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    credentials: true,
  })
);
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Root endpoint
app.get('/', (_req, res) => {
  res.json({
    success: true,
    message: 'Leggero Cafe API is running',
  });
});

// Quick test endpoint
app.get('/test', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Test endpoint is working',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

// API routes
app.use('/api', apiRoutes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
