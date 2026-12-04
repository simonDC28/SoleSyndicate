import { useState, useRef, useEffect } from "react";
import { CameraAi } from "pulsoicon-react";
import cameraIconGif from "../../assets/system-solid-61-camera-hover-pinch.gif";
import uploadIconGif from "../../assets/system-outline-54-image-mountain-hover-pinch.gif";
import sneakersIcon from "../../assets/sneakers.gif";
import "./AiShoeScanner.css";

const GEMINI_API_KEY = (import.meta.env.VITE_GEMINI_API_KEY || "").trim();
const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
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

    const response = await fetch(endpoint, {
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

    const data = await response.json();

    if (response.ok) {
      const rawText = (data.candidates?.[0]?.content?.parts || [])
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join("");
      if (!rawText) {
        throw new Error("Gemini returned an empty response. Please try again.");
      }
      const cleanJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
      return JSON.parse(cleanJson);
    }

    const modelError = new Error(
      data.error?.message || `Failed to analyze image with ${modelName}.`
    );
    if (!firstError) firstError = modelError;

    if ([400, 404, 429, 500, 503].includes(response.status)) {
      continue;
    }
    throw firstError;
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

async function analyzeShoeAndBarcodeFinal({
  shoeImage,
  barcodeImage,
  roboflowResult,
}) {
  if (!GEMINI_API_KEY && !roboflowResult?.detected) {
    await new Promise((r) => setTimeout(r, 600));

    return {
      verdict: "FAKE",
      confidence: 0,
      detectedModel: "Unknown Sneaker",
      extractedBarcodeOrSku: "Not analyzed",
      shoeBoxes: [],
      barcodeBoxes: [],
      checks: [
        {
          area: "API Configuration Required",
          passed: false,
          detail:
            "Add VITE_ROBOFLOW_API_KEY and VITE_GEMINI_API_KEY to frontend/.env and restart Vite.",
        },
      ],
    };
  }

  const prompt = `You are a strict forensic sneaker authenticator. Do NOT rubber-stamp common replicas as REAL—most shoes submitted here are counterfeits/replicas, so examine every detail critically!

${
  roboflowResult?.detected && roboflowResult.verdict === "FAKE"
    ? `IMPORTANT: Our trained computer vision model flagged Image 1 as FAKE (${roboflowResult.confidence}% confidence).`
    : ""
}

Image 1 is the SNEAKER photo, and Image 2 is the BARCODE / INSIDE SIZE TAG photo. Verify BOTH images together and check for replica red flags:

1. Exact Sneaker Model Name ("detectedModel"): Identify the brand, model, and colorway (e.g., "Adidas Grand Court 2.0", "Nike Dunk Low Panda"). Output ONLY the clean shoe name.
2. Bounding Boxes ("shoeBox" and "barcodeBox"): Locate ONLY the sneaker in Image 1 and ONLY the barcode/size tag in Image 2 using normalized [ymin, xmin, ymax, xmax] coordinates from 0 to 1000.
3. Inside Size Tag & Barcode Forensics (CRITICAL — check Image 2 very closely):
   - Check print sharpness: Replicas frequently have fuzzy, bled, uneven, or low-resolution thermal ink on the QR code, date code (e.g., 07/23), factory code, and SKU/article number (e.g., GW9195).
   - Check typography & spacing: Compare US / UK / FR / JP / CHN alignment, slash fractions (8½, 42⅔), bold vs thin font weights, and brand logo sharpness ("adidas" / "NIKE").
   - Check heat-seal border & fabric weave around the tag.
   - Verify the style code/SKU matches the exact shoe silhouette and colorway in Image 1.
4. Sneaker Silhouette, Stitching & Materials (Image 1):
   - Inspect stripe/swoosh spacing, gold foil / side logo print quality, heel tab shape, suede/leather grain, midsole molding/embossing, and lace/eyelet quality.
5. Photo Authenticity: Confirm both images are genuine camera photos (not AI-generated or screen photos).

STRICT VERDICT RULE:
- Decide strictly between "REAL" or "FAKE".
- If ANY replica flaw is present (blurry/bled tag text, inconsistent font weights, sloppy QR print, cheap synthetic sheen, uneven panels/stripes, or mismatched SKU), you MUST return "FAKE"! Only return "REAL" if BOTH the shoe construction AND the inside size tag printing are crisp and factory-authentic.

Return ONLY valid JSON:
{
  "verdict": "REAL" | "FAKE",
  "confidence": 0,
  "detectedModel": "Exact Brand + Model + Colorway",
  "extractedBarcodeOrSku": "Visible code or Not visible in photo",
  "shoeBox": [150, 100, 850, 900],
  "barcodeBox": [150, 150, 850, 850],
  "checks": [
    {
      "area": "Photo Authenticity (Real vs AI-Generated)",
      "passed": true,
      "detail": "Explanation"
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

  const parts = [
    { text: prompt },
    {
      inlineData: {
        mimeType: shoeImage.mimeType,
        data: shoeImage.base64,
      },
    },
    {
      inlineData: {
        mimeType: barcodeImage.mimeType,
        data: barcodeImage.base64,
      },
    },
  ];

  try {
    const parsed = await callGeminiVisionWithFallback(parts);
    const anyCheckFailed = Array.isArray(parsed.checks)
      ? parsed.checks.some((c) => c.passed === false)
      : false;

    const normalizedVerdict =
      (parsed.verdict === "REAL" || parsed.verdict === "AUTHENTIC") &&
      !anyCheckFailed
        ? "REAL"
        : "FAKE";

    const cleanModelName = String(parsed.detectedModel || "Sneaker")
      .replace(/\s*\([^)]*inspection[^)]*\)/gi, "")
      .trim();

    let shoeBoxes = roboflowResult?.boxes || [];
    if (
      shoeBoxes.length === 0 &&
      Array.isArray(parsed.shoeBox) &&
      parsed.shoeBox.length === 4
    ) {
      const [ymin, xmin, ymax, xmax] = parsed.shoeBox;
      shoeBoxes = [
        {
          label: "shoe",
          color: "#38bdf8",
          left: Math.max(0, xmin / 10),
          top: Math.max(0, ymin / 10),
          width: Math.min(100, Math.max(10, (xmax - xmin) / 10)),
          height: Math.min(100, Math.max(10, (ymax - ymin) / 10)),
        },
      ];
    } else {
      shoeBoxes = shoeBoxes.map((b) => ({
        ...b,
        label: "shoe",
        color: "#38bdf8",
      }));
    }

    let barcodeBoxes = [];
    if (Array.isArray(parsed.barcodeBox) && parsed.barcodeBox.length === 4) {
      const [ymin, xmin, ymax, xmax] = parsed.barcodeBox;
      barcodeBoxes = [
        {
          label: "barcode",
          color: "#38bdf8",
          left: Math.max(0, xmin / 10),
          top: Math.max(0, ymin / 10),
          width: Math.min(100, Math.max(10, (xmax - xmin) / 10)),
          height: Math.min(100, Math.max(10, (ymax - ymin) / 10)),
        },
      ];
    }

    return {
      ...parsed,
      detectedModel: cleanModelName,
      verdict: normalizedVerdict,
      shoeBoxes,
      barcodeBoxes,
    };
  } catch (geminiErr) {
    if (roboflowResult?.detected) {
      return {
        verdict: roboflowResult.verdict,
        confidence: roboflowResult.confidence,
        detectedModel: "Sneaker",
        extractedBarcodeOrSku: "Checked",
        shoeBoxes: (roboflowResult.boxes || []).map((b) => ({
          ...b,
          label: "shoe",
          color: "#38bdf8",
        })),
        barcodeBoxes: [],
        checks: [
          {
            area: "Silhouette & Form",
            passed: roboflowResult.verdict === "REAL",
            detail: roboflowResult.detail,
          },
        ],
      };
    }

    throw geminiErr;
  }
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
        width: "22px",
        height: "22px",
        borderRadius: "50%",
        background: "#facc15",
        padding: "2px",
        flexShrink: 0,
      }}
    >
      <img
        src={cameraIconGif}
        alt=""
        style={{
          width: "16px",
          height: "16px",
          objectFit: "contain",
          display: "block",
        }}
      />
    </span>
  );
}

function UploadPhotoButtonIcon() {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "22px",
        height: "22px",
        flexShrink: 0,
      }}
    >
      <img
        src={uploadIconGif}
        alt=""
        style={{
          width: "18px",
          height: "18px",
          objectFit: "contain",
          display: "block",
        }}
      />
    </span>
  );
}

export default function AiShoeScanner() {
  const [isOpen, setIsOpen] = useState(false);

  // STEP 1 = SHOE, STEP 2 = BARCODE
  const [shoeImage, setShoeImage] = useState(null);
  const [barcodeImage, setBarcodeImage] = useState(null);
  const [activeSlot, setActiveSlot] = useState("shoe"); // "shoe" | "barcode"

  const [scanning, setScanning] = useState(false);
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
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const liveDetectInFlightRef = useRef(false);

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

  const switchCamera = () => {
    const newMode = facingMode === "environment" ? "user" : "environment";
    startCamera(newMode, activeSlot);
  };

  const runFinalVerification = async (imgShoe, imgBarcode) => {
    if (!imgShoe || !imgBarcode) return;

    setScanning(true);
    setError("");
    setResult(null);

    try {
      const roboflowResult = await detectWithRoboflow(imgShoe.base64, "shoe");
      const report = await analyzeShoeAndBarcodeFinal({
        shoeImage: imgShoe,
        barcodeImage: imgBarcode,
        roboflowResult,
      });

      setResult(report);
    } catch (err) {
      setError(err.message || "Unable to verify sneaker and barcode.");
    } finally {
      setScanning(false);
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

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    const previewUrl = canvas.toDataURL("image/jpeg", 0.9);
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

    try {
      const parsed = await fileToBase64(file);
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
    stopCamera();
    setShoeImage(null);
    setBarcodeImage(null);
    setActiveSlot("shoe");
    setResult(null);
    setError("");
  };

  const closeScanner = () => {
    stopCamera();
    setIsOpen(false);
    setError("");
  };

  const isReal = result?.verdict === "REAL";
  const verdictClass = isReal ? "authentic" : "fake";

  return (
    <>
      <button
        type="button"
        className="ss-scanner-trigger"
        onClick={() => setIsOpen(true)}
      >
        <CameraAi solid size={18} /> AI Legit Scan
      </button>

      {isOpen && (
        <div className="ss-scan-backdrop" onClick={closeScanner}>
          <div
            className="ss-scan-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ss-scan-header">
              <div className="ss-scan-title-group">
                <span className="ss-scan-badge-ai">AI LEGIT SCAN</span>
                <h3>Shoe&apos;s &amp; Barcode</h3>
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
            ) : shoeImage && barcodeImage ? (
              <div className="ss-preview-wrap">
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "12px",
                    padding: "16px 10px 10px",
                  }}
                >
                  <div style={{ position: "relative" }}>
                    <img
                      src={shoeImage.previewUrl}
                      alt="Step 1 Shoe"
                      style={{
                        width: "100%",
                        height: "210px",
                        objectFit: "cover",
                        borderRadius: "10px",
                        display: "block",
                      }}
                    />
                    {result?.shoeBoxes && (
                      <BoundingBoxOverlay boxes={result.shoeBoxes} />
                    )}
                    <span
                      style={{
                        position: "absolute",
                        bottom: "8px",
                        left: "8px",
                        background: "rgba(0,0,0,0.75)",
                        color: "#fff",
                        fontSize: "10px",
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: "999px",
                        zIndex: 5,
                      }}
                    >
                      1. SHOE
                    </span>
                  </div>

                  <div style={{ position: "relative" }}>
                    <img
                      src={barcodeImage.previewUrl}
                      alt="Step 2 Barcode"
                      style={{
                        width: "100%",
                        height: "210px",
                        objectFit: "cover",
                        borderRadius: "10px",
                        display: "block",
                      }}
                    />
                    {result?.barcodeBoxes && (
                      <BoundingBoxOverlay boxes={result.barcodeBoxes} />
                    )}
                    <span
                      style={{
                        position: "absolute",
                        bottom: "8px",
                        left: "8px",
                        background: "rgba(0,0,0,0.75)",
                        color: "#fff",
                        fontSize: "10px",
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: "999px",
                        zIndex: 5,
                      }}
                    >
                      2. BARCODE
                    </span>
                  </div>
                </div>

                {scanning && <div className="ss-scan-laser" />}

                {!scanning && (
                  <div className="ss-photo-actions">
                    <button
                      type="button"
                      className="ss-change-photo-btn"
                      onClick={resetAll}
                    >
                      🔄 Scan Another Pair
                    </button>
                  </div>
                )}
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

                <div className="ss-dropzone-icon">🏷️</div>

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
                  <img
                    src={sneakersIcon}
                    alt="Shoe Icon"
                    style={{
                      width: "44px",
                      height: "44px",
                      objectFit: "cover",
                      borderRadius: "50%",
                    }}
                  />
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

            {shoeImage && barcodeImage && (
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

            {shoeImage && barcodeImage && result && (
              <div className="ss-scan-result">
                <div className={`ss-verdict-banner ${verdictClass}`}>
                  <span className="ss-verdict-label">
                    {isReal ? "✓ REAL" : "✕ FAKE"}
                  </span>

                  <span className="ss-confidence-pill">
                    {result.confidence}% Confidence
                  </span>
                </div>

                <div className="ss-detected-meta">
                  <div className="ss-meta-box">
                    <span>Detected Shoe</span>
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
              </div>
            )}

            <div
              className="ss-demo-note"
              style={{ marginTop: "12px", textAlign: "center" }}
            >
              Disclaimer: This AI Legit Scan is not 100% accurate—some shoes,
              barcodes, or details may not be recognized or could be misread.
              Always double-check before buying.
            </div>
          </div>
        </div>
      )}
    </>
  );
}