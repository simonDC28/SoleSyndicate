import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Barcode,
  Camera,
  CameraAi,
  CircleCheck,
  CircleX,
  Image,
  Info,
  Needle,
  QrCode,
  Scan,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  X,
} from "pulsoicon-react";
import sneakersIcon from "../../assets/sneakers.gif";
import priceTagIcon from "../../assets/price-tag-white.png";
import "./AiShoeScanner.css";

// Icon for each line of the scan details.
function areaIcon(area) {
  const a = String(area || "").toLowerCase();
  const props = { size: 22 };
  if (a.includes("photo authenticity")) return <Image {...props} />;
  if (a.includes("silhouette")) return <ShieldCheck {...props} />;
  if (a.includes("stitching")) return <Needle {...props} />;
  if (a.includes("print") || a.includes("size tag")) return <QrCode {...props} />;
  if (a.includes("match")) return <Barcode {...props} />;
  if (a.includes("computer vision")) return <ScanSearch {...props} />;
  return <Info {...props} />;
}

const GEMINI_API_KEY = (import.meta.env.VITE_GEMINI_API_KEY || "").trim();
// 2.5 models are restricted for new API keys, so they go last.
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-2.5-flash",
];

const ROBOFLOW_API_KEY = (import.meta.env.VITE_ROBOFLOW_API_KEY || "").trim();
const RAW_ROBOFLOW_MODEL = (
  import.meta.env.VITE_ROBOFLOW_MODEL ||
  import.meta.env.VITE_ROBOFLOW_MODEL_ID ||
  "original-or-fake-shoes-computer-vision-model/1"
).trim();
const ROBOFLOW_MODEL_ID = RAW_ROBOFLOW_MODEL.includes("/")
  ? RAW_ROBOFLOW_MODEL
  : `${RAW_ROBOFLOW_MODEL}/1`;

const ROBOFLOW_CONFIDENCE_THRESHOLD = 85;

// Photos are sent to the AI at this size: still sharp enough to read a tag,
// but much faster to upload than a full phone photo.
const SCAN_TIME_KEY = "solesyndicate_scan_ms";
const DEFAULT_SCAN_MS = 15000;

function readScanEstimateMs() {
  try {
    const v = Number(localStorage.getItem(SCAN_TIME_KEY));
    return v >= 3000 && v <= 90000 ? v : DEFAULT_SCAN_MS;
  } catch {
    return DEFAULT_SCAN_MS;
  }
}

const SCAN_MAX_SIDE = 1024;
const SCAN_JPEG_QUALITY = 0.82;

function shrinkDataUrl(dataUrl) {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const scale = Math.min(1, SCAN_MAX_SIDE / Math.max(img.width, img.height));
      if (scale >= 1 && dataUrl.length < 400000) {
        resolve(dataUrl); // already small
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", SCAN_JPEG_QUALITY));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = async () => {
      const smaller = await shrinkDataUrl(reader.result);
      const isJpeg = smaller !== reader.result;

      resolve({
        base64: smaller.split(",")[1],
        mimeType: isJpeg ? "image/jpeg" : file.type || "image/jpeg",
        previewUrl: smaller,
      });
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function mapBoxesToCoverVideo(boxes, videoEl) {
  if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return boxes;

  const containerW = videoEl.clientWidth;
  const containerH = videoEl.clientHeight;
  if (!containerW || !containerH) return boxes;

  const videoAspect = videoEl.videoWidth / videoEl.videoHeight;
  const containerAspect = containerW / containerH;

  let renderW = containerW;
  let renderH = containerH;
  let offsetX = 0;
  let offsetY = 0;

  if (videoAspect > containerAspect) {
    renderH = containerH;
    renderW = containerH * videoAspect;
    offsetX = (containerW - renderW) / 2;
  } else {
    renderW = containerW;
    renderH = containerW / videoAspect;
    offsetY = (containerH - renderH) / 2;
  }

  return boxes.map((b) => {
    const pxLeft = offsetX + (b.left / 100) * renderW;
    const pxTop = offsetY + (b.top / 100) * renderH;
    const pxW = (b.width / 100) * renderW;
    const pxH = (b.height / 100) * renderH;

    const clampedLeft = Math.max(0, Math.min(containerW - 10, pxLeft));
    const clampedTop = Math.max(24, Math.min(containerH - 10, pxTop));
    const clampedW = Math.max(24, Math.min(containerW - clampedLeft, pxW));
    const clampedH = Math.max(24, Math.min(containerH - clampedTop, pxH));

    return {
      ...b,
      left: (clampedLeft / containerW) * 100,
      top: (clampedTop / containerH) * 100,
      width: (clampedW / containerW) * 100,
      height: (clampedH / containerH) * 100,
    };
  });
}

async function detectWithRoboflow(base64, forceLabel = null) {
  if (!ROBOFLOW_API_KEY || !ROBOFLOW_MODEL_ID) {
    return {
      detected: false,
      confident: false,
      verdict: "FAKE",
      confidence: 0,
      detail: "",
      boxes: [],
    };
  }

  try {
    const response = await fetch(
      `https://detect.roboflow.com/${ROBOFLOW_MODEL_ID}?api_key=${ROBOFLOW_API_KEY}&confidence=30`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: base64,
      }
    );

    if (!response.ok) {
      return {
        detected: false,
        confident: false,
        verdict: "FAKE",
        confidence: 0,
        detail: "",
        boxes: [],
      };
    }

    const data = await response.json();
    const predictions = Array.isArray(data.predictions) ? data.predictions : [];
    const imgW = data.image?.width || 1000;
    const imgH = data.image?.height || 1000;

    if (predictions.length === 0) {
      return {
        detected: false,
        confident: false,
        verdict: "FAKE",
        confidence: 0,
        detail: "",
        boxes: [],
      };
    }

    const boxes = predictions.map((pred) => {
      const conf = Math.round((pred.confidence || 0) * 100);
      const leftPct = Math.max(0, ((pred.x - pred.width / 2) / imgW) * 100);
      const topPct = Math.max(0, ((pred.y - pred.height / 2) / imgH) * 100);
      const widthPct = Math.min(100 - leftPct, (pred.width / imgW) * 100);
      const heightPct = Math.min(100 - topPct, (pred.height / imgH) * 100);

      return {
        label: forceLabel ? `${forceLabel} ${conf}%` : `shoe ${conf}%`,
        color: "#38bdf8",
        left: leftPct,
        top: topPct,
        width: widthPct,
        height: heightPct,
      };
    });

    const top = [...predictions].sort((a, b) => b.confidence - a.confidence)[0];
    const label = String(top.class || "").toUpperCase();
    const confidencePct = Math.round((top.confidence || 0) * 100);
    const isFake =
      label.includes("FAKE") ||
      label.includes("REPLICA") ||
      label.includes("COUNTERFEIT");
    const isOriginal =
      !isFake &&
      (label.includes("ORIGINAL") ||
        label.includes("REAL") ||
        label.includes("AUTHENTIC"));

    const verdict = isOriginal ? "REAL" : "FAKE";
    const confident =
      (isOriginal || isFake) && confidencePct >= ROBOFLOW_CONFIDENCE_THRESHOLD;

    return {
      detected: true,
      confident,
      rawClass: top.class,
      verdict,
      confidence: confidencePct,
      detail: `Computer vision model classified shoe as "${top.class}" (${confidencePct}% confidence).`,
      boxes,
    };
  } catch {
    return {
      detected: false,
      confident: false,
      verdict: "FAKE",
      confidence: 0,
      detail: "",
      boxes: [],
    };
  }
}

async function callGeminiVisionWithFallback(parts) {
  let firstError = null;

  for (const modelName of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`;

    let response;
    let data;
    const abort = new AbortController();
    const stuckTimer = setTimeout(() => abort.abort(), 25000);
    try {
      response = await fetch(endpoint, {
        signal: abort.signal,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      });
      data = await response.json();
    } catch (netErr) {
      if (!firstError) firstError = netErr;
      continue;
    } finally {
      clearTimeout(stuckTimer);
    }

    if (response.ok) {
      const rawText = (data.candidates?.[0]?.content?.parts || [])
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join("");
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        if (!firstError) {
          firstError = new Error(
            "Gemini returned an empty response. Please try again."
          );
        }
        continue;
      }
      try {
        return JSON.parse(jsonMatch[0]);
      } catch (parseErr) {
        if (!firstError) firstError = parseErr;
        continue;
      }
    }

    const modelError = new Error(
      data?.error?.message || `Failed to analyze image with ${modelName}.`
    );
    if (!firstError) firstError = modelError;

    // Bad API key can't be fixed by another model; everything else falls through.
    if (response.status === 401) {
      throw firstError;
    }
    continue;
  }

  throw firstError || new Error("Unable to connect to Gemini Vision API.");
}

async function detectLiveBoxInFrame(base64, targetType) {
  if (targetType === "shoe") {
    const rf = await detectWithRoboflow(base64, "shoe");
    if (rf.boxes.length > 0) {
      return rf.boxes;
    }
  }

  if (!GEMINI_API_KEY) return [];

  const prompt =
    targetType === "shoe"
      ? `You are a real-time object detector. Detect ONLY any sneaker/shoe visible in this camera frame. Ignore people, faces, hands, and background.
Return tight bounding boxes [ymin, xmin, ymax, xmax] normalized 0-1000.
Return ONLY valid JSON: { "detections": [ { "confidence": 94, "box": [220, 180, 780, 820] } ] } (empty array if no shoe is visible).`
      : `You are a real-time object detector. Detect ONLY any barcode, QR code, or inside sneaker size tag visible in this camera frame. Ignore fingers, hands, and background.
Return tight bounding boxes [ymin, xmin, ymax, xmax] normalized 0-1000.
Return ONLY valid JSON: { "detections": [ { "confidence": 92, "box": [220, 220, 780, 780] } ] } (empty array if no barcode/tag is visible).`;

  try {
    const parsed = await callGeminiVisionWithFallback([
      { text: prompt },
      { inlineData: { mimeType: "image/jpeg", data: base64 } },
    ]);

    const detections = Array.isArray(parsed?.detections) ? parsed.detections : [];
    return detections
      .filter((d) => Array.isArray(d.box) && d.box.length === 4)
      .map((d) => {
        const [ymin, xmin, ymax, xmax] = d.box;
        const conf = Number(d.confidence) || 90;
        return {
          label: `${targetType} ${conf}%`,
          color: "#38bdf8",
          left: Math.max(0, xmin / 10),
          top: Math.max(0, ymin / 10),
          width: Math.min(100, Math.max(8, (xmax - xmin) / 10)),
          height: Math.min(100, Math.max(8, (ymax - ymin) / 10)),
        };
      });
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Brand matching: the shoe photo and the barcode / size tag MUST belong to the
// same brand (and model when both are readable). If they don't, it is FAKE.
// ---------------------------------------------------------------------------
const KNOWN_BRANDS = [
  ["adidas", ["adidas", "adi das", "yeezy", "originals"]],
  ["nike", ["nike", "jordan", "air jordan", "converse nike"]],
  ["puma", ["puma"]],
  ["new balance", ["new balance", "newbalance"]],
  ["lacoste", ["lacoste"]],
  ["converse", ["converse", "chuck taylor"]],
  ["vans", ["vans"]],
  ["reebok", ["reebok"]],
  ["asics", ["asics"]],
  ["on cloud", ["on cloud", "oncloud", "on running"]],
  ["skechers", ["skechers"]],
  ["fila", ["fila"]],
  ["under armour", ["under armour", "underarmour"]],
  ["hoka", ["hoka"]],
  ["saucony", ["saucony"]],
  ["mizuno", ["mizuno"]],
  ["onitsuka tiger", ["onitsuka"]],
  ["salomon", ["salomon"]],
  ["crocs", ["crocs"]],
];

function normalizeBrand(value) {
  const text = String(value || "").toLowerCase();
  if (!text.trim()) return "";
  for (const [canonical, aliases] of KNOWN_BRANDS) {
    if (aliases.some((alias) => text.includes(alias))) return canonical;
  }
  const cleaned = text.replace(/[^a-z0-9 ]/g, "").trim();
  if (
    !cleaned ||
    ["unknown", "not visible", "none", "na", "n a", "unreadable"].includes(
      cleaned
    )
  ) {
    return "";
  }
  return cleaned;
}

function toBox(box, label, minSize) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  const [ymin, xmin, ymax, xmax] = box.map(Number);
  if ([ymin, xmin, ymax, xmax].some((n) => Number.isNaN(n))) return null;
  return {
    label,
    color: "#38bdf8",
    left: Math.max(0, xmin / 10),
    top: Math.max(0, ymin / 10),
    width: Math.min(100, Math.max(minSize, (xmax - xmin) / 10)),
    height: Math.min(100, Math.max(minSize, (ymax - ymin) / 10)),
  };
}

async function analyzeShoeAndBarcodeFinal({
  shoeImage,
  barcodeImage,
  roboflowPromise,
}) {
  // Roboflow keeps running in the background while Gemini starts below.
  let roboflowResult = null;
  let roboflowUsable = false;

  if (!GEMINI_API_KEY) {
    roboflowResult = await roboflowPromise;
    roboflowUsable = Boolean(roboflowResult?.detected);
  }

  if (!GEMINI_API_KEY && !roboflowUsable) {
    await new Promise((r) => setTimeout(r, 600));

    return {
      verdict: "UNVERIFIED",
      confidence: 0,
      detectedModel: "Not identified",
      extractedBarcodeOrSku: "Not analyzed",
      tagBrand: "",
      shoeBoxes: [],
      barcodeBoxes: [],
      checks: [
        {
          area: "Visual Analysis",
          passed: false,
          detail:
            "Automatic verification is unavailable. This item has not been marked authentic or counterfeit.",
        },
      ],
    };
  }

  // Gemini is the SUPPORT model: it reads the two photos independently
  // (shoe brand/model from Image 1, tag brand/model/SKU from Image 2) so the
  // app can cross-check them. It must NOT assume they match.
  const prompt = `You are a sneaker verification assistant. You receive TWO photos and must read each one INDEPENDENTLY. Never assume the two photos show the same product.

Image 1 = the SNEAKER photo.
Image 2 = the BARCODE / INSIDE SIZE TAG photo.

Step A - Image 1 only: identify the sneaker's brand from its logos/stripes/swoosh/crocodile/formstrip etc., plus its model and colorway. Do NOT use Image 2 to help with this.
Step B - Image 2 only: read the printed tag. Report the brand printed on the tag (logo/wordmark such as adidas, NIKE, LACOSTE, PUMA, New Balance), the model/product name text if printed, and the SKU / article / style code / barcode digits. Do NOT use Image 1 to help with this. If the brand is not legible, return "Not visible".
Step C - Compare A and B. "brandsMatch" is true ONLY if the tag brand is the same brand as the sneaker brand. If either brand is not readable, set "brandsMatch" to null. If both are readable and different (for example an adidas shoe with a LACOSTE tag), "brandsMatch" MUST be false. Also set "modelMatch" (true/false/null) by comparing the model/style code on the tag to the shoe model.
Step D - Give your own supporting opinion on authenticity from Image 1 (silhouette, stitching, logo quality, materials) and Image 2 (print sharpness, font, QR, heat-seal). Also say if either image looks AI-generated or a screen photo.

Bounding boxes use normalized [ymin, xmin, ymax, xmax] from 0 to 1000: "shoeBox" around the sneaker in Image 1, "barcodeBox" around the tag/barcode in Image 2.

Return ONLY valid JSON:
{
  "shoeBrand": "adidas",
  "shoeModel": "Brand + model + colorway as seen on the sneaker",
  "tagBrand": "Brand printed on the tag or Not visible",
  "tagModel": "Model/product text printed on the tag or Not visible",
  "extractedBarcodeOrSku": "SKU / article / barcode digits or Not visible",
  "brandsMatch": true,
  "modelMatch": null,
  "matchConfidence": 90,
  "matchDetail": "One sentence explaining the comparison",
  "supportVerdict": "REAL" | "FAKE",
  "supportConfidence": 80,
  "shoeBox": [150, 100, 850, 900],
  "barcodeBox": [150, 150, 850, 850],
  "checks": [
    { "area": "Photo Authenticity (Real vs AI-Generated)", "passed": true, "detail": "Explanation" },
    { "area": "Silhouette & Form", "passed": true, "detail": "Explanation" },
    { "area": "Stitching & Materials", "passed": true, "detail": "Explanation" },
    { "area": "Barcode / Size Tag Print Quality", "passed": true, "detail": "Explanation" }
  ]
}`;

  const parts = [
    { text: prompt },
    { inlineData: { mimeType: shoeImage.mimeType, data: shoeImage.base64 } },
    {
      inlineData: {
        mimeType: barcodeImage.mimeType,
        data: barcodeImage.base64,
      },
    },
  ];

  let gemini = null;
  let geminiError = null;
  const geminiTask = GEMINI_API_KEY
    ? callGeminiVisionWithFallback(parts)
        .then((r) => {
          gemini = r;
        })
        .catch((err) => {
          geminiError = err;
        })
    : Promise.resolve();
  const [rfDone] = await Promise.all([roboflowPromise, geminiTask]);
  roboflowResult = roboflowResult || rfDone;
  roboflowUsable = Boolean(roboflowResult?.detected);

  // Nothing at all could analyze the photos.
  if (!gemini && !roboflowUsable) {
    throw geminiError || new Error("Unable to verify sneaker and barcode.");
  }

  // ---- 1) SHOE <-> BARCODE MATCH (hard rule) -----------------------------
  const shoeBrand = normalizeBrand(gemini?.shoeBrand || gemini?.shoeModel);
  const tagBrand = normalizeBrand(gemini?.tagBrand || gemini?.tagModel);
  const brandsReadable = Boolean(shoeBrand && tagBrand);
  const brandMismatch =
    (brandsReadable && shoeBrand !== tagBrand) ||
    (gemini?.brandsMatch === false && brandsReadable !== false);
  const modelMismatch = gemini?.modelMatch === false && !brandMismatch;
  const matchUnverifiable = !brandMismatch && !modelMismatch && !brandsReadable;

  const shoeLabel = gemini?.shoeModel || shoeBrand || "the sneaker";
  const tagLabel = gemini?.tagBrand || tagBrand || "another brand";

  let matchCheck;
  if (brandMismatch) {
    matchCheck = {
      area: "Shoe & Barcode Match",
      passed: false,
      detail: `Mismatch: the sneaker looks like ${shoeBrand.toUpperCase()} (${shoeLabel}) but the barcode/size tag belongs to ${tagBrand.toUpperCase() || String(tagLabel).toUpperCase()}. The tag does not belong to this shoe.`,
    };
  } else if (modelMismatch) {
    matchCheck = {
      area: "Shoe & Barcode Match",
      passed: false,
      detail:
        gemini?.matchDetail ||
        "The model/style code on the tag does not match this sneaker.",
    };
  } else if (matchUnverifiable) {
    matchCheck = {
      area: "Shoe & Barcode Match",
      passed: false,
      detail:
        "Could not read the brand on the barcode/size tag clearly, so it can't be confirmed that the tag belongs to this shoe. Retake a sharper, closer photo of the tag.",
    };
  } else {
    matchCheck = {
      area: "Shoe & Barcode Match",
      passed: true,
      detail:
        gemini?.matchDetail ||
        `Sneaker and barcode tag are both ${shoeBrand.toUpperCase()}.`,
    };
  }

  // ---- 2) AUTHENTICITY: Roboflow YOLO = primary, Gemini = support --------
  const roboConfident = roboflowUsable && roboflowResult.confident;
  let authReal;
  let authConfidence;
  let authSource;

  if (roboConfident) {
    authReal = roboflowResult.verdict === "REAL";
    authConfidence = roboflowResult.confidence;
    authSource = "roboflow";
  } else if (gemini) {
    authReal = String(gemini.supportVerdict || gemini.verdict || "")
      .toUpperCase()
      .match(/REAL|AUTHENTIC/)
      ? true
      : false;
    authConfidence = Number(gemini.supportConfidence) || 70;
    authSource = "gemini";
  } else {
    // Roboflow detected something but was below the confidence threshold and
    // Gemini is unavailable: never award REAL on a weak signal.
    authReal = false;
    authConfidence = roboflowResult.confidence;
    authSource = "roboflow-weak";
  }

  // Gemini can only DOWNGRADE a confident Roboflow REAL when it sees a
  // clear red flag (AI-generated photo / failed print checks).
  const geminiChecks = Array.isArray(gemini?.checks) ? gemini.checks : [];
  const geminiRedFlag =
    gemini && geminiChecks.some((c) => c.passed === false);
  if (authSource === "roboflow" && authReal && geminiRedFlag) {
    authReal = false;
    authConfidence = Math.min(authConfidence, 70);
  }

  const authChecks = [];
  if (roboflowUsable) {
    authChecks.push({
      area: "Computer Vision (Roboflow YOLO)",
      passed: roboflowResult.verdict === "REAL" && roboConfident,
      detail: roboConfident
        ? roboflowResult.detail
        : `${roboflowResult.detail} (below the ${ROBOFLOW_CONFIDENCE_THRESHOLD}% confidence needed, so Gemini was used as support.)`,
    });
  }
  authChecks.push(...geminiChecks);

  // ---- 3) FINAL VERDICT: REAL only if BOTH the match and authenticity pass
  const isReal = matchCheck.passed && authReal;

  let confidence;
  if (brandMismatch || modelMismatch) {
    confidence = Math.max(Number(gemini?.matchConfidence) || 0, 90);
  } else if (matchUnverifiable) {
    confidence = Math.min(authConfidence || 60, 60);
  } else {
    confidence = authConfidence;
  }

  const shoeBoxes =
    roboflowUsable && roboflowResult.boxes?.length
      ? roboflowResult.boxes.map((b) => ({ ...b, label: "shoe", color: "#38bdf8" }))
      : [toBox(gemini?.shoeBox, "shoe", 10)].filter(Boolean);
  const barcodeBoxes = [toBox(gemini?.barcodeBox, "barcode", 8)].filter(Boolean);

  const detectedModel =
    String(gemini?.shoeModel || "")
      .replace(/\s*\([^)]*inspection[^)]*\)/gi, "")
      .trim() || (shoeBrand ? shoeBrand.toUpperCase() : "Sneaker");

  return {
    verdict: isReal ? "REAL" : "FAKE",
    confidence: Math.round(Math.min(100, Math.max(0, confidence || 0))),
    detectedModel,
    extractedBarcodeOrSku: gemini?.extractedBarcodeOrSku || "Not visible in photo",
    tagBrand: tagBrand ? tagBrand.toUpperCase() : "",
    brandsMatch: matchCheck.passed,
    shoeBoxes,
    barcodeBoxes,
    checks: [matchCheck, ...authChecks],
  };
}

function BoundingBoxOverlay({ boxes = [] }) {
  return boxes.map((box, index) => {
    const color = box.color || "#38bdf8";
    return (
      <div
        key={index}
        style={{
          position: "absolute",
          left: `${box.left}%`,
          top: `${box.top}%`,
          width: `${box.width}%`,
          height: `${box.height}%`,
          border: `3px solid ${color}`,
          boxShadow:
            "0 0 0 1px rgba(0,0,0,0.45), inset 0 0 12px rgba(56,189,248,0.18)",
          boxSizing: "border-box",
          pointerEvents: "none",
          transition: "all 0.18s ease-out",
          zIndex: 8,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: "-23px",
            left: "-3px",
            background: color,
            color: "#0f172a",
            fontSize: "12px",
            fontWeight: 800,
            letterSpacing: "0.02em",
            padding: "2px 7px",
            borderRadius: "4px 4px 4px 0",
            lineHeight: 1.25,
            whiteSpace: "nowrap",
            boxShadow: "0 2px 6px rgba(0,0,0,0.4)",
          }}
        >
          {box.label}
        </span>
      </div>
    );
  });
}

function OpenCameraButtonIcon() {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "24px",
        height: "24px",
        borderRadius: "50%",
        background: "#facc15",
        color: "#0f172a",
        flexShrink: 0,
      }}
    >
      <Camera />
    </span>
  );
}

function UploadPhotoButtonIcon() {
  return <Image />;
}

export default function AiShoeScanner() {
  const [isOpen, setIsOpen] = useState(false);

  // Lets the homepage "Try the AI Scanner" button open this window.
  useEffect(() => {
    const open = () => setIsOpen(true);
    window.addEventListener("open-ai-scanner", open);
    return () => window.removeEventListener("open-ai-scanner", open);
  }, []);

  // STEP 1 = SHOE, STEP 2 = BARCODE
  const [shoeImage, setShoeImage] = useState(null);
  const [barcodeImage, setBarcodeImage] = useState(null);
  const [activeSlot, setActiveSlot] = useState("shoe"); // "shoe" | "barcode"

  const [scanning, setScanning] = useState(false);
  // Time indicator: how long this scan has been running (ms) and the usual time.
  const [scanElapsedMs, setScanElapsedMs] = useState(0);
  const [scanEstimateMs, setScanEstimateMs] = useState(DEFAULT_SCAN_MS);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  // CAMERA & LIVE DETECTION BOX STATES
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [facingMode, setFacingMode] = useState("environment");
  const [liveBoxes, setLiveBoxes] = useState([]);
  const [liveDetecting, setLiveDetecting] = useState(false);

  // REFERENCES
  const fileInputRef = useRef(null);
  // True only when a click began on the dark backdrop itself (not inside the scanner).
  const backdropPressRef = useRef(false);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const liveDetectInFlightRef = useRef(false);
  const scanRunRef = useRef(0);

  useEffect(() => {
    if (cameraActive && cameraStream && videoRef.current) {
      videoRef.current.srcObject = cameraStream;

      videoRef.current.play().catch(() => {
        setError("Unable to start camera preview.");
      });
    }
  }, [cameraActive, cameraStream]);

  // REAL-TIME DETECTION LOOP WHILE LIVE CAMERA IS OPEN
  useEffect(() => {
    if (!cameraActive) {
      setLiveBoxes([]);
      setLiveDetecting(false);
      return;
    }

    let cancelled = false;

    const runLiveFrameScan = async () => {
      if (cancelled || liveDetectInFlightRef.current) return;
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;

      liveDetectInFlightRef.current = true;
      setLiveDetecting(true);
      try {
        const tempCanvas = document.createElement("canvas");
        const scale = Math.min(
          1,
          512 / Math.max(video.videoWidth, video.videoHeight)
        );
        tempCanvas.width = Math.round(video.videoWidth * scale);
        tempCanvas.height = Math.round(video.videoHeight * scale);
        const ctx = tempCanvas.getContext("2d");
        ctx.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);

        const base64 = tempCanvas.toDataURL("image/jpeg", 0.65).split(",")[1];
        const rawBoxes = await detectLiveBoxInFrame(base64, activeSlot);
        if (!cancelled && videoRef.current) {
          const mappedBoxes = mapBoxesToCoverVideo(rawBoxes, videoRef.current);
          setLiveBoxes(mappedBoxes);
        }
      } finally {
        liveDetectInFlightRef.current = false;
        if (!cancelled) setLiveDetecting(false);
      }
    };

    const initialTimer = setTimeout(runLiveFrameScan, 250);
    const intervalId = setInterval(runLiveFrameScan, 550);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(intervalId);
    };
  }, [cameraActive, activeSlot]);

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
    }

    setCameraStream(null);
    setCameraActive(false);
    setLiveBoxes([]);
  };

  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [cameraStream]);

  const startCamera = async (mode = facingMode, slot = activeSlot) => {
    setActiveSlot(slot);
    setLiveBoxes([]);
    setError("");
    if (slot === "shoe") {
      setResult(null);
      setBarcodeImage(null);
    }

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
      if (slot === "shoe") {
        setShoeImage(null);
      } else {
        setBarcodeImage(null);
      }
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

  // Tick while a scan runs, and remember how long it took for the next estimate.
  useEffect(() => {
    if (!scanning) return undefined;
    const startedAt = Date.now();
    const estimate = readScanEstimateMs();
    setScanEstimateMs(estimate);
    setScanElapsedMs(0);
    const timer = setInterval(
      () => setScanElapsedMs(Date.now() - startedAt),
      200
    );
    return () => {
      clearInterval(timer);
      const took = Date.now() - startedAt;
      if (took >= 2000) {
        try {
          // Blend with the previous time so one odd scan doesn't swing it.
          const next = Math.round(estimate * 0.5 + took * 0.5);
          localStorage.setItem(SCAN_TIME_KEY, String(next));
        } catch {
          /* estimate just stays as it was */
        }
      }
    };
  }, [scanning]);

  const runFinalVerification = async (imgShoe, imgBarcode) => {
    if (!imgShoe || !imgBarcode) return;

    // A newer scan, a reset or closing the window makes this run out of date.
    const run = (scanRunRef.current += 1);
    const isCurrent = () => run === scanRunRef.current;

    setScanning(true);
    setError("");
    setResult(null);

    try {
      // Both checks start together instead of one after the other.
      const roboflowPromise = detectWithRoboflow(imgShoe.base64, "shoe");
      const report = await analyzeShoeAndBarcodeFinal({
        shoeImage: imgShoe,
        barcodeImage: imgBarcode,
        roboflowPromise,
      });

      if (isCurrent()) setResult(report);
    } catch (err) {
      if (isCurrent()) {
        setError(err.message || "Unable to verify sneaker and barcode.");
      }
    } finally {
      if (isCurrent()) setScanning(false);
    }
  };

  const capturePhoto = async () => {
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

    const captureScale = Math.min(
      1,
      SCAN_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight)
    );
    canvas.width = Math.round(video.videoWidth * captureScale);
    canvas.height = Math.round(video.videoHeight * captureScale);

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    const previewUrl = canvas.toDataURL("image/jpeg", SCAN_JPEG_QUALITY);
    const base64 = previewUrl.split(",")[1];
    const captured = { base64, mimeType: "image/jpeg", previewUrl };

    setError("");
    stopCamera();

    if (activeSlot === "barcode" && shoeImage) {
      setBarcodeImage(captured);
      await runFinalVerification(shoeImage, captured);
    } else {
      setShoeImage(captured);
      setBarcodeImage(null);
      setResult(null);
      setActiveSlot("barcode");
    }
  };

  const triggerFileUpload = (slot) => {
    setActiveSlot(slot);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image.");
      return;
    }

    setError("");
    stopCamera();

    const runAtPick = scanRunRef.current;
    try {
      const parsed = await fileToBase64(file);
      if (runAtPick !== scanRunRef.current) return; // window was closed or reset meanwhile
      if (activeSlot === "barcode" && shoeImage) {
        setBarcodeImage(parsed);
        await runFinalVerification(shoeImage, parsed);
      } else {
        setShoeImage(parsed);
        setBarcodeImage(null);
        setResult(null);
        setActiveSlot("barcode");
      }
    } catch {
      setError("Unable to load the selected image.");
    }

    e.target.value = "";
  };

  const resetAll = () => {
    scanRunRef.current += 1; // ignore any scan still running
    setScanning(false);
    stopCamera();
    setShoeImage(null);
    setBarcodeImage(null);
    setActiveSlot("shoe");
    setResult(null);
    setError("");
  };

  // Closing the window starts the next scan from Step 1 (upload / camera).
  const closeScanner = () => {
    resetAll();
    setIsOpen(false);
  };

  const isReal = result?.verdict === "REAL";
  const isUnverified = result?.verdict === "UNVERIFIED";
  const verdictClass = isReal ? "authentic" : isUnverified ? "inconclusive" : "fake";

  return (
    <>
      <button
        type="button"
        className="ss-scanner-trigger"
        aria-label="AI Legit Scan"
        title="AI Legit Scan"
        onClick={() => setIsOpen(true)}
      >
        <CameraAi solid color="#111111" size={24} />
      </button>

      {/* Drawn on document.body: inside the header (which slides and is transformed) a
          "fixed" window only covered a strip of the screen, not the whole page. */}
      {isOpen && createPortal(
        <div
          className="ss-scan-backdrop"
          onMouseDown={(e) => {
            backdropPressRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            // Dragging and letting go outside the scanner must not close it.
            const startedOnBackdrop = backdropPressRef.current;
            backdropPressRef.current = false;
            if (e.target === e.currentTarget && startedOnBackdrop) closeScanner();
          }}
        >
          <div
            className="ss-scan-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ss-scan-header">
              <div className="ss-scan-title-group">
                <span className="ss-scan-badge-ai">
                  <Sparkles solid size={14} />
                  AI SHOE SCAN
                </span>
                <h3>Shoe&apos;s &amp; Barcode</h3>
              </div>

              <button
                type="button"
                className="ss-scan-close"
                aria-label="Close"
                onClick={closeScanner}
              >
                <X size={16} />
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

                <BoundingBoxOverlay boxes={liveBoxes} />

                {liveBoxes.length === 0 && (
                  <div className="ss-camera-overlay">
                    <div className="ss-camera-frame">
                      <span className="ss-frame-corner top-left" />
                      <span className="ss-frame-corner top-right" />
                      <span className="ss-frame-corner bottom-left" />
                      <span className="ss-frame-corner bottom-right" />

                      <div className="ss-camera-guide">
                        {activeSlot === "barcode"
                          ? "STEP 2: AIM AT BARCODE / SIZE TAG"
                          : "STEP 1: AIM AT SHOE"}
                      </div>
                    </div>
                  </div>
                )}

                <div className="ss-camera-live-badge">
                  <span className="ss-live-dot" />
                  {liveBoxes.length > 0
                    ? activeSlot === "barcode"
                      ? "AI LOCKED: BARCODE"
                      : "AI LOCKED: SHOE"
                    : liveDetecting
                    ? "AI SCANNING..."
                    : activeSlot === "barcode"
                    ? "STEP 2 • BARCODE"
                    : "STEP 1 • SHOE"}
                </div>

                {activeSlot === "barcode" && shoeImage && (
                  <div
                    style={{
                      position: "absolute",
                      top: "14px",
                      right: "14px",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      background: "rgba(6, 95, 70, 0.9)",
                      color: "#fff",
                      padding: "4px 10px 4px 5px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 700,
                      zIndex: 9,
                    }}
                  >
                    <img
                      src={shoeImage.previewUrl}
                      alt="Step 1 Shoe"
                      style={{
                        width: "22px",
                        height: "22px",
                        objectFit: "cover",
                        borderRadius: "50%",
                      }}
                    />
                    <span>✓ Shoe Captured</span>
                  </div>
                )}

                <div className="ss-camera-controls">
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
            ) : shoeImage && barcodeImage ? (
              <div className="ss-preview-grid">
                <div className="ss-preview-pair">
                  <div className="ss-preview-photo">
                    <img src={shoeImage.previewUrl} alt="Step 1 Shoe" />
                    {result?.shoeBoxes && (
                      <BoundingBoxOverlay boxes={result.shoeBoxes} />
                    )}
                    <span className="ss-photo-label">
                      <Camera size={14} />
                      1. Shoe
                    </span>
                  </div>

                  <div className="ss-preview-photo">
                    <img src={barcodeImage.previewUrl} alt="Step 2 Barcode" />
                    {result?.barcodeBoxes && (
                      <BoundingBoxOverlay boxes={result.barcodeBoxes} />
                    )}
                    <span className="ss-photo-label">
                      <Barcode size={14} />
                      2. Barcode
                    </span>
                    {!scanning && (
                      <button
                        type="button"
                        className="ss-change-photo-btn"
                        onClick={resetAll}
                      >
                        <Scan size={14} />
                        Scan Another Pair
                      </button>
                    )}
                  </div>
                </div>

                {scanning && <div className="ss-scan-laser" />}
              </div>
            ) : shoeImage && !barcodeImage ? (
              <div className="ss-dropzone">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    marginBottom: "10px",
                    padding: "6px 12px",
                    borderRadius: "999px",
                    background: "#ecfdf5",
                    color: "#065f46",
                    fontSize: "12px",
                    fontWeight: 700,
                  }}
                >
                  <img
                    src={shoeImage.previewUrl}
                    alt="Step 1 Shoe"
                    style={{
                      width: "28px",
                      height: "28px",
                      objectFit: "cover",
                      borderRadius: "6px",
                    }}
                  />
                  <span>✓ Step 1 Shoe Captured</span>
                  <button
                    type="button"
                    onClick={resetAll}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "#065f46",
                      textDecoration: "underline",
                      cursor: "pointer",
                      fontSize: "11px",
                      fontWeight: 700,
                    }}
                  >
                    Reset
                  </button>
                </div>

                <div className="ss-dropzone-icon">
                  <img src={priceTagIcon} alt="" className="ss-dropzone-icon-img" />
                </div>

                <div className="ss-dropzone-title">
                  Step 2: Scan the Barcode / Size Tag
                </div>

                <div className="ss-dropzone-sub">
                  Open your camera for AI Legit Scan barcode detection or
                  upload a photo of the size tag.
                </div>

                <div className="ss-start-options">
                  <button
                    type="button"
                    className="ss-open-camera-btn"
                    disabled={scanning}
                    onClick={() => startCamera(facingMode, "barcode")}
                  >
                    <OpenCameraButtonIcon />
                    Open Camera
                  </button>

                  <button
                    type="button"
                    className="ss-upload-btn"
                    disabled={scanning}
                    onClick={() => triggerFileUpload("barcode")}
                  >
                    <UploadPhotoButtonIcon />
                    Upload Photo
                  </button>
                </div>
              </div>
            ) : (
              <div className="ss-dropzone">
                <div className="ss-dropzone-icon">
  <div
    style={{
      width: "52px",
      height: "52px",
      borderRadius: "50%",
      background: "#ffffff",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      boxShadow: "0 4px 12px rgba(15, 23, 42, 0.14)",
      border: "2px solid #0f172a",
    }}
  >
    <img
      src={sneakersIcon}
      alt="Shoe Icon"
      style={{
        width: "36px",
        height: "36px",
        objectFit: "contain",
        display: "block",
      }}
    />
  </div>
</div>

                <div className="ss-dropzone-title">
                  Step 1: Scan the Shoe
                </div>

                <div className="ss-dropzone-sub">
                  Open your camera for AI Legit Scan detection or upload a
                  photo of the shoe first.
                </div>

                <div className="ss-start-options">
                  <button
                    type="button"
                    className="ss-open-camera-btn"
                    disabled={scanning}
                    onClick={() => startCamera(facingMode, "shoe")}
                  >
                    <OpenCameraButtonIcon />
                    Open Camera
                  </button>

                  <button
                    type="button"
                    className="ss-upload-btn"
                    disabled={scanning}
                    onClick={() => triggerFileUpload("shoe")}
                  >
                    <UploadPhotoButtonIcon />
                    Upload Photo
                  </button>
                </div>
              </div>
            )}

            {error && <div className="ss-scanner-error">{error}</div>}

            {shoeImage && barcodeImage && (!result || scanning) && (
              <button
                type="button"
                className="ss-run-scan-btn"
                disabled={scanning || cameraActive}
                onClick={() => runFinalVerification(shoeImage, barcodeImage)}
              >
                {scanning
                  ? "Running AI Legit Scan..."
                  : "Re-Scan Shoe's & Barcode"}
              </button>
            )}

            {scanning && (() => {
              const elapsedSec = Math.floor(scanElapsedMs / 1000);
              const leftSec = Math.max(
                1,
                Math.ceil((scanEstimateMs - scanElapsedMs) / 1000)
              );
              const slow = scanElapsedMs > scanEstimateMs;
              // Fills quickly at first, then slows so it never claims to be done early.
              const pct = Math.min(
                95,
                Math.round(100 * (1 - Math.exp((-1.6 * scanElapsedMs) / scanEstimateMs)))
              );
              return (
                <div className="ss-scan-progress" role="status" aria-live="polite">
                  <div className="ss-scan-progress-track">
                    <div
                      className="ss-scan-progress-fill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="ss-scan-progress-row">
                    <span>
                      {slow
                        ? "Taking a little longer than usual…"
                        : `About ${leftSec}s left`}
                    </span>
                    <span>
                      {Math.floor(elapsedSec / 60)}:
                      {String(elapsedSec % 60).padStart(2, "0")} elapsed
                    </span>
                  </div>
                </div>
              );
            })()}

            {shoeImage && barcodeImage && result && (
              <div className="ss-scan-result">
                <div className={`ss-verdict-card ${verdictClass}`}>
                  <div className="ss-verdict-icon">
                    {isReal ? (
                      <ShieldCheck solid size={54} />
                    ) : isUnverified ? (
                      <Info size={54} />
                    ) : (
                      <CircleX solid size={54} />
                    )}
                  </div>
                  <div className="ss-verdict-main">
                    <span className="ss-verdict-label">
                      {isReal ? "✓ REAL" : isUnverified ? "? UNVERIFIED" : "✕ FAKE"}
                    </span>
                    <span>
                      {isReal
                        ? "This sneaker appears to be authentic."
                        : isUnverified
                        ? "The scan could not verify this sneaker."
                        : "This sneaker may not be authentic."}
                    </span>
                  </div>

                  <div className="ss-verdict-conf">
                    <span>Confidence</span>
                    <strong>{result.confidence}%</strong>
                    <i className="ss-conf-bar">
                      <b
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, Number(result.confidence) || 0)
                          )}%`,
                        }}
                      />
                    </i>
                  </div>
                </div>

                <div className="ss-detected-meta">
                  <div className="ss-meta-box">
                    <span>Detected Shoe</span>
                    <strong>{result.detectedModel}</strong>
                  </div>

                  <div className="ss-meta-box">
                    <span>Barcode / SKU Tag</span>
                    <strong>{result.extractedBarcodeOrSku}</strong>
                    {result.tagBrand && (
                      <small style={{ display: "block", opacity: 0.7 }}>
                        Tag brand: {result.tagBrand}
                      </small>
                    )}
                  </div>
                </div>

                <h4 className="ss-details-title">Scan Details</h4>
                <div className="ss-checklist">
                  {result.checks?.map((item, idx) => (
                    <div className="ss-check-item" key={idx}>
                      <span className="ss-check-icon">{areaIcon(item.area)}</span>

                      <div className="ss-check-text">
                        <strong>{item.area}</strong>
                        <p>{item.detail}</p>
                      </div>

                      <span
                        className={
                          item.passed ? "ss-status-pass" : "ss-status-flag"
                        }
                      >
                        {item.passed ? (
                          <CircleCheck solid size={20} />
                        ) : (
                          <CircleX solid size={20} />
                        )}
                        {item.passed ? "Passed" : "Flagged"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="ss-note">
              <Info size={22} />
              <p>
                <strong>Note:</strong> This scan is an AI analysis and may not be
                100% accurate. For complete assurance, always purchase from
                trusted sellers.
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}