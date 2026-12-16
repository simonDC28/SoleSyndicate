import { Router } from 'express';

// Tells the frontend (and you) which services are set up. It only reports true/false,
// never the keys themselves.
export function healthRouter(config) {
  const router = Router();
  router.get('/', (req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      services: {
        gemini: Boolean(config.gemini.apiKey),
        roboflow: Boolean(config.roboflow.apiKey),
      },
    });
  });
  return router;
}