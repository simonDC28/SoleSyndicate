const ROBOFLOW_API_KEY = (import.meta.env.VITE_ROBOFLOW_API_KEY || '').trim();
const RAW_ROBOFLOW_MODEL = (
  import.meta.env.VITE_ROBOFLOW_MODEL ||
  import.meta.env.VITE_ROBOFLOW_MODEL_ID ||
  'original-or-fake-shoes-computer-vision-model/1'
).trim();
const ROBOFLOW_MODEL = RAW_ROBOFLOW_MODEL.includes('/')
  ? RAW_ROBOFLOW_MODEL
  : `${RAW_ROBOFLOW_MODEL}/1`;

const GEMINI_API_KEY = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
const GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-2.5-flash'
];

const CONFIDENCE_THRESHOLD = 75;

async function verifyWithGeminiFallback({
  base64Image,
  mimeType = 'image/jpeg',
  modelHint = ''
}) {
  if (!GEMINI_API_KEY) return null;

  const prompt = `You are a sneaker authenticity inspector for an online marketplace.
${modelHint ? `Seller claims this sneaker is: "${modelHint}".` : ''}

Inspect this sneaker photo carefully (silhouette, toe box, stitching, logos, materials, and whether it is a real photo vs AI-generated).
Decide strictly between "REAL" or "FAKE".
Return ONLY valid JSON:
{
  "isAuthentic": true,
  "verdict": "REAL" | "FAKE",
  "confidence": 85,
  "reason": "Short clear explanation of stitching, silhouette, and material findings"
}`;

  for (const modelName of GEMINI_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType, data: base64Image } }
                ]
              }
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2
            }
          })
        }
      );

      if (!res.ok) continue;

      const data = await res.json();
      const rawText = (data.candidates?.[0]?.content?.parts || [])
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join('');

      if (!rawText) continue;

      const cleanJson = rawText
        .replace(/^```json\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      return JSON.parse(cleanJson);
    } catch {
      continue;
    }
  }

  return null;
}

export async function analyzeSneakerWithRoboflow({
  imageDataUrl,
  detectedBarcode = '',
  modelHint = ''
}) {
  if (!ROBOFLOW_API_KEY && !GEMINI_API_KEY) {
    return {
      isAuthentic: false,
      verdict: 'unverified',
      verdictLabel: 'UNVERIFIED',
      confidence: 0,
      brand: modelHint ? modelHint.split(' ')[0].toUpperCase() : 'UNKNOWN',
      modelName: modelHint || 'Sneaker Inspection',
      skuOrBarcode: detectedBarcode || 'Not analyzed',
      summary: 'Automatic verification is unavailable.',
      checkpoints: ['Automatic verification is unavailable for this photo'],
      predictions: []
    };
  }

  const base64Image = imageDataUrl.includes(',')
    ? imageDataUrl.split(',')[1]
    : imageDataUrl;

  const mimeMatch = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  let predictions = [];

  if (ROBOFLOW_API_KEY) {
    try {
      const url = `https://detect.roboflow.com/${ROBOFLOW_MODEL}?api_key=${ROBOFLOW_API_KEY}&confidence=35`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: base64Image
      });

      if (res.ok) {
        const data = await res.json();
        predictions = Array.isArray(data.predictions) ? data.predictions : [];

        if (predictions.length > 0) {
          const top = [...predictions].sort(
            (a, b) => b.confidence - a.confidence
          )[0];
          const detectedClass = String(top.class || '').toLowerCase();
          const confidencePct = Math.round((top.confidence || 0) * 100);

          const isFake =
            detectedClass.includes('fake') ||
            detectedClass.includes('replica') ||
            detectedClass.includes('counterfeit');

          const isOriginal =
            !isFake &&
            (detectedClass.includes('original') ||
              detectedClass.includes('real') ||
              detectedClass.includes('authentic'));

          if ((isOriginal || isFake) && confidencePct >= CONFIDENCE_THRESHOLD) {
            return {
              isAuthentic: isOriginal,
              verdict: isFake ? 'fake' : 'authentic',
              verdictLabel: isFake ? 'FAKE' : 'REAL',
              confidence: confidencePct,
              brand: modelHint
                ? modelHint.split(' ')[0].toUpperCase()
                : 'SNEAKER',
              modelName: modelHint || `Detected: ${top.class}`,
              skuOrBarcode: detectedBarcode
                ? `Barcode: ${detectedBarcode}`
                : `Box: ${Math.round(top.width)}×${Math.round(top.height)}px`,
              summary: `Classified sneaker as "${top.class}" (${confidencePct}% confidence).`,
              checkpoints: [
                `✓ Classification: ${isFake ? 'FAKE' : 'REAL'} (${confidencePct}% confidence)`
              ],
              predictions
            };
          }
        }
      }
    } catch {
      // Fall through to Gemini
    }
  }

  const geminiResult = await verifyWithGeminiFallback({
    base64Image,
    mimeType,
    modelHint
  });

  if (geminiResult) {
    const isAuth =
      (geminiResult.verdict === 'REAL' ||
        geminiResult.verdict === 'AUTHENTIC') &&
      geminiResult.isAuthentic !== false;
    const conf = Number(geminiResult.confidence) || 75;

    return {
      isAuthentic: isAuth,
      verdict: isAuth ? 'authentic' : 'fake',
      verdictLabel: isAuth ? 'REAL' : 'FAKE',
      confidence: conf,
      brand: modelHint ? modelHint.split(' ')[0].toUpperCase() : 'SNEAKER',
      modelName: modelHint || 'Sneaker Inspection',
      skuOrBarcode: detectedBarcode || 'Visual Inspection',
      summary: geminiResult.reason,
      checkpoints: [`${isAuth ? '✓' : '✕'} ${geminiResult.reason}`],
      predictions
    };
  }

  return {
    isAuthentic: false,
    verdict: 'fake',
    verdictLabel: 'FAKE',
    confidence: 0,
    brand: modelHint ? modelHint.split(' ')[0].toUpperCase() : 'UNKNOWN',
    modelName: modelHint || 'Unverified Footwear',
    skuOrBarcode: detectedBarcode || 'No clear detection',
    summary: 'Unable to verify sneaker authenticity from this photo.',
    checkpoints: [
      '✕ Clearer side-profile sneaker photo required for verification'
    ],
    predictions
  };
}