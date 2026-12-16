import { geminiVision, roboflowDetect } from './api';

const CONFIDENCE_THRESHOLD = 75;

async function verifyWithGeminiFallback({
  base64Image,
  mimeType = 'image/jpeg',
  modelHint = ''
}) {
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

  try {
    // The backend tries each Gemini model in turn and holds the API key.
    return await geminiVision(
      [{ text: prompt }, { inlineData: { mimeType, data: base64Image } }],
      { temperature: 0.2 }
    );
  } catch {
    return null;
  }
}

export async function analyzeSneakerWithRoboflow({
  imageDataUrl,
  detectedBarcode = '',
  modelHint = ''
}) {
  const base64Image = imageDataUrl.includes(',')
    ? imageDataUrl.split(',')[1]
    : imageDataUrl;

  const mimeMatch = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  let predictions = [];

  try {
    // The backend holds the Roboflow key and sends back the model's predictions.
    const data = await roboflowDetect(base64Image, { confidence: 35 });
    predictions = Array.isArray(data.predictions) ? data.predictions : [];

    if (predictions.length > 0) {
      const top = [...predictions].sort((a, b) => b.confidence - a.confidence)[0];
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
          brand: modelHint ? modelHint.split(' ')[0].toUpperCase() : 'SNEAKER',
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
  } catch {
    // Fall through to Gemini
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