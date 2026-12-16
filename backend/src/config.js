const DEFAULT_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-2.5-flash',
];

const list = (value, fallback) => {
  const items = String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : fallback;
};

// Reads every setting from environment variables. Keys never leave the server.
export function loadConfig(env = process.env) {
  const rawRoboflowModel = (
    env.ROBOFLOW_MODEL || 'original-or-fake-shoes-computer-vision-model/1'
  ).trim();

  return {
    port: Number(env.PORT) || 4000,
    corsOrigins: list(env.CORS_ORIGINS, [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]),
    bodyLimit: env.BODY_LIMIT || '12mb',
    gemini: {
      apiKey: (env.GEMINI_API_KEY || '').trim(),
      models: list(env.GEMINI_MODELS, DEFAULT_GEMINI_MODELS),
      timeoutMs: 20000,
      // All models together. The website waits a little longer than this, so it
      // always gets a proper answer from the server instead of giving up first.
      totalTimeoutMs: 40000,
    },
    roboflow: {
      apiKey: (env.ROBOFLOW_API_KEY || '').trim(),
      model: rawRoboflowModel.includes('/')
        ? rawRoboflowModel
        : `${rawRoboflowModel}/1`,
      timeoutMs: 20000,
    },
    sneakerDb: {
      apiKey: (env.RAPIDAPI_KEY || '').trim(),
      host: (env.RAPIDAPI_HOST || '').trim() || 'the-sneaker-database.p.rapidapi.com',
      timeoutMs: 15000,
    },
    resale: {
      token: (env.APIFY_TOKEN || '').trim(),
      timeoutMs: 45000,
    },
  };
}