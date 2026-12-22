import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  name: 'krikbuzz-api',
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.secret',
      '*.token',
      '*.apiKey',
      'req.body.password',
      'req.body.token',
    ],
    censor: '[REDACTED]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
