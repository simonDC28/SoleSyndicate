import { AppError } from '../errors.js';

// Store catalog from The Sneaker Database (RapidAPI). Results are cached because the
// catalog rarely changes and every call counts against the RapidAPI quota.
export async function fetchSneakers({ brand, limit, config, cache, fetchImpl = fetch }) {
  if (!config.apiKey) {
    throw new AppError(503, 'SNEAKER_DB_NOT_CONFIGURED', 'The Sneaker Database is not configured on the server.');
  }

  const cacheKey = `${brand.toLowerCase()}|${limit}`;
  const cached = cache?.get(cacheKey);
  if (cached) return { results: cached, cached: true };

  const params = new URLSearchParams({ limit: String(limit) });
  if (brand) params.set('brand', brand);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const res = await fetchImpl(`https://${config.host}/sneakers?${params}`, {
      signal: controller.signal,
      headers: { 'X-RapidAPI-Key': config.apiKey, 'X-RapidAPI-Host': config.host },
    });
    if (!res.ok) {
      throw new AppError(502, 'SNEAKER_DB_FAILED', `The Sneaker Database returned HTTP ${res.status}.`);
    }
    const data = await res.json();
    const results = (Array.isArray(data.results) ? data.results : []).filter(
      (item) => item?.image?.original || item?.image?.small
    );
    cache?.set(cacheKey, results);
    return { results, cached: false };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      502,
      'SNEAKER_DB_FAILED',
      err.name === 'AbortError' ? 'The Sneaker Database took too long to answer.' : 'Could not reach The Sneaker Database.'
    );
  } finally {
    clearTimeout(timer);
  }
}
