import { AppError } from '../errors.js';

export function extractJson(text) {
  const match = String(text || '').match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

// Asks Gemini to read the photos and answer in JSON. If one model is unavailable or
// returns something unusable, the next model in the list is tried.
export async function callGemini({ parts, temperature = 0.1, config, fetchImpl = fetch }) {
  if (!config.apiKey) {
    throw new AppError(503, 'GEMINI_NOT_CONFIGURED', 'Gemini is not configured on the server.');
  }

  let firstError = null;
  const deadline = Date.now() + (config.totalTimeoutMs ?? 40000);

  for (const model of config.models) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) {
      firstError ??= 'Gemini took too long to answer.';
      break;
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(config.timeoutMs ?? remaining, remaining)
    );
    let res;
    let data;

    try {
      res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json', temperature },
          }),
        }
      );
      data = await res.json().catch(() => ({}));
    } catch (err) {
      firstError ??=
        err.name === 'AbortError'
          ? 'Gemini took too long to answer.'
          : 'Could not reach Gemini.';
      continue;
    } finally {
      clearTimeout(timer);
    }

    if (res.ok) {
      const text = (data.candidates?.[0]?.content?.parts || [])
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join('');
      const json = extractJson(text);
      if (json) return { model, json };
      firstError ??= 'Gemini returned an empty or invalid response.';
      continue;
    }

    firstError ??= data?.error?.message || `Gemini (${model}) returned HTTP ${res.status}.`;
    // A rejected key will be rejected by every model, so stop early.
    if (res.status === 401 || res.status === 403) break;
  }

  throw new AppError(502, 'GEMINI_FAILED', firstError || 'Gemini could not analyze the image.');
}