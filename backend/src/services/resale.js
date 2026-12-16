import { AppError } from '../errors.js';

// StockX resale estimate through an Apify actor. Returns null when nothing is found.
export async function fetchResaleEstimate({ q, config, cache, fetchImpl = fetch }) {
  if (!config.token) {
    throw new AppError(503, 'RESALE_NOT_CONFIGURED', 'The resale price service is not configured on the server.');
  }

  const cacheKey = q.toLowerCase();
  const cached = cache?.get(cacheKey);
  if (cached) return { estimate: cached, cached: true };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const res = await fetchImpl(
      'https://api.apify.com/v2/acts/pintostudio~stockx-product-scraper/run-sync-get-dataset-items',
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.token}`,
        },
        body: JSON.stringify({ searchQuery: q, maxItems: 1 }),
      }
    );
    if (!res.ok) {
      throw new AppError(502, 'RESALE_FAILED', `The resale service returned HTTP ${res.status}.`);
    }
    const top = (await res.json())?.[0];
    if (!top) return { estimate: null, cached: false };

    const estimate = {
      title: top.title || q,
      sku: top.styleId || '',
      lowestAsk: top.market?.lowestAsk || top.price || null,
      highestBid: top.market?.highestBid || null,
      lastSale: top.market?.lastSale || null,
      image: top.media?.imageUrl || '',
    };
    cache?.set(cacheKey, estimate);
    return { estimate, cached: false };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      502,
      'RESALE_FAILED',
      err.name === 'AbortError' ? 'The resale service took too long to answer.' : 'Could not reach the resale service.'
    );
  } finally {
    clearTimeout(timer);
  }
}
