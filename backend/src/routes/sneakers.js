import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parseSneakerQuery } from '../middleware/validate.js';
import { fetchSneakers } from '../services/sneakerDb.js';
import { TtlCache } from '../utils/cache.js';

export function sneakersRouter(config, { fetchImpl } = {}) {
  const router = Router();
  const cache = new TtlCache({ ttlMs: 10 * 60 * 1000 });

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const { brand, limit } = parseSneakerQuery(req.query);
      const { results, cached } = await fetchSneakers({
        brand,
        limit,
        config: config.sneakerDb,
        cache,
        fetchImpl,
      });
      res.set('X-Cache', cached ? 'HIT' : 'MISS');
      res.json({ results });
    })
  );

  return router;
}
