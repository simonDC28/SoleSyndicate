import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parseGeminiRequest, parseRoboflowRequest } from '../middleware/validate.js';
import { callGemini } from '../services/gemini.js';
import { detectWithRoboflow } from '../services/roboflow.js';

// AI Legit Scan and the AI-photo check call these two endpoints. The Gemini and Roboflow
// keys stay here on the server; the browser only ever sends photos.
export function aiRouter(config, { fetchImpl } = {}) {
  const router = Router();

  router.post(
    '/gemini',
    asyncHandler(async (req, res) => {
      const { parts, temperature } = parseGeminiRequest(req.body);
      const { model, json } = await callGemini({
        parts,
        temperature,
        config: config.gemini,
        fetchImpl,
      });
      res.json({ model, result: json });
    })
  );

  router.post(
    '/roboflow',
    asyncHandler(async (req, res) => {
      const { image, confidence } = parseRoboflowRequest(req.body);
      const data = await detectWithRoboflow({
        image,
        confidence,
        config: config.roboflow,
        fetchImpl,
      });
      res.json(data);
    })
  );

  return router;
}
