import { AppError } from '../errors.js';

// Sends one photo to the Roboflow real-vs-fake model and returns its predictions.
export async function detectWithRoboflow({ image, confidence, config, fetchImpl = fetch }) {
  if (!config.apiKey) {
    throw new AppError(503, 'ROBOFLOW_NOT_CONFIGURED', 'Roboflow is not configured on the server.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const res = await fetchImpl(
      `https://detect.roboflow.com/${config.model}?api_key=${encodeURIComponent(config.apiKey)}&confidence=${confidence}`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: image,
      }
    );
    if (!res.ok) {
      throw new AppError(502, 'ROBOFLOW_FAILED', `Roboflow returned HTTP ${res.status}.`);
    }
    const data = await res.json();
    return {
      predictions: Array.isArray(data.predictions) ? data.predictions : [],
      image: data.image || null,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      502,
      'ROBOFLOW_FAILED',
      err.name === 'AbortError' ? 'Roboflow took too long to answer.' : 'Could not reach Roboflow.'
    );
  } finally {
    clearTimeout(timer);
  }
}
