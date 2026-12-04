const GEMINI_API_KEY = (import.meta.env.VITE_GEMINI_API_KEY || "").trim();
// Current Gemini API model IDs (checked against ai.google.dev deprecations page, Dec 2026).
const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash"];
const TM_MODEL_URL = (import.meta.env.VITE_TEACHABLE_MACHINE_URL || "").trim();

const TM_TIMEOUT_MS = 15000;
const GEMINI_TIMEOUT_MS = 15000;
const SCAN_TOTAL_TIMEOUT_MS = 30000;

// Never let a slow or blocked network leave the form stuck on "Scanning...".
function withTimeout(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

let tmScriptPromise = null;
let tmModelInstance = null;

function loadTeachableMachineScripts() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.tmImage) return Promise.resolve(true);
  if (tmScriptPromise) return tmScriptPromise;

  tmScriptPromise = new Promise((resolve) => {
    const tfScript = document.createElement("script");
    tfScript.src = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@1.3.1/dist/tf.min.js";
    tfScript.async = true;

    tfScript.onload = () => {
      const tmScript = document.createElement("script");
      tmScript.src =
        "https://cdn.jsdelivr.net/npm/@teachablemachine/image@0.8.5/dist/teachablemachine-image.min.js";
      tmScript.async = true;
      tmScript.onload = () => resolve(Boolean(window.tmImage));
      tmScript.onerror = () => resolve(false);
      document.head.appendChild(tmScript);
    };

    tfScript.onerror = () => resolve(false);
    document.head.appendChild(tfScript);
  });

  return tmScriptPromise;
}

async function runTeachableMachineCheck(imageSrc) {
  if (!TM_MODEL_URL) {
    return { available: false, isAiGenerated: false, confidence: 0, label: "" };
  }

  try {
    const loaded = await loadTeachableMachineScripts();
    if (!loaded || !window.tmImage) {
      return { available: false, isAiGenerated: false, confidence: 0, label: "" };
    }

    if (!tmModelInstance) {
      const baseUrl = TM_MODEL_URL.endsWith("/") ? TM_MODEL_URL : `${TM_MODEL_URL}/`;
      tmModelInstance = await window.tmImage.load(
        `${baseUrl}model.json`,
        `${baseUrl}metadata.json`
      );
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = imageSrc;
    });

    const predictions = await tmModelInstance.predict(img);
    if (!Array.isArray(predictions) || predictions.length === 0) {
      return { available: false, isAiGenerated: false, confidence: 0, label: "" };
    }

    const top = [...predictions].sort((a, b) => b.probability - a.probability)[0];
    const className = String(top.className || "").toUpperCase();
    const confidence = Math.round((top.probability || 0) * 100);

    const flaggedAsAi =
      (className.includes("AI") ||
        className.includes("FAKE") ||
        className.includes("GENERATED") ||
        className.includes("SYNTHETIC")) &&
      !className.includes("NOT AI") &&
      !className.includes("REAL");

    return {
      available: true,
      isAiGenerated: flaggedAsAi && confidence >= 55,
      confidence,
      label: top.className,
    };
  } catch {
    return { available: false, isAiGenerated: false, confidence: 0, label: "" };
  }
}

async function imageSrcToInlineData(imageSrc) {
  if (imageSrc.startsWith("data:")) {
    const [header, data] = imageSrc.split(",");
    const mimeType = header.match(/data:(.*?);/)?.[1] || "image/jpeg";
    return { mimeType, data };
  }

  const res = await fetch(imageSrc);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const [header, data] = String(reader.result).split(",");
      const mimeType = header.match(/data:(.*?);/)?.[1] || blob.type || "image/jpeg";
      resolve({ mimeType, data });
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function runGeminiAiPhotoCheck(imageSrc, tmResult, signal) {
  if (!GEMINI_API_KEY) {
    return {
      available: false,
      isAiGenerated: tmResult.isAiGenerated,
      confidence: tmResult.confidence,
      reason: "VITE_GEMINI_API_KEY is missing in frontend/.env.",
    };
  }

  const inlineData = await imageSrcToInlineData(imageSrc);
  const prompt = `You are a strict AI image forensics detector for a sneaker marketplace.
Examine this image carefully to decide whether it is:
1) A REAL unedited photograph of a physical, real-world shoe/sneaker, OR
2) An AI-GENERATED image, 3D synthetic render, or surreal concept shoe (Midjourney, DALL-E, Flux, Stable Diffusion, Sora, etc.).

IMPORTANT RULES:
- Surreal, impossible, organic/biomimetic, melted, glowing neon, or fantasy shoe designs MUST be marked "isAiGenerated": true.
- Look closely for AI artifacts: waxy/plastic skin or leather, smooth airbrushed studio lighting, warped/nonsense brand text or logos, impossible sole/heel geometry, or blended toes/laces.
- Only mark "isAiGenerated": false if you are confident this is a genuine camera photograph of a real physical shoe.

Return ONLY valid JSON:
{
  "isAiGenerated": true,
  "confidence": 95,
  "reason": "One clear sentence explaining why this image is AI-generated or a real camera photo."
}`;

  let lastError = "Unable to connect to Gemini Vision.";

  for (const modelName of GEMINI_MODELS) {
    if (signal?.aborted) break;
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`;

      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      // Stop the request right away if the photo was removed.
      signal?.addEventListener("abort", () => controller.abort(), { once: true });
      const response = await fetch(endpoint, {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inlineData }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      });

      clearTimeout(abortTimer);
      const data = await response.json();

      if (!response.ok) {
        lastError = data.error?.message || `Gemini API ${response.status}`;
        continue;
      }

      const rawText = (data.candidates?.[0]?.content?.parts || [])
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join("");

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        lastError = "Gemini returned an empty or non-JSON response.";
        continue;
      }
      const parsed = JSON.parse(jsonMatch[0]);

      return {
        available: true,
        isAiGenerated: Boolean(parsed.isAiGenerated),
        confidence: Number(parsed.confidence) || 90,
        reason: parsed.reason || "Gemini Vision forensic scan complete.",
      };
    } catch (err) {
      lastError =
        err.name === "AbortError" ? "Gemini took too long to answer" : err.message || "Network error";
    }
  }

  return {
    available: false,
    isAiGenerated: tmResult.isAiGenerated,
    confidence: tmResult.confidence,
    reason: `Gemini Vision check failed (${lastError}).`,
  };
}

export async function verifyListingPhotoAuthenticity(imageSrc, { signal } = {}) {
  const noTm = { available: false, isAiGenerated: false, confidence: 0, label: "" };
  const noGemini = {
    available: false,
    isAiGenerated: false,
    confidence: 0,
    reason: "Gemini Vision check timed out.",
  };

  // Both detectors run at the same time, each with its own time limit.
  const stopped = new Promise((resolve) => {
    if (signal?.aborted) resolve([noTm, noGemini]);
    signal?.addEventListener("abort", () => resolve([noTm, noGemini]), { once: true });
  });

  const [tmResult, geminiResult] = await Promise.race([
    withTimeout(
      Promise.all([
        withTimeout(runTeachableMachineCheck(imageSrc), TM_TIMEOUT_MS, noTm),
        withTimeout(runGeminiAiPhotoCheck(imageSrc, noTm, signal), SCAN_TOTAL_TIMEOUT_MS, noGemini),
      ]),
      SCAN_TOTAL_TIMEOUT_MS + 2000,
      [noTm, noGemini]
    ),
    stopped,
  ]);

  // Flagged as AI if EITHER Teachable Machine OR Gemini detects AI generation
  const isAiGenerated = Boolean(tmResult.isAiGenerated || geminiResult.isAiGenerated);

  // Fail closed: if neither detector actually ran, the photo is NOT verified.
  const scanFailed = !tmResult.available && !geminiResult.available;

  return {
    verifiedAiBadge: !isAiGenerated && !scanFailed,
    isAiGenerated,
    scanFailed,
    tmResult,
    geminiResult,
    summary: scanFailed
      ? `Photo could not be verified — listing will NOT receive the "Verified AI" badge.`
      : isAiGenerated
      ? `AI-Generated Image Detected — You can still list this pair, but it will NOT receive the "Verified AI" badge.`
      : `Real Photo Verified — Eligible for the "Verified AI" badge.`,
  };
}