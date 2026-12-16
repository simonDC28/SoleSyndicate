import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { AppError } from './errors.js';
import { healthRouter } from './routes/health.js';
import { aiRouter } from './routes/ai.js';
import { sneakersRouter } from './routes/sneakers.js';
import { resaleRouter } from './routes/resale.js';

// Builds the Express app. Kept separate from server.js so tests can start it on any port
// and pass in a fake fetch instead of calling the real Gemini / RapidAPI / Apify.
export function createApp(config, { fetchImpl = fetch, log = true } = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // No Origin header = a tool like curl or a server-to-server call.
        if (!origin || config.corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      methods: ['GET', 'POST'],
    })
  );
  app.use(express.json({ limit: config.bodyLimit }));

  if (log) {
    // Method, path and status only: request bodies hold photos and are never logged.
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
      });
      next();
    });
  }

  const general = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } },
  });
  // Photo scans cost money and are slow, so they get a tighter limit.
  const scans = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many scans. Please wait a minute.' } },
  });

  app.use('/api', general);
  app.use('/api/health', healthRouter(config));
  app.use('/api/ai', scans, aiRouter(config, { fetchImpl }));
  app.use('/api/sneakers', sneakersRouter(config, { fetchImpl }));
  app.use('/api/resale', resaleRouter(config, { fetchImpl }));

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err.type === 'entity.too.large') {
      return res
        .status(413)
        .json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'The photo is too large.' } });
    }
    if (err.type === 'entity.parse.failed') {
      return res
        .status(400)
        .json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
    }
    // Never send stack traces or internal messages to the browser.
    console.error('[unhandled]', err.message);
    return res
      .status(500)
      .json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.' } });
  });

  return app;
}
