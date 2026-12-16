import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parseResaleQuery } from '../middleware/validate.js';
import { fetchResaleEstimate } from '../services/resale.js';
import { TtlCache } from '../utils/cache.js';

export function resaleRouter(config, { fetchImpl } = {}) {
  const router = Router();
  const cache = new TtlCache({ ttlMs: 30 * 60 * 1000 });

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const { q } = parseResaleQuery(req.query);
      const { estimate, cached } = await fetchResaleEstimate({
        q,
        config: config.resale,
        cache,
        fetchImpl,
      });
      res.set('X-Cache', cached ? 'HIT' : 'MISS');
      res.json({ estimate });
    })
  );

  return router;
}
