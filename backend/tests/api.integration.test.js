// Integration scenarios: the real Express app is started on a random port and called over
// HTTP. Third-party services are replaced by a fake fetch, so no keys or internet needed.
// Run `npm install` in backend/ first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const IMG = 'QUJDREVGRw==';

async function withServer(env, fakeFetch, run) {
  const app = createApp(loadConfig(env), { fetchImpl: fakeFetch, log: false });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('IT-1 /api/health reports which services are set up without exposing keys', async () => {
  await withServer({ GEMINI_API_KEY: 'top-secret-key' }, undefined, async (base) => {
    const res = await fetch(`${base}/api/health`);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(text).services.gemini, true);
    assert.equal(JSON.parse(text).services.roboflow, false);
    assert.ok(!text.includes('top-secret-key'));
  });
});

test('IT-2 photo scan: the server adds the Gemini key and returns the parsed verdict', async () => {
  let seenKey = null;
  const fakeFetch = async (url, init) => {
    seenKey = init.headers['x-goog-api-key'];
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"isAiGenerated":false,"confidence":93}' }] } }],
      }),
    };
  };
  await withServer({ GEMINI_API_KEY: 'srv-key', GEMINI_MODELS: 'model-a' }, fakeFetch, async (base) => {
    const res = await fetch(`${base}/api/ai/gemini`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parts: [{ text: 'check' }, { inlineData: { mimeType: 'image/jpeg', data: IMG } }],
      }),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.result.isAiGenerated, false);
    assert.equal(seenKey, 'srv-key');
  });
});

test('IT-3 invalid requests are rejected with 400 and a safe message', async () => {
  await withServer({ GEMINI_API_KEY: 'k' }, undefined, async (base) => {
    const bad = await fetch(`${base}/api/ai/gemini`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parts: [{ text: 'no photo' }] }),
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, 'INVALID_REQUEST');

    const broken = await fetch(`${base}/api/ai/roboflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    assert.equal(broken.status, 400);

    const missing = await fetch(`${base}/api/nope`);
    assert.equal(missing.status, 404);
  });
});

test('IT-4 catalog: second identical request is served from cache', async () => {
  let upstreamCalls = 0;
  const fakeFetch = async () => {
    upstreamCalls += 1;
    return { ok: true, status: 200, json: async () => ({ results: [{ id: 1, image: { small: 'x.png' } }] }) };
  };
  await withServer({ RAPIDAPI_KEY: 'k' }, fakeFetch, async (base) => {
    const a = await fetch(`${base}/api/sneakers?brand=Nike&limit=5`);
    const b = await fetch(`${base}/api/sneakers?brand=Nike&limit=5`);
    assert.equal(a.headers.get('x-cache'), 'MISS');
    assert.equal(b.headers.get('x-cache'), 'HIT');
    assert.equal(upstreamCalls, 1);
    assert.equal((await b.json()).results.length, 1);
  });
});

test('IT-5 a service without its key answers 503 instead of crashing', async () => {
  await withServer({}, undefined, async (base) => {
    const res = await fetch(`${base}/api/sneakers`);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, 'SNEAKER_DB_NOT_CONFIGURED');
  });
});
