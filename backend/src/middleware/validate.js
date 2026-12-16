import { AppError } from '../errors.js';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
export const MAX_BASE64_CHARS = 10_000_000; // about 7.5 MB of image
const MAX_TEXT_CHARS = 8000;

const bad = (message) => new AppError(400, 'INVALID_REQUEST', message);

const isBase64Image = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= MAX_BASE64_CHARS &&
  BASE64_RE.test(value);

// POST /api/ai/gemini  ->  { parts: [{ text } | { inlineData: { mimeType, data } }], temperature? }
export function parseGeminiRequest(body) {
  const parts = body?.parts;
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 4) {
    throw bad('"parts" must be a list of 1 to 4 items.');
  }

  const clean = parts.map((part) => {
    if (typeof part?.text === 'string') {
      if (part.text.length === 0 || part.text.length > MAX_TEXT_CHARS) {
        throw bad(`Text parts must be 1 to ${MAX_TEXT_CHARS} characters.`);
      }
      return { text: part.text };
    }
    const inline = part?.inlineData;
    if (inline && ALLOWED_MIME.has(inline.mimeType) && isBase64Image(inline.data)) {
      return { inlineData: { mimeType: inline.mimeType, data: inline.data } };
    }
    throw bad(
      'Each part must be { text } or { inlineData } holding a base64 JPEG, PNG, WebP or HEIC image.'
    );
  });

  if (!clean.some((part) => part.inlineData)) {
    throw bad('At least one image is required.');
  }

  const temperature = body.temperature === undefined ? 0.1 : Number(body.temperature);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 1) {
    throw bad('"temperature" must be a number from 0 to 1.');
  }

  return { parts: clean, temperature };
}

// POST /api/ai/roboflow  ->  { image: <base64>, confidence?: 1..99 }
export function parseRoboflowRequest(body) {
  if (!isBase64Image(body?.image)) {
    throw bad('"image" must be a base64 encoded image (no "data:" prefix).');
  }
  const confidence = body.confidence === undefined ? 30 : Number(body.confidence);
  if (!Number.isInteger(confidence) || confidence < 1 || confidence > 99) {
    throw bad('"confidence" must be a whole number from 1 to 99.');
  }
  return { image: body.image, confidence };
}

// GET /api/sneakers?brand=&limit=
export function parseSneakerQuery(query) {
  const brand = String(query?.brand ?? '').trim();
  if (!/^[A-Za-z0-9 .&'-]{0,40}$/.test(brand)) {
    throw bad('"brand" may only contain letters, numbers and basic punctuation (max 40).');
  }
  const limit = query?.limit === undefined ? 40 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw bad('"limit" must be a whole number from 1 to 100.');
  }
  return { brand, limit };
}

// GET /api/resale?q=
export function parseResaleQuery(query) {
  const q = String(query?.q ?? '').trim();
  // eslint-disable-next-line no-control-regex
  if (q.length < 2 || q.length > 100 || /[\u0000-\u001f]/.test(q)) {
    throw bad('"q" must be 2 to 100 characters.');
  }
  return { q };
}
