import app from './src/app.js';
import { env } from './src/config/env.js';

const server = app.listen(env.PORT, () => {
  console.log(`Server running in ${env.NODE_ENV} mode on http://localhost:${env.PORT}`);
  console.log(`Test endpoint:   http://localhost:${env.PORT}/test`);
  console.log(`Health endpoint: http://localhost:${env.PORT}/api/health`);
});

function shutdown(signal) {
  console.log(`${signal} received. Closing HTTP server...`);
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
