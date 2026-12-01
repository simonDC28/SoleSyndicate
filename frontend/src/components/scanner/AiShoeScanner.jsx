import { useState, useRef, useEffect } from "react";
import { CameraAi } from "pulsoicon-react";
import "./AiShoeScanner.css";

const GEMINI_API_KEY = (import.meta.env.VITE_GEMINI_API_KEY || "").trim();
const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

const ROBOFLOW_API_KEY = (import.meta.env.VITE_ROBOFLOW_API_KEY || "").trim();
const ROBOFLOW_MODEL_ID =
  (import.meta.env.VITE_ROBOFLOW_MODEL_ID || "").trim() ||
  "original-or-fake-shoes-5tbgz/1";

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const base64 = reader.result.split(",")[1];

      resolve({
        base64,
        mimeType: file.type || "image/jpeg",
        previewUrl: reader.result,
      });
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function detectWithRoboflow(base64) {
  if (!ROBOFLOW_API_KEY || !ROBOFLOW_MODEL_ID) {
    return null;
  }

  try {
    const response = await fetch(
      `https://detect.roboflow.com/${ROBOFLOW_MODEL_ID}?api_key=${ROBOFLOW_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: base64,
      }
    );

    if (!response.ok) return null;

    const data = await response.json();
    const predictions = Array.isArray(data.predictions) ? data.predictions : [];

    if (predictions.length === 0) {
      return {
        detected: false,
        verdict: "INCONCLUSIVE",
        confidence: 0,
        detail:
          "Roboflow CV model did not detect a clear sneaker bounding box in this angle.",
      };
    }

    const top = [...predictions].sort((a, b) => b.confidence - a.confidence)[0];
    const label = String(top.class || "").toUpperCase();
    const confidencePct = Math.round((top.confidence || 0) * 100);
    const isOriginal =
      label.includes("ORIGINAL") ||
      label.includes("REAL") ||
      label.includes("AUTHENTIC");

    return {
      detected: true,
      rawClass: top.class,
      verdict: isOriginal ? "AUTHENTIC" : "FAKE",
      confidence: confidencePct,
      detail: `Computer vision model classified shoe as "${top.class}" (${confidencePct}% confidence).`,
    };
  } catch {
    return null;
  }
}

async function callGeminiVisionWithFallback(prompt, mimeType, base64) {
  let lastError = null;

  for (const modelName of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
    });

    const data = await response.json();

    if (response.ok) {
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error("Gemini returned an empty response. Please try again.");
      }
      const cleanJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
      return JSON.parse(cleanJson);
    }

    lastError = new Error(
      data.error?.message || `Failed to analyze image with ${modelName}.`
    );

    // Try next model if this model is unavailable, deprecated, rate-limited, or overloaded (503)
    if ([400, 404, 429, 500, 503].includes(response.status)) {
      continue;
    }
    throw lastError;
  }

  throw lastError || new Error("Unable to connect to Gemini Vision API.");
}

async function analyzeSneakerHybrid({
  base64,
  mimeType,
  expectedModel,
  roboflowResult,
}) {
  if (!GEMINI_API_KEY && !roboflowResult) {
    await new Promise((r) => setTimeout(r, 1200));

    return {
      isDemo: true,
      verdict: "INCONCLUSIVE",
      confidence: 0,
      detectedModel: expectedModel || "Demo scan only",
      extractedBarcodeOrSku: "Not analyzed",
      checks: [
        {
          area: "API Configuration Required",
          passed: false,
          detail:
            "Add VITE_GEMINI_API_KEY or VITE_ROBOFLOW_API_KEY to your .env file and restart Vite.",
        },
      ],
    };
  }

  if (!GEMINI_API_KEY && roboflowResult) {
    return {
      verdict: roboflowResult.verdict,
      confidence: roboflowResult.confidence,
      detectedModel: expectedModel || roboflowResult.rawClass || "Sneaker",
      extractedBarcodeOrSku: "Add VITE_GEMINI_API_KEY for barcode OCR",
      checks: [
        {
          area: "Roboflow CV Model (Original vs Fake)",
          passed: roboflowResult.verdict === "AUTHENTIC",
          detail: roboflowResult.detail,
        },
      ],
    };
  }

  const prompt = `You are a sneaker identification, AI-image detection, and visual inspection assistant.

${expectedModel ? `The user claims this sneaker is: "${expectedModel}".` : ""}
${
  roboflowResult?.detected
    ? `A trained sneaker computer vision model also inspected this photo and reported: "${roboflowResult.detail}".`
    : ""
}

Analyze the supplied sneaker image carefully:
1. Photo Authenticity (Real Camera Photo vs AI-Generated Image): Check for synthetic AI rendering artifacts, warped textures, unreadable gibberish text, or unnatural lighting.
2. Silhouette and Form: Toe box, heel, midsole proportions, and overall structure.
3. Construction: Stitching, logo placement, material texture, and visible glue lines.
4. Barcode and SKU: Read visible UPC/EAN, QR codes, style codes, and size tags.

Important:
- Do not claim that a shoe is authentic based on appearance alone.
- Do not invent barcode or SKU information.
- If the image is AI-generated or insufficient, return INCONCLUSIVE or FAKE accordingly.

Return ONLY valid JSON:
{
  "verdict": "AUTHENTIC" | "FAKE" | "INCONCLUSIVE",
  "confidence": 0,
  "isAiGenerated": false,
  "detectedModel": "Detected shoe name and colorway",
  "extractedBarcodeOrSku": "Visible code or Not visible in photo",
  "checks": [
    {
      "area": "Photo Authenticity (Real vs AI-Generated)",
      "passed": true,
      "detail": "Explanation of whether the photo is a genuine camera capture or AI-generated"
    },
    {
      "area": "Silhouette & Form",
      "passed": false,
      "detail": "Explanation"
    },
    {
      "area": "Stitching & Materials",
      "passed": false,
      "detail": "Explanation"
    },
    {
      "area": "Barcode / Size Tag & SKU",
      "passed": false,
      "detail": "Explanation"
    }
  ]
}`;

  try {
    const parsed = await callGeminiVisionWithFallback(prompt, mimeType, base64);

    if (roboflowResult?.detected) {
      parsed.checks = [
        {
          area: "Roboflow CV Model (Original vs Fake)",
          passed: roboflowResult.verdict === "AUTHENTIC",
          detail: roboflowResult.detail,
        },
        ...(parsed.checks || []),
      ];
    }

    return parsed;
  } catch (geminiErr) {
    // Graceful fallback to Roboflow if Gemini fails or hits quota
    if (roboflowResult?.detected) {
      return {
        verdict: roboflowResult.verdict,
        confidence: roboflowResult.confidence,
        detectedModel: expectedModel || roboflowResult.rawClass || "Sneaker",
        extractedBarcodeOrSku: "Unavailable (Gemini offline)",
        checks: [
          {
            area: "Roboflow CV Model (Original vs Fake)",
            passed: roboflowResult.verdict === "AUTHENTIC",
            detail: roboflowResult.detail,
          },
          {
            area: "Gemini Vision Note",
            passed: false,
            detail: geminiErr.message,
          },
        ],
      };
    }

    throw geminiErr;
  }
}

export default function AiShoeScanner() {
  const [isOpen, setIsOpen] = useState(false);
  const [imageData, setImageData] = useState(null);
  const [expectedModel, setExpectedModel] = useState("");
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  // CAMERA STATES
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [facingMode, setFacingMode] = useState("environment");

  // REFERENCES
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (cameraActive && cameraStream && videoRef.current) {
      videoRef.current.srcObject = cameraStream;

      videoRef.current.play().catch(() => {
        setError("Unable to start camera preview.");
      });
    }
  }, [cameraActive, cameraStream]);

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
    }

    setCameraStream(null);
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [cameraStream]);

  const startCamera = async (mode = facingMode) => {
    setError("");
    setResult(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera is unavailable. Use HTTPS or localhost and check your browser permissions."
      );
      return;
    }

    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      setCameraStream(null);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      setCameraStream(stream);
      setCameraActive(true);
      setFacingMode(mode);
      setImageData(null);
    } catch (err) {
      if (err.name === "NotAllowedError") {
        setError(
          "Camera permission denied. Please allow camera access in your browser."
        );
      } else if (err.name === "NotFoundError") {
        setError("No camera was detected on this device.");
      } else {
        setError(err.message || "Unable to access camera.");
      }
    }
  };

  const switchCamera = () => {
    const newMode = facingMode === "environment" ? "user" : "environment";
    startCamera(newMode);
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) {
      setError("Camera is not ready. Please try again.");
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video.videoWidth || !video.videoHeight) {
      setError("Please wait for the camera to load.");
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    const previewUrl = canvas.toDataURL("image/jpeg", 0.9);
    const base64 = previewUrl.split(",")[1];

    setImageData({
      base64,
      mimeType: "image/jpeg",
      previewUrl,
    });

    setResult(null);
    setError("");
    stopCamera();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image.");
      return;
    }

    setError("");
    setResult(null);
    stopCamera();

    try {
      const parsed = await fileToBase64(file);
      setImageData(parsed);
    } catch {
      setError("Unable to load the selected image.");
    }

    e.target.value = "";
  };

  const handleRunScan = async () => {
    if (!imageData) return;

    setScanning(true);
    setError("");
    setResult(null);

    try {
      const roboflowResult = await detectWithRoboflow(imageData.base64);
      const report = await analyzeSneakerHybrid({
        base64: imageData.base64,
        mimeType: imageData.mimeType,
        expectedModel: expectedModel.trim(),
        roboflowResult,
      });

      setResult(report);
    } catch (err) {
      setError(err.message || "Unable to scan sneaker.");
    } finally {
      setScanning(false);
    }
  };

  const closeScanner = () => {
    stopCamera();
    setIsOpen(false);
    setError("");
  };

  const verdictClass =
    result?.verdict === "AUTHENTIC"
      ? "authentic"
      : result?.verdict === "FAKE"
      ? "fake"
      : "inconclusive";

  return (
    <>
      <button
        type="button"
        className="ss-scanner-trigger"
        onClick={() => setIsOpen(true)}
      >
        <CameraAi solid size={18} /> AI Legit Check
      </button>

      {isOpen && (
        <div className="ss-scan-backdrop" onClick={closeScanner}>
          <div
            className="ss-scan-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ss-scan-header">
              <div className="ss-scan-title-group">
                <span className="ss-scan-badge-ai">
                  {ROBOFLOW_API_KEY
                    ? "ROBOFLOW CV + GEMINI 2.5"
                    : "GEMINI 2.5 VISION AI"}
                </span>
                <h3>Sneaker &amp; Barcode Scanner</h3>
              </div>

              <button
                type="button"
                className="ss-scan-close"
                onClick={closeScanner}
              >
                ✕
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleFileChange}
            />

            <canvas ref={canvasRef} hidden />

            {cameraActive ? (
              <div className="ss-camera-container">
                <video
                  ref={videoRef}
                  className="ss-live-video"
                  autoPlay
                  playsInline
                  muted
                />

                <div className="ss-camera-overlay">
                  <div className="ss-camera-frame">
                    <span className="ss-frame-corner top-left" />
                    <span className="ss-frame-corner top-right" />
                    <span className="ss-frame-corner bottom-left" />
                    <span className="ss-frame-corner bottom-right" />

                    <div className="ss-camera-guide">
                      CENTER YOUR SNEAKER HERE
                    </div>
                  </div>
                </div>

                <div className="ss-camera-live-badge">
                  <span className="ss-live-dot" />
                  LIVE CAMERA
                </div>

                <div className="ss-camera-controls">
                  <button
                    type="button"
                    className="ss-camera-switch"
                    onClick={switchCamera}
                  >
                    🔄 Switch
                  </button>

                  <button
                    type="button"
                    className="ss-capture-btn"
                    onClick={capturePhoto}
                  >
                    <span className="ss-capture-inner" />
                  </button>

                  <button
                    type="button"
                    className="ss-camera-cancel"
                    onClick={stopCamera}
                  >
                    ✕ Close
                  </button>
                </div>
              </div>
            ) : imageData ? (
              <div className="ss-preview-wrap">
                <img src={imageData.previewUrl} alt="Captured sneaker" />

                {scanning && <div className="ss-scan-laser" />}

                {!scanning && (
                  <div className="ss-photo-actions">
                    <button
                      type="button"
                      className="ss-change-photo-btn"
                      onClick={() => {
                        setImageData(null);
                        setResult(null);
                        startCamera();
                      }}
                    >
                      📷 Retake
                    </button>

                    <button
                      type="button"
                      className="ss-change-photo-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Upload Another
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="ss-dropzone">
                <div className="ss-dropzone-icon">📷</div>

                <div className="ss-dropzone-title">Scan Your Sneakers</div>

                <div className="ss-dropzone-sub">
                  Use your camera for a live scan or upload a sneaker photo.
                  Capture the side profile, stitching, size tag, or box barcode.
                </div>

                <div className="ss-start-options">
                  <button
                    type="button"
                    className="ss-open-camera-btn"
                    onClick={() => startCamera()}
                  >
                    <span>📸</span>
                    Open Camera
                  </button>

                  <button
                    type="button"
                    className="ss-upload-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <span>🖼️</span>
                    Upload Photo
                  </button>
                </div>
              </div>
            )}

            <div className="ss-scan-inputs">
              <label>Sneaker Model or SKU (Optional)</label>

              <input
                type="text"
                value={expectedModel}
                onChange={(e) => setExpectedModel(e.target.value)}
                placeholder="e.g., Nike Air Max 1 Crimson or DZ4549-100"
              />
            </div>

            {error && <div className="ss-scanner-error">{error}</div>}

            <button
              type="button"
              className="ss-run-scan-btn"
              disabled={!imageData || scanning || cameraActive}
              onClick={handleRunScan}
            >
              {scanning
                ? "Scanning Shoe Details..."
                : "Scan Shoe for Authenticity"}
            </button>

            {result && (
              <div className="ss-scan-result">
                <div className={`ss-verdict-banner ${verdictClass}`}>
                  <span className="ss-verdict-label">
                    {result.verdict === "AUTHENTIC" && "✓ LIKELY AUTHENTIC"}
                    {result.verdict === "FAKE" && "✕ POSSIBLE REPLICA"}
                    {result.verdict === "INCONCLUSIVE" && "⚠ INCONCLUSIVE"}
                  </span>

                  <span className="ss-confidence-pill">
                    {result.confidence}% Confidence
                  </span>
                </div>

                <div className="ss-detected-meta">
                  <div className="ss-meta-box">
                    <span>Detected Sneaker</span>
                    <strong>{result.detectedModel}</strong>
                  </div>

                  <div className="ss-meta-box">
                    <span>Barcode / SKU Tag</span>
                    <strong>{result.extractedBarcodeOrSku}</strong>
                  </div>
                </div>

                <div className="ss-checklist">
                  {result.checks?.map((item, idx) => (
                    <div className="ss-check-item" key={idx}>
                      <div className="ss-check-item-head">
                        <span>{item.area}</span>

                        <span
                          className={
                            item.passed ? "ss-status-pass" : "ss-status-flag"
                          }
                        >
                          {item.passed ? "✓ Passed" : "✕ Flagged"}
                        </span>
                      </div>

                      <p>{item.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="ss-demo-note">
                  AI visual assessment only. This is not guaranteed proof of
                  authenticity. Professional verification may still be
                  necessary.
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}