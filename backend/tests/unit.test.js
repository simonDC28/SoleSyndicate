import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { TtlCache } from '../src/utils/cache.js';
import {
  parseGeminiRequest,
  parseRoboflowRequest,
  parseSneakerQuery,
  parseResaleQuery,
} from '../src/middleware/validate.js';
import { callGemini, extractJson } from '../src/services/gemini.js';
import { detectWithRoboflow } from '../src/services/roboflow.js';
import { fetchSneakers } from '../src/services/sneakerDb.js';

const IMG = 'QUJDREVGRw=='; // tiny valid base64
const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const geminiOk = (obj) =>
  jsonResponse(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });

test('UT-1 extractJson reads JSON even when wrapped in code fences', () => {
  assert.deepEqual(extractJson('```json\n{"verdict":"REAL","confidence":91}\n```'), {
    verdict: 'REAL',
    confidence: 91,
  });
  assert.equal(extractJson('no json here'), null);
});

test('UT-2 callGemini falls back to the next model when the first one fails', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return calls.length === 1
      ? jsonResponse(404, { error: { message: 'model not found' } })
      : geminiOk({ isAiGenerated: false });
  };
  const out = await callGemini({
    parts: [{ text: 'hi' }],
    config: { apiKey: 'k', models: ['model-a', 'model-b'], timeoutMs: 1000 },
    fetchImpl,
  });
  assert.equal(out.model, 'model-b');
  assert.deepEqual(out.json, { isAiGenerated: false });
  assert.equal(calls.length, 2);
});

test('UT-3 callGemini stops after a rejected API key and never leaks the key', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse(403, { error: { message: 'API key not valid' } });
  };
  await assert.rejects(
    callGemini({
      parts: [{ text: 'hi' }],
      config: { apiKey: 'SECRET-KEY', models: ['a', 'b', 'c'], timeoutMs: 1000 },
      fetchImpl,
    }),
    (err) => err.status === 502 && err.code === 'GEMINI_FAILED' && !err.message.includes('SECRET-KEY')
  );
  assert.equal(calls, 1);
});

test('UT-4 callGemini answers 503 when no key is configured', async () => {
  await assert.rejects(
    callGemini({ parts: [{ text: 'x' }], config: { apiKey: '', models: ['a'], timeoutMs: 1000 } }),
    (err) => err.status === 503 && err.code === 'GEMINI_NOT_CONFIGURED'
  );
});

test('UT-5 parseGeminiRequest accepts a valid photo request', () => {
  const out = parseGeminiRequest({
    parts: [{ text: 'Is this real?' }, { inlineData: { mimeType: 'image/jpeg', data: IMG } }],
  });
  assert.equal(out.parts.length, 2);
  assert.equal(out.temperature, 0.1);
});

test('UT-6 parseGeminiRequest rejects bad input (negative tests)', () => {
  const bad = [
    {},
    { parts: [] },
    { parts: [{ text: 'no image' }] },
    { parts: [{ inlineData: { mimeType: 'application/pdf', data: IMG } }] },
    { parts: [{ inlineData: { mimeType: 'image/png', data: 'not base64!!' } }] },
    { parts: [{ text: 'x' }, { inlineData: { mimeType: 'image/png', data: IMG } }], temperature: 5 },
  ];
  for (const body of bad) {
    assert.throws(() => parseGeminiRequest(body), (err) => err.status === 400);
  }
});

test('UT-7 parseRoboflowRequest defaults confidence and enforces the range', () => {
  assert.deepEqual(parseRoboflowRequest({ image: IMG }), { image: IMG, confidence: 30 });
  assert.throws(() => parseRoboflowRequest({ image: IMG, confidence: 150 }), (e) => e.status === 400);
  assert.throws(() => parseRoboflowRequest({ image: 'data:image/png;base64,' + IMG }), (e) => e.status === 400);
});

test('UT-8 parseSneakerQuery and parseResaleQuery validate on the server', () => {
  assert.deepEqual(parseSneakerQuery({}), { brand: '', limit: 40 });
  assert.deepEqual(parseSneakerQuery({ brand: 'Nike', limit: '10' }), { brand: 'Nike', limit: 10 });
  assert.throws(() => parseSneakerQuery({ brand: "x'; DROP TABLE" }), (e) => e.status === 400);
  assert.throws(() => parseSneakerQuery({ limit: '1000' }), (e) => e.status === 400);
  assert.deepEqual(parseResaleQuery({ q: '  Air Force 1 ' }), { q: 'Air Force 1' });
  assert.throws(() => parseResaleQuery({ q: 'a' }), (e) => e.status === 400);
});

test('UT-9 TtlCache returns a value until it expires', () => {
  let now = 1000;
  const cache = new TtlCache({ ttlMs: 500, now: () => now });
  cache.set('k', 'v');
  assert.equal(cache.get('k'), 'v');
  now += 501;
  assert.equal(cache.get('k'), undefined);
});

test('UT-10 fetchSneakers caches results and drops items without a photo', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse(200, {
      results: [{ id: 1, image: { original: 'a.png' } }, { id: 2, image: {} }, { id: 3 }],
    });
  };
  const cache = new TtlCache({ ttlMs: 60000 });
  const config = { apiKey: 'k', host: 'h.example', timeoutMs: 1000 };
  const first = await fetchSneakers({ brand: 'Nike', limit: 5, config, cache, fetchImpl });
  const second = await fetchSneakers({ brand: 'Nike', limit: 5, config, cache, fetchImpl });
  assert.equal(first.results.length, 1);
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(calls, 1);
});

test('UT-11 detectWithRoboflow returns predictions and reports upstream errors', async () => {
  const config = { apiKey: 'k', model: 'm/1', timeoutMs: 1000 };
  const ok = await detectWithRoboflow({
    image: IMG,
    confidence: 30,
    config,
    fetchImpl: async () =>
      jsonResponse(200, { predictions: [{ class: 'original', confidence: 0.9 }], image: { width: 10, height: 10 } }),
  });
  assert.equal(ok.predictions[0].class, 'original');
  await assert.rejects(
    detectWithRoboflow({ image: IMG, confidence: 30, config, fetchImpl: async () => jsonResponse(500, {}) }),
    (err) => err.status === 502 && err.code === 'ROBOFLOW_FAILED'
  );
});

test('UT-12 loadConfig adds the /1 model version and applies defaults', () => {
  const cfg = loadConfig({ ROBOFLOW_MODEL: 'shoe-model', CORS_ORIGINS: ' http://a.test , http://b.test ' });
  assert.equal(cfg.roboflow.model, 'shoe-model/1');
  assert.deepEqual(cfg.corsOrigins, ['http://a.test', 'http://b.test']);
  assert.equal(cfg.port, 4000);
  assert.equal(cfg.gemini.apiKey, '');
});
