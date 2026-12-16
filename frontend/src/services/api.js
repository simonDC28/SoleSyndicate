// One place that knows where the SoleSyndicate backend lives (backend/ folder).
// The browser never holds the Gemini, Roboflow, RapidAPI or Apify keys: it sends photos
// and searches to this server, and the server adds the keys.
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(
  /\/+$/,
  ''
);

export async function apiRequest(path, { method = 'GET', body, signal, timeoutMs = 30000 } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  signal?.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      signal: controller.signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      // The server always answers with JSON; anything else is treated as an empty reply.
    }

    if (!res.ok) {
      const err = new Error(data?.error?.message || `Server error (${res.status}).`);
      err.status = res.status;
      err.code = data?.error?.code;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      // Our own timer ran out: say so in plain words instead of "signal is aborted".
      if (timedOut) {
        const slow = new Error('The server took too long to answer. Please try again.');
        slow.code = 'TIMEOUT';
        throw slow;
      }
      // The caller cancelled the request (for example the photo was removed).
      throw err;
    }
    if (err instanceof TypeError) {
      throw new Error(
        'Cannot reach the SoleSyndicate server. Start it with "npm run dev" inside the backend folder.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Asks Gemini (through the backend) to read photos and answer in JSON.
export async function geminiVision(parts, { signal, temperature = 0.1 } = {}) {
  const data = await apiRequest('/api/ai/gemini', {
    method: 'POST',
    body: { parts, temperature },
    signal,
    timeoutMs: 55000,
  });
  return data.result;
}

// Sends one photo (raw base64, no "data:" prefix) to the Roboflow real-vs-fake model.
export function roboflowDetect(image, { confidence = 30, signal } = {}) {
  return apiRequest('/api/ai/roboflow', {
    method: 'POST',
    body: { image, confidence },
    signal,
    timeoutMs: 30000,
  });
}