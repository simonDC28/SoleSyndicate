# SoleSyndicate backend

A small Node + Express server. It exists for two reasons:

1. **Keep secret keys off the browser.** Anything starting with `VITE_` is bundled into the website,
   so the Gemini, Roboflow, RapidAPI and Apify keys now live only in `backend/.env`.
2. **Be the project's own API.** The React app calls these endpoints instead of calling the
   third-party services directly. The server validates every request, limits how often it can be
   called, caches paid calls and never shows stack traces to the browser.

Login, the database and row-level security still run on Supabase.

## Run it

```bash
cd backend
npm install
cp .env.example .env        # then fill in your own keys
npm run dev                 # http://localhost:4000
```

Keep the website running in a second terminal (`cd frontend && npm run dev`).
The frontend finds the server through `VITE_API_URL` (default `http://localhost:4000`).

Check it works: open <http://localhost:4000/api/health>. It shows which services are configured
(true/false only, never the keys).

## Endpoints

All responses are JSON. Errors look like `{ "error": { "code": "...", "message": "..." } }`.

| Method | Path | Used by | Request | Response |
|---|---|---|---|---|
| GET | `/api/health` | developers / uptime checks | none | `{ status, uptimeSeconds, services: { gemini, roboflow, sneakerDatabase, resale } }` |
| POST | `/api/ai/gemini` | AI Legit Scan, listing photo check | `{ parts: [{ text } \| { inlineData: { mimeType, data } }], temperature? }` (1 to 4 parts, at least one JPEG/PNG/WebP/HEIC photo in base64) | `{ model, result }` where `result` is the JSON Gemini answered with |
| POST | `/api/ai/roboflow` | AI Legit Scan (real vs fake model) | `{ image: <base64>, confidence?: 1-99 }` | `{ predictions: [...], image: { width, height } }` |
| GET | `/api/sneakers?brand=&limit=` | store catalog | `brand` (max 40 characters), `limit` 1-100 (default 40) | `{ results: [...] }`, header `X-Cache: HIT \| MISS` (cached 10 min) |
| GET | `/api/resale?q=` | resale price estimate | `q` 2-100 characters | `{ estimate: { title, sku, lowestAsk, highestBid, lastSale, image } \| null }` (cached 30 min) |

| Status | Meaning |
|---|---|
| 400 | Request failed server-side validation |
| 413 | Photo is too large |
| 429 | Rate limit reached (120 requests/min per IP, 30 scans/min per IP) |
| 502 | Gemini, Roboflow, RapidAPI or Apify failed or timed out |
| 503 | That service has no key in `backend/.env` |

## Security notes

- Keys are read from environment variables and are never sent to the browser or written to logs.
- `helmet` security headers, CORS allow-list (`CORS_ORIGINS`), JSON body size limit, rate limiting.
- Inputs are validated on the server before any paid call is made (see `src/middleware/validate.js`).
- Request bodies contain photos, so only the method, path, status and duration are logged.

## Tests

```bash
npm test
```

- `tests/unit.test.js` (12 cases): validation, Gemini model fallback, key never leaked, cache expiry,
  Roboflow errors, config defaults. Needs no internet and no keys.
- `tests/api.integration.test.js` (5 scenarios): starts the real Express app on a random port and calls
  it over HTTP with the third-party services replaced by a fake. Needs `npm install` first.

## Folder map

```
backend/
├── src/
│   ├── server.js            starts the server
│   ├── app.js               middleware + routes + error handler
│   ├── config.js            reads .env
│   ├── errors.js            AppError (status + code + safe message)
│   ├── routes/              health, ai, sneakers, resale
│   ├── services/            gemini, roboflow, sneakerDb, resale (the actual API calls)
│   ├── middleware/validate.js
│   └── utils/               cache, asyncHandler
└── tests/
```
